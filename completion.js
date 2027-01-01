/* ViralTray — completion screen with the signed-in user's real drafts */
(function () {
  "use strict";
  var timers = new Map();

  function stop(root) {
    var state = timers.get(root);
    if (state) {
      clearTimeout(state.timer);
      state.stopped = true;
      timers.delete(root);
    }
  }

  function today(tz) {
    function format(zone) {
      var parts = new Intl.DateTimeFormat("en-US", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
      function get(type) { return parts.find(function (p) { return p.type === type; }).value; }
      return get("year") + "-" + get("month") + "-" + get("day");
    }
    try { return format(tz || Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Dhaka"); }
    catch (e) { return format("Asia/Dhaka"); }
  }

  function planName(row) {
    var plan = String(row && row.plan || "").toLowerCase();
    if (plan === "creator_pro" || plan === "pro") return "Creator Pro";
    if (plan === "early-bird" || plan === "early_bird") return "Early Bird";
    if (row && row.is_admin) return "Creator Pro";
    if (plan === "trial" || plan === "free_trial") return "Free trial";
    if ((!plan || plan === "free") && row && row.trial_ends_at && new Date(row.trial_ends_at).getTime() > Date.now()) return "Free trial";
    if (!plan || plan === "free") return "Free";
    return String(row.plan);
  }

  function tag(root, key) { return root.querySelector('[data-done="' + key + '"]'); }

  function setProfile(root, row) {
    var handle = String(row && row.x_handle || "").trim();
    if (handle && handle.charAt(0) !== "@") handle = "@" + handle;
    tag(root, "handle").textContent = handle;
    tag(root, "separator").hidden = !handle;
    tag(root, "plan").textContent = planName(row || {});
  }

  function excerpt(text) {
    var clean = String(text || "").replace(/\s+/g, " ").trim();
    var chars = Array.from(clean);
    return chars.length > 110 ? chars.slice(0, 110).join("").trimEnd() + "…" : clean;
  }

  function renderDrafts(root, rows, profile) {
    rows = rows.slice().sort(function (a, b) {
      var ao = a.metadata && a.metadata.order != null ? Number(a.metadata.order) : 0;
      var bo = b.metadata && b.metadata.order != null ? Number(b.metadata.order) : 0;
      return ao - bo;
    });
    for (var i = 0; i < 3; i++) {
      var row = rows[i];
      var pill = tag(root, "tag-" + i);
      var meta = row && row.metadata || {};
      var item = meta.item || {};
      var label = row ? String(item.niche || meta.niche || row.category || String(profile && profile.niche || "").split(",")[0] || "").trim() : "";
      if (label) label = label.charAt(0).toUpperCase() + label.slice(1);
      pill.textContent = label;
      pill.hidden = !label;
    }
    var text = tag(root, "text");
    var front = root.querySelector(".vt-done-card--0");
    front.classList.toggle("is-empty", !rows.length);
    if (rows.length) {
      text.hidden = false;
      text.setAttribute("translate", "no");
      text.classList.remove("is-empty");
      text.textContent = excerpt(rows[0].body || (rows[0].metadata && rows[0].metadata.item && rows[0].metadata.item.variants && rows[0].metadata.item.variants.V1 && rows[0].metadata.item.variants.V1.text) || "");
    } else {
      text.removeAttribute("translate");
      text.classList.add("is-empty");
      text.textContent = "Your first tray is being prepared…";
    }
  }

  async function show(root, options) {
    stop(root);
    var state = { stopped: false, timer: null, attempts: 0, profile: null, user: null };
    timers.set(root, state);
    root.classList.remove("vt-done-enter");
    void root.offsetWidth;
    root.classList.add("vt-done-enter");
    state.refresh = loadDrafts;

    var VT = window.ViralTrayDB;
    if (options && options.fallback) setProfile(root, options.fallback);
    renderDrafts(root, [], null);

    function active() {
      if (state.stopped || timers.get(root) !== state) return false;
      if (root.hidden) { stop(root); return false; }
      return true;
    }

    async function loadDrafts() {
      if (!active() || !state.user || !VT || !VT.client) return;
      clearTimeout(state.timer);
      try {
        var rows = [];
        var res = await VT.client.from("drafts")
          .select("id,body,category,metadata,day_date,creator_profile_id")
          .eq("user_id", state.user.id)
          .eq("tab", "post_drafts")
          .eq("day_date", today(state.profile && state.profile.timezone))
          .is("creator_profile_id", null);
        if (!res.error && Array.isArray(res.data)) rows = res.data;
        if (!active()) return;
        renderDrafts(root, rows, state.profile);
        if (!rows.length && state.attempts++ < 24) {
          state.timer = setTimeout(loadDrafts, 5000);
        }
      } catch (e) {
        if (active()) renderDrafts(root, [], state.profile);
      }
    }

    try {
      if (!VT || !VT.client) return;
      state.user = await VT.getUser();
      if (!active() || !state.user) return;
      state.profile = await VT.loadProfile(state.user.id);
      if (!active()) return;
      if (state.profile) setProfile(root, state.profile);
      else {
        var saved = VT.readJSON("viraltray-profile") || {};
        state.profile = { x_handle: saved.handle || "", plan: saved.plan || "", timezone: saved.timezone || "", niche: (saved.niches || []).join(",") };
        setProfile(root, state.profile);
      }
      await loadDrafts();
    } catch (e) {}
  }

  window.ViralTrayCompletion = {
    show: show,
    stop: stop,
    refresh: function (root) {
      var s = timers.get(root);
      if (s && !s.stopped && s.refresh) s.refresh();
    }
  };
})();
