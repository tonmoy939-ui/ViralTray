/* ViralTray — shared Supabase client + helpers (browser, publishable key only) */
(function () {
  "use strict";

  var SUPABASE_URL = "https://pxgnntwyxljkbicybdhc.supabase.co";
  var SUPABASE_PUBLISHABLE_KEY = "sb_publishable_dWaU6C1gD-WtFnkro71OSA_K64uIFZz";

  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  var client = null;
  if (window.supabase && typeof window.supabase.createClient === "function") {
    client = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
  } else {
    console.warn("[ViralTray] supabase-js failed to load; running in local/demo mode.");
  }

  function readJSON(key) {
    try { var raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
  }
  function writeJSON(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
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
  async function joinWaitlist(email, source) {
    var clean = String(email || "").trim().toLowerCase();
    if (!EMAIL_RE.test(clean)) return { ok: false, duplicate: false, message: "Please enter a valid email address." };
    try { localStorage.setItem("viraltray-waitlist-email", clean); } catch (e) {}
    if (!client) return { ok: true, duplicate: false, offline: true, message: "You're on the list! We'll email you when your spot opens." };
    var res = await client.from("waitlist").insert({ email: clean, source: source || "landing" });
    if (res.error) {
      if (res.error.code === "23505") return { ok: true, duplicate: true, message: "You're already on the waitlist!" };
      return { ok: false, duplicate: false, message: "Could not save your email right now. Please try again." };
    }
    return { ok: true, duplicate: false, message: "You're on the list! We'll email you when your spot opens." };
  }

  async function signUp(email, password) {
    if (!client) return { error: { message: "Supabase library not loaded." } };
    return client.auth.signUp({
      email: String(email).trim().toLowerCase(),
      password: password,
      options: { emailRedirectTo: window.location.origin + window.location.pathname.replace(/[^/]*$/, '') + 'login.html' }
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

  // Upsert own profile. `fields` must NOT contain `plan`.
  async function saveProfile(userId, fields) {
    if (!client || !userId) return { error: { message: "Not signed in" } };
    var row = Object.assign({ id: userId }, fields || {});
    delete row.plan;
    return client.from("profiles").upsert(row, { onConflict: "id" });
  }

  // Convert a DB profile row into the existing localStorage "viraltray-profile" shape
  // used by index.html, login.html and workspace.html.
  function profileRowToLocal(row, previousLocal) {
    var prev = previousLocal || {};
    var niches = row && row.niche ? String(row.niche).split(",").map(function (s) { return s.trim(); }).filter(Boolean) : (prev.niches || []);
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
    EMAIL_RE: EMAIL_RE,
    readJSON: readJSON,
    writeJSON: writeJSON,
    getSession: getSession,
    getUser: getUser,
    joinWaitlist: joinWaitlist,
    signUp: signUp,
    signIn: signIn,
    signOut: signOut,
    loadProfile: loadProfile,
    saveProfile: saveProfile,
    profileRowToLocal: profileRowToLocal,
    isDemoMode: function () {
      try {
        if (new URLSearchParams(location.search).get("demo") === "1") return true;
        return localStorage.getItem("viraltray-demo-mode") === "1";
      } catch (e) { return false; }
    },
    todayISO: function () {
      var d = new Date();
      var m = String(d.getMonth() + 1).padStart(2, "0");
      var day = String(d.getDate()).padStart(2, "0");
      return d.getFullYear() + "-" + m + "-" + day;
    }
  };
})();
