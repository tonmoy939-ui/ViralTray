/* ViralTray — first-time creator setup */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var VT = window.ViralTrayDB;
  var params = new URLSearchParams(location.search);
  var NI = ["AI Tools", "UI/UX Design", "SaaS & Startups", "Marketing & Growth", "Indie Hacking", "Frontend Craft"];
  var TONES = [
    ["sharp-casual", "Sharp & casual", "Clear opinions, relaxed wording."],
    ["direct-founder", "Direct founder", "Practical lessons, straight to the point."],
    ["thoughtful-designer", "Thoughtful designer", "Careful observations and attention to detail."],
    ["contrarian-punchy", "Contrarian & punchy", "Bold, short takes that challenge the usual view."],
    ["friendly-educator", "Friendly educator", "Helpful explanations anyone can follow."]
  ];
  var GOALS = ["Grow followers", "Get clients", "Promote my product", "Build personal authority", "Connect with my community"];
  var SUGGESTIONS = {
    "AI Tools": ["@karpathy", "@gregisenberg", "@swyx", "@levelsio", "@OfficialLoganK"],
    "UI/UX Design": ["@steveschoger", "@benjitaylor", "@raunofreiberg", "@emilkowalski", "@MengTo"],
    "SaaS & Startups": ["@levelsio", "@marclou", "@gregisenberg", "@arvidkahl", "@dvassallo"],
    "Marketing & Growth": ["@thejustinwelsh", "@dickiebush", "@SahilBloom", "@Nicolascole77", "@gregisenberg"],
    "Indie Hacking": ["@levelsio", "@marclou", "@dvassallo", "@arvidkahl", "@tibo_maker"],
    "Frontend Craft": ["@shadcn", "@emilkowalski", "@rauchg", "@jh3yy", "@pacocoursey"]
  };
  var user = null, profile = null, step = 0, saving = false;
  var state = { niches: [], creators: [], tone: "", goal: "" };
  var names = ["Your niche", "Favourite creators", "Your tone", "Your goal"];

  function error(msg) { $("error").textContent = msg || ""; }
  function same(a, b) { return a.toLowerCase() === b.toLowerCase(); }
  function has(list, value) { return list.some(function (v) { return same(v, value); }); }
  function remove(list, value) { return list.filter(function (v) { return !same(v, value); }); }

  function normalizeHandle(raw) {
    var s = String(raw || "").trim();
    var url = s.match(/^(?:https?:\/\/)?(?:www\.|mobile\.)?(?:x\.com|twitter\.com)\/@?([A-Za-z0-9_]+)\/?(?:[?#].*)?$/i);
    if (url) s = url[1];
    else s = s.replace(/^@/, "");
    return /^[A-Za-z0-9_]{1,15}$/.test(s) ? "@" + s : null;
  }

  var curated = window.ViralTrayNiches;
  var showAllSuggestions = false;
  var NI_CURATED = curated ? curated.list.map(function (n) { return n.name; }) : [];

  function suggestions() {
    var out = [];
    var selected = curated ? curated.match(state.niches) : [];
    if (selected.length) {
      // Round-robin across both curated niches and any previous topics.
      var groups = state.niches.map(function (n) {
        var legacy = Object.keys(SUGGESTIONS).filter(function (k) { return same(k, n); })[0];
        if (legacy) return SUGGESTIONS[legacy];
        return curated.match([n]).length ? curated.accounts([n]).map(function (a) { return a.handle; }) : [];
      });
      var rounds = groups.reduce(function (m, g) { return Math.max(m, g.length); }, 0);
      for (var i = 0; i < rounds; i++) {
        groups.forEach(function (g) { if (g[i] && !has(out, g[i])) out.push(g[i]); });
      }
      return out;
    }
    if (curated) return curated.accounts([]).map(function (a) { return a.handle; });
    return ["@levelsio", "@gregisenberg", "@steveschoger", "@marclou", "@thejustinwelsh"];
  }

  function chip(parent, label, selected, fn, description) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "chip" + (description ? " tone" : "");
    b.setAttribute("aria-pressed", String(!!selected));
    b.textContent = label;
    if (description) {
      var small = document.createElement("small");
      small.textContent = description;
      b.appendChild(small);
    }
    b.dataset.choice = label;
    b.addEventListener("click", function () {
      if (saving) return;
      error(""); fn(); renderChoices();
      if (parent.id === "nicheChips" || parent.id === "previousNicheChips" || parent.id === "creatorSuggestions") {
        Array.prototype.some.call(parent.children, function (el) {
          if (el.dataset.choice === label) { el.focus({ preventScroll: true }); return true; }
          return false;
        });
      }
    });
    parent.appendChild(b);
  }

  function toggleNiche(n) {
    if (has(state.niches, n)) state.niches = remove(state.niches, n);
    else if (state.niches.length >= 5) error("You can choose up to 5 topics.");
    else state.niches.push(n);
  }

  function toggleCreator(h) {
    if (has(state.creators, h)) state.creators = remove(state.creators, h);
    else if (state.creators.length >= 5) error("You can choose up to 5 creators. Remove one to add another.");
    else state.creators.push(h);
  }

  function renderChoices() {
    var nc = $("nicheChips"); nc.textContent = "";
    NI_CURATED.forEach(function (n) { chip(nc, n, has(state.niches, n), function () { toggleNiche(n); }); });
    var pc = $("previousNicheChips"); pc.textContent = "";
    var previous = NI.concat(state.niches.filter(function (n) { return !has(NI, n) && !has(NI_CURATED, n); }));
    previous.forEach(function (n) { chip(pc, n, has(state.niches, n), function () { toggleNiche(n); }); });
    if (state.niches.some(function (n) { return !has(NI_CURATED, n); })) $("previousTopics").open = true;

    var cc = $("chosenCreators"); cc.textContent = "";
    state.creators.forEach(function (h) {
      chip(cc, h + "  ×", true, function () { state.creators = remove(state.creators, h); });
      cc.lastChild.setAttribute("aria-label", "Remove " + h);
    });
    $("creatorCount").textContent = state.creators.length + " of 5 selected";

    var sc = $("creatorSuggestions"); sc.textContent = "";
    var suggested = suggestions();
    var visible = showAllSuggestions ? suggested : suggested.slice(0, 10);
    visible.forEach(function (h) {
      var picked = has(state.creators, h);
      chip(sc, h, picked, function () { toggleCreator(h); });
      var b = sc.lastChild;
      b.classList.add("creator-suggestion");
      var a = curated && curated.account(h);
      if (a) {
        var meta = document.createElement("small");
        var group = curated.list.filter(function (n) { return n.accounts.indexOf(a) >= 0; })[0];
        var topic = document.createElement("span");
        topic.textContent = group ? group.name : "";
        var followers = document.createElement("span");
        followers.textContent = a.followers + " followers";
        meta.appendChild(topic);
        meta.appendChild(document.createTextNode(" · "));
        meta.appendChild(followers);
        b.appendChild(meta);
      }
      var action = document.createElement("span");
      action.className = "suggestion-action";
      action.textContent = picked ? "Added" : "Add";
      b.appendChild(action);
      b.setAttribute("aria-label", (picked ? "Remove " : "Add ") + h);
    });
    var more = $("moreSuggestions");
    more.hidden = suggested.length <= 10;
    more.textContent = showAllSuggestions ? "Show fewer suggestions" : "Show more suggestions";
    more.setAttribute("aria-expanded", String(showAllSuggestions));
    var tc = $("toneChips"); tc.textContent = "";
    TONES.forEach(function (t) { chip(tc, t[1], state.tone === t[0], function () { state.tone = t[0]; }, t[2]); });
    var gc = $("goalChips"); gc.textContent = "";
    GOALS.forEach(function (g) { chip(gc, g, state.goal === g, function () { state.goal = state.goal === g ? "" : g; }); });
  }

  function addCustomNiche() {
    var raw = $("customNiche").value.trim();
    if (!raw) return true;
    var parts = (curated ? curated.split(raw) : raw.split(",")).map(function (s) { return s.trim().replace(/\s+/g, " "); }).filter(Boolean);
    var next = state.niches.slice();
    parts.forEach(function (p) {
      var known = NI_CURATED.concat(NI).filter(function (n) { return same(n, p); })[0] || p;
      if (!has(next, known)) next.push(known);
    });
    if (next.length > 5) { error("You can choose up to 5 topics."); return false; }
    state.niches = next;
    $("customNiche").value = "";
    renderChoices();
    return true;
  }

  function addCreators() {
    var raw = $("creatorInput").value.trim();
    if (!raw) return true;
    var parts = raw.split(/[\s,]+/).filter(Boolean);
    var next = state.creators.slice();
    for (var i = 0; i < parts.length; i++) {
      var h = normalizeHandle(parts[i]);
      if (!h) { error("Enter a valid X handle, like @levelsio. Handles use up to 15 letters, numbers or underscores."); return false; }
      if (!has(next, h)) next.push(h);
    }
    if (next.length > 5) { error("You can choose up to 5 creators."); return false; }
    state.creators = next;
    $("creatorInput").value = "";
    renderChoices();
    return true;
  }

  function showStep(n, focus) {
    step = n;
    error("");
    document.querySelectorAll("[data-step]").forEach(function (el) { el.hidden = Number(el.getAttribute("data-step")) !== step; });
    $("stepLabel").textContent = "Step " + (step + 1) + " of 4";
    $("stepName").textContent = names[step];
    var pct = (step + 1) * 25;
    $("progressFill").style.width = pct + "%";
    $("progress").setAttribute("aria-valuenow", String(pct));
    $("back").hidden = step === 0;
    $("skipStep").hidden = step === 0;
    $("next").textContent = step === 3 ? "Finish setup" : "Continue";
    renderChoices();
    if (focus) {
      var h = document.querySelector('[data-step="' + step + '"] h1');
      if (h) h.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  }

  function setBusy(on) {
    saving = on;
    $("form").querySelectorAll("button").forEach(function (b) { b.disabled = on; });
    $("next").textContent = on ? "Saving…" : (step === 3 ? "Finish setup" : "Continue");
  }

  function saveLocal(row) {
    try {
      localStorage.removeItem("viraltray-demo-mode");
      localStorage.removeItem("viraltray-active-profile");
      var local = VT.profileRowToLocal(row, null);
      local.platform = "X";
      local.creatorsSkipped = false;
      localStorage.setItem("viraltray-profile", JSON.stringify(local));
    } catch (e) {}
  }

  async function saveGoal(goal) {
    if (!goal) return;
    var sb = VT.client;
    var existing = await sb.from("user_taste").select("user_notes").eq("user_id", user.id).maybeSingle();
    if (existing.error) throw existing.error;
    var note = "Creator goal: " + goal + ".";
    var old = existing.data && existing.data.user_notes ? String(existing.data.user_notes) : "";
    if (old.split("\n").indexOf(note) >= 0) return;
    var cleaned = old.split("\n").filter(function (line) { return line.indexOf("Creator goal: ") !== 0; }).join("\n").trim();
    var notes = cleaned ? cleaned + "\n" + note : note;
    var res;
    if (existing.data) {
      res = await sb.from("user_taste").update({ user_notes: notes, updated_at: new Date().toISOString() }).eq("user_id", user.id).select("user_id").maybeSingle();
    } else {
      res = await sb.from("user_taste").insert({ user_id: user.id, user_notes: notes, updated_at: new Date().toISOString() }).select("user_id").maybeSingle();
    }
    if (res.error) throw res.error;
    if (!res.data) throw new Error("Goal was not saved");
  }

  async function generate() {
    var route = window.ViralTrayOnboarding;
    route.setGeneration(user.id, "running");
    try {
      var session = await VT.getSession();
      if (!session || !session.user || session.user.id !== user.id) throw new Error("Not signed in");
      var key = VT.SUPABASE_URL;
      var response = await fetch(key + "/functions/v1/generate-trays", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer " + session.access_token,
          "apikey": VT.SUPABASE_PUBLISHABLE_KEY
        },
        body: JSON.stringify({ mode: "self" }),
        keepalive: true
      });
      var data = await response.json().catch(function () { return {}; });
      if (!response.ok) throw new Error("Generation failed");
      var results = Array.isArray(data.results) ? data.results : [];
      var made = results.some(function (r) { return r.status === "generated" || r.status === "partial" || (r.status === "skipped" && r.parts && r.parts.length); });
      if (!made) throw new Error("No tray generated");
      route.setGeneration(user.id, "done");
      $("finishText").textContent = "Your preferences are saved and your first drafts are ready to open.";
      $("finishText").hidden = true;
      window.ViralTrayCompletion.refresh($("finish"));
    } catch (e) {
      route.setGeneration(user.id, "failed");
      $("finishText").textContent = "Your preferences are saved. We couldn’t prepare your tray right now, so ViralTray will try again automatically at your daily tray time.";
      $("finishText").hidden = false;
      window.ViralTrayCompletion.refresh($("finish"));
    }
  }

  async function finish() {
    if (saving) return;
    error("");
    setBusy(true);
    try {
      var fields = {
        niche: state.niches.join(", "),
        favorite_creators: state.creators.slice(),
        voice_tone: state.tone,
        creator_goal: state.goal || null,
        onboarding_completed: true,
        onboarding_completed_at: new Date().toISOString()
      };
      var session = await VT.getSession();
      if (!session || !session.user || session.user.id !== user.id) {
        location.replace("./login.html?mode=login");
        return;
      }
      var current = await VT.client.from("profiles").select("*").eq("id", user.id).maybeSingle();
      if (current.error) throw current.error;
      profile = current.data;
      if (profile && profile.suspended) throw new Error("This account is suspended.");
      if (profile && !window.ViralTrayOnboarding.needs(profile)) {
        location.replace("./workspace.html");
        return;
      }
      await saveGoal(state.goal);
      if (!profile || !profile.timezone) {
        try { fields.timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Dhaka"; }
        catch (e) { fields.timezone = "Asia/Dhaka"; }
      }
      if (!profile || !profile.email) fields.email = user.email || "";
      if (!profile || !profile.x_handle) {
        var provider = user.app_metadata && user.app_metadata.provider;
        var meta = user.user_metadata || {};
        var own = (provider === "twitter" || provider === "x") ? normalizeHandle(meta.user_name || meta.preferred_username || meta.screen_name || "") : null;
        if (own) fields.x_handle = own;
      }
      var saved = await VT.saveProfile(user.id, fields);
      if (!saved || saved.error) throw (saved && saved.error) || new Error("Save failed");
      var verified = await VT.client.from("profiles").select("*").eq("id", user.id).maybeSingle();
      if (verified.error || !verified.data || !verified.data.onboarding_completed_at) throw new Error("Save not confirmed");
      saveLocal(verified.data);
      $("setup").hidden = true;
      $("finish").hidden = false;
      document.body.classList.add("vt-onboarding-finished");
      setupFinishTheme();
      $("finishText").hidden = true;
      window.ViralTrayCompletion.show($("finish"), { fallback: verified.data });
      $("finishTitle").focus({ preventScroll: true });
      window.scrollTo(0, 0);
      generate();
    } catch (e) {
      error(e && e.message === "This account is suspended." ? e.message : "Couldn’t save your preferences. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  function fillDefaults() {
    if (!state.niches.length) state.niches = [NI_CURATED[0] ? "Tech & AI news" : "AI Tools"];
    if (state.creators.length < 3) state.creators = suggestions().slice(0, 3);
    if (!state.tone) state.tone = "sharp-casual";
  }

  $("form").addEventListener("submit", function (e) {
    e.preventDefault();
    if (saving) return;
    error("");
    if (step === 0) {
      if (!addCustomNiche()) return;
      if (!state.niches.length) { error("Choose at least one topic or add your own."); return; }
    } else if (step === 1) {
      if (!addCreators()) return;
      if (state.creators.length < 3 || state.creators.length > 5) { error("Choose 3–5 favourite creators, or skip this step to use suggestions."); return; }
    } else if (step === 2 && !state.tone) {
      error("Choose a tone or skip this step to use Sharp & casual."); return;
    }
    if (step < 3) showStep(step + 1, true);
    else finish();
  });

  $("moreSuggestions").addEventListener("click", function () {
    if (saving) return;
    showAllSuggestions = !showAllSuggestions;
    renderChoices();
  });
  $("back").addEventListener("click", function () { if (!saving && step > 0) showStep(step - 1, true); });
  $("skipStep").addEventListener("click", function () {
    if (saving) return;
    if (step === 1) { state.creators = suggestions().slice(0, 3); $("creatorInput").value = ""; }
    if (step === 2) state.tone = "sharp-casual";
    if (step === 3) { state.goal = ""; finish(); return; }
    showStep(step + 1, true);
  });
  $("skipAll").addEventListener("click", function () {
    if (saving) return;
    if (step === 0 && !addCustomNiche()) return;
    fillDefaults();
    finish();
  });
  $("addNiche").addEventListener("click", function () { error(""); addCustomNiche(); $("customNiche").focus(); });
  $("addCreator").addEventListener("click", function () { error(""); addCreators(); $("creatorInput").focus(); });
  [["customNiche", addCustomNiche], ["creatorInput", addCreators]].forEach(function (pair) {
    $(pair[0]).addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        if (e.isComposing) return;
        e.preventDefault();
        error("");
        if ($(pair[0]).value.trim()) pair[1]();
        else $("form").requestSubmit();
      }
    });
  });
  function setupFinishTheme() {
    if ($("finishTheme")) return;
    var btn = document.createElement("button");
    btn.type = "button";
    btn.id = "finishTheme";
    btn.setAttribute("aria-label", "Toggle color theme");
    btn.title = "Toggle Light / Dark theme";
    function apply(theme) {
      document.body.setAttribute("data-theme", theme);
      btn.innerHTML = theme === "light"
        ? '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>'
        : '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
    }
    var initial = "dark";
    try { if (localStorage.getItem("viraltray-theme") === "light") initial = "light"; } catch (e) {}
    apply(initial);
    btn.addEventListener("click", function () {
      var next = document.body.getAttribute("data-theme") === "light" ? "dark" : "light";
      apply(next);
      try { localStorage.setItem("viraltray-theme", next); } catch (e) {}
    });
    var host = document.querySelector(".vt-onboarding-actions") || document.querySelector(".topbar");
    host.appendChild(btn);
  }
  $("finishSignOut").addEventListener("click", function () { $("signOut").click(); });

  $("signOut").addEventListener("click", async function () {
    await VT.signOut();
    window.ViralTrayRequireLogin.redirect();
  });

  function showStatus(text, retry) {
    $("setup").hidden = true;
    $("statusCard").hidden = false;
    $("statusText").textContent = text;
    $("retry").hidden = !retry;
  }

  async function init() {
    showStatus("Loading your profile…", false);
    try {
      if (!VT || !VT.client || !window.ViralTrayOnboarding) throw new Error("Unavailable");
      var session = await VT.getSession();
      if (!session || !session.user) { location.replace("./login.html?mode=login"); return; }
      user = session.user;
      $("signOut").hidden = false;
      var res = await VT.client.from("profiles").select("*").eq("id", user.id).maybeSingle();
      if (res.error) throw res.error;
      profile = res.data;
      if (profile && profile.suspended) { location.replace("./workspace.html"); return; }
      if (profile && !window.ViralTrayOnboarding.needs(profile)) { location.replace("./workspace.html"); return; }
      if (profile) {
        state.niches = (curated ? curated.split(profile.niche) : String(profile.niche || "").split(",").map(function (s) { return s.trim(); }).filter(Boolean)).slice(0, 5);
        (profile.favorite_creators || []).forEach(function (raw) {
          var h = normalizeHandle(raw);
          if (h && !has(state.creators, h) && state.creators.length < 5) state.creators.push(h);
        });
        var maintenance = await VT.applyMaintenanceAndBanner(profile);
        if (maintenance && maintenance.blocked) return;
      }
      $("statusCard").hidden = true;
      $("setup").hidden = false;
      showStep(0, false);
    } catch (e) {
      showStatus("Couldn’t load your profile. Check your connection and try again.", true);
    }
  }
  $("retry").addEventListener("click", init);
  init();
})();
