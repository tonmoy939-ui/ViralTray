/* ViralTray — shared Supabase client + helpers (browser, publishable key only) */
(function () {
  "use strict";

  var SUPABASE_URL = "https://pxgnntwyxljkbicybdhc.supabase.co";
  var SUPABASE_PUBLISHABLE_KEY = "sb_publishable_dWaU6C1gD-WtFnkro71OSA_K64uIFZz";

  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  // Save callback details before Supabase consumes and removes them from the URL.
  var initialAuthParams = new URLSearchParams(location.search);
  new URLSearchParams(location.hash.replace(/^#/, "")).forEach(function (v, k) {
    initialAuthParams.set(k, v);
  });

  var client = null;
  if (window.supabase && typeof window.supabase.createClient === "function") {
    client = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
  } else {
    console.warn("[ViralTray] supabase-js failed to load; running in local/demo mode.");
  }

  // Capture ?ref=CODE into localStorage without affecting existing login flow
  try {
    var refParam = new URLSearchParams(location.search).get("ref");
    if (refParam && /^[A-Za-z0-9_-]{3,32}$/.test(refParam.trim())) {
      localStorage.setItem("viraltray-ref-code", refParam.trim().toUpperCase());
    }
  } catch (e) {}

  function readJSON(key) {
    try { var raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
  }
  function writeJSON(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }

  function hashBucket(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0) % 100;
  }

  async function getSession() {
    if (!client) return null;
    try {
      var res = await client.auth.getSession();
      return res && res.data ? res.data.session : null;
    } catch (e) { return null; }
  }

  async function getUser() {
    var s = await getSession();
    return s ? s.user : null;
  }

  // Insert into public.waitlist. Never chains .select() (anon has no SELECT grant).
  async function joinWaitlist(email, source, niche) {
    var clean = String(email || "").trim().toLowerCase();
    if (!EMAIL_RE.test(clean)) return { ok: false, duplicate: false, message: "Please enter a valid email address." };
    try { localStorage.setItem("viraltray-waitlist-email", clean); } catch (e) {}
    if (!client) return { ok: true, duplicate: false, offline: true, message: "You're on the list! We'll email you when your spot opens." };
    var payload = { email: clean, source: source || "landing" };
    if (niche) payload.niche = String(niche).trim().slice(0, 120);
    var res = await client.from("waitlist").insert(payload);
    if (res.error) {
      if (res.error.code === "23505") return { ok: true, duplicate: true, message: "You're already on the waitlist!" };
      return { ok: false, duplicate: false, message: "Could not save your email right now. Please try again." };
    }
    return { ok: true, duplicate: false, message: "You're on the list! We'll email you when your spot opens." };
  }

  async function submitSupportMessage(input) {
    var name = String((input && input.name) || "").trim();
    var email = String((input && input.email) || "").trim().toLowerCase();
    var message = String((input && input.message) || "").trim();
    if (!name || name.length > 120) return { ok: false, message: "Please enter your name." };
    if (!EMAIL_RE.test(email)) return { ok: false, message: "Please enter a valid email address." };
    if (message.length < 5 || message.length > 4000) return { ok: false, message: "Please write a message (at least 5 characters)." };
    if (!client) return { ok: false, message: "Service unavailable right now. Please email tonmoy939@gmail.com." };
    var user = await getUser();
    var row = { name: name, email: email, message: message };
    if (user && user.id) row.user_id = user.id;
    var res = await client.from("support_messages").insert(row);
    if (res.error) {
      if (/Too many support messages/i.test(res.error.message || "")) {
        return { ok: false, message: "You have sent several messages recently. Please wait a little while before sending another." };
      }
      return { ok: false, message: "Could not send your message right now. Please email tonmoy939@gmail.com." };
    }
    return { ok: true, message: "Thanks! Your message has been received and we'll get back to you soon." };
  }

  function confirmationRedirect() {
    return new URL("confirmed.html", location.origin + location.pathname).href;
  }

  async function signUp(email, password) {
    if (!client) return { error: { message: "Supabase library not loaded." } };
    return client.auth.signUp({
      email: String(email).trim().toLowerCase(),
      password: password,
      options: { emailRedirectTo: confirmationRedirect() }
    });
  }

  async function signIn(email, password) {
    if (!client) return { error: { message: "Supabase library not loaded." } };
    return client.auth.signInWithPassword({ email: String(email).trim().toLowerCase(), password: password });
  }

  async function signOut() {
    try { localStorage.removeItem("viraltray-demo-mode"); } catch (e) {}
    if (!client) return;
    try { await client.auth.signOut(); } catch (e) {}
  }

  async function loadProfile(userId) {
    if (!client || !userId) return null;
    var res = await client.from("profiles").select("*").eq("id", userId).maybeSingle();
    if (res.error) { console.warn("[ViralTray] loadProfile", res.error.message); return null; }
    return res.data || null;
  }

  // Upsert own profile. `fields` must NOT contain `plan` or protected columns.
  async function saveProfile(userId, fields) {
    if (!client || !userId) return { error: { message: "Not signed in" } };
    var row = Object.assign({ id: userId }, fields || {});
    delete row.plan;
    delete row.is_admin;
    delete row.suspended;
    delete row.plan_set_manually;
    // Attach ?ref=CODE only when creating a brand-new profile row
    try {
      var refCode = localStorage.getItem("viraltray-ref-code");
      if (refCode && !row.referred_by) {
        var existing = await client.from("profiles").select("id, referred_by").eq("id", userId).maybeSingle();
        if (!existing.data) row.referred_by = refCode;
      }
    } catch (e) {}
    return client.from("profiles").upsert(row, { onConflict: "id" });
  }

  function todayISO() {
    var d = new Date();
    var m = String(d.getMonth() + 1).padStart(2, "0");
    var day = String(d.getDate()).padStart(2, "0");
    return d.getFullYear() + "-" + m + "-" + day;
  }

  var _flagsCache = null;
  async function getFeatureFlags() {
    if (_flagsCache) return _flagsCache;
    if (!client) return {};
    try {
      var res = await client.from("feature_flags").select("key, enabled, rollout_percent, allowed_user_ids");
      var map = {};
      (res.data || []).forEach(function (f) { map[f.key] = f; });
      _flagsCache = map;
      return map;
    } catch (e) { return {}; }
  }

  async function isFlagEnabled(key, userId) {
    var flags = await getFeatureFlags();
    var f = flags[key];
    if (!f || !f.enabled) return false;
    var uid = userId || "";
    if (uid && Array.isArray(f.allowed_user_ids) && f.allowed_user_ids.indexOf(uid) >= 0) return true;
    var pct = Number(f.rollout_percent == null ? 100 : f.rollout_percent);
    if (pct >= 100) return true;
    if (pct <= 0) return false;
    return hashBucket(key + ":" + (uid || "anon")) < pct;
  }

  var _appSettingsCache = null;
  async function getAppSettings() {
    if (_appSettingsCache) return _appSettingsCache;
    if (!client) return {};
    try {
      var res = await client.from("app_settings").select("key, value");
      var map = {};
      (res.data || []).forEach(function (r) { map[r.key] = r.value; });
      _appSettingsCache = map;
      return map;
    } catch (e) { return {}; }
  }

  async function recordActivity(userId) {
    if (!client || !userId) return;
    try {
      await client.from("user_activity").upsert(
        { user_id: userId, activity_date: todayISO(), last_seen: new Date().toISOString() },
        { onConflict: "user_id,activity_date" }
      );
    } catch (e) {}
  }

  // Applies optional announcement banner + maintenance mode (OFF by default; never blocks admins).
  async function applyMaintenanceAndBanner(profileRow) {
    if (!client) return { blocked: false };
    var isAdmin = !!(profileRow && profileRow.is_admin);
    var userId = profileRow && profileRow.id ? profileRow.id : "";
    try {
      var results = await Promise.all([getAppSettings(), isFlagEnabled("maintenance_mode", userId)]);
      var settings = results[0] || {};
      var maintFlag = results[1];

      // Announcement banner
      var bannerText = String(settings.announcement_banner || "").trim();
      if (bannerText && !document.getElementById("vtGlobalAnnouncement")) {
        var bar = document.createElement("div");
        bar.id = "vtGlobalAnnouncement";
        bar.style.cssText = "background:#27200A;border-bottom:1px solid #F59E0B55;color:#FDE68A;font:500 13px/1.45 Inter,system-ui,sans-serif;padding:8px 16px;text-align:center;position:relative;z-index:900;";
        bar.textContent = bannerText;
        document.body.insertBefore(bar, document.body.firstChild);
      }

      // Maintenance mode (only when BOTH feature flag AND app_settings.maintenance_enabled === 'true' are ON, and user is not admin)
      if (!isAdmin && maintFlag && String(settings.maintenance_enabled || "").toLowerCase() === "true") {
        var msg = String(settings.maintenance_message || "ViralTray is getting a quick update. We will be back shortly.");
        var overlay = document.createElement("div");
        overlay.id = "vtMaintenanceOverlay";
        overlay.style.cssText = "position:fixed;inset:0;z-index:9999;background:#0A0A0B;color:#F4F4F5;display:flex;align-items:center;justify-content:center;padding:24px;font-family:Inter,system-ui,sans-serif;";
        overlay.innerHTML = '<div style="max-width:440px;width:100%;background:#141416;border:1px solid #232326;border-radius:16px;padding:28px;text-align:center">' +
          '<div style="display:inline-flex;width:40px;height:40px;border-radius:10px;background:#F59E0B22;color:#F59E0B;align-items:center;justify-content:center;font-weight:700;font-size:18px;margin-bottom:14px">!</div>' +
          '<h1 style="margin:0 0 8px;font-size:20px;font-weight:700;color:#F4F4F5">Back soon</h1>' +
          '<p id="vtMaintMsg" style="margin:0 0 18px;font-size:14px;color:#A1A1AA;line-height:1.6"></p>' +
          '<a href="index.html" style="display:inline-block;padding:9px 16px;border-radius:8px;background:#232326;color:#F4F4F5;text-decoration:none;font-size:13px;font-weight:500">Back to Home</a>' +
          '</div>';
        document.body.appendChild(overlay);
        var pEl = document.getElementById("vtMaintMsg");
        if (pEl) pEl.textContent = msg;
        return { blocked: true };
      }
    } catch (e) {}
    return { blocked: false };
  }

  function profileRowToLocal(row, previousLocal) {
    var prev = previousLocal || {};
    var niches = row && row.niche ? (window.ViralTrayNiches ? window.ViralTrayNiches.split(row.niche) : String(row.niche).replace(/Movies,\s*TV\s*&\s*entertainment/ig, "Movies\uE000 TV & entertainment").replace(/DIY,\s*engineering\s*&\s*builds/ig, "DIY\uE000 engineering & builds").split(",").map(function (s) { return s.trim().replace(/\uE000/g, ","); }).filter(Boolean)) : (prev.niches || []);
    return {
      email: (row && row.email) || prev.email || "",
      plan: prev.plan || "early-bird",
      platform: prev.platform || "X",
      handle: (row && row.x_handle) || prev.handle || "",
      niches: niches.length ? niches : (prev.niches || []),
      creators: (row && Array.isArray(row.favorite_creators) && row.favorite_creators.length) ? row.favorite_creators : (prev.creators || []),
      updatedAt: new Date().toISOString()
    };
  }

  window.ViralTrayDB = {
    client: client,
    SUPABASE_URL: SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY: SUPABASE_PUBLISHABLE_KEY,
    EMAIL_RE: EMAIL_RE,
    readJSON: readJSON,
    writeJSON: writeJSON,
    getSession: getSession,
    getUser: getUser,
    joinWaitlist: joinWaitlist,
    submitSupportMessage: submitSupportMessage,
    confirmationRedirect: confirmationRedirect,
    initialAuthParams: initialAuthParams,
    signUp: signUp,
    signIn: signIn,
    signOut: signOut,
    loadProfile: loadProfile,
    saveProfile: saveProfile,
    profileRowToLocal: profileRowToLocal,
    getFeatureFlags: getFeatureFlags,
    isFlagEnabled: isFlagEnabled,
    getAppSettings: getAppSettings,
    recordActivity: recordActivity,
    applyMaintenanceAndBanner: applyMaintenanceAndBanner,
    isDemoMode: function () {
      try {
        if (new URLSearchParams(location.search).get("demo") === "1") return true;
        return localStorage.getItem("viraltray-demo-mode") === "1";
      } catch (e) { return false; }
    },
    todayISO: todayISO
  };
})();
