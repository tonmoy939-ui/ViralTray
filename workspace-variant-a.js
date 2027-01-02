/* ==========================================================================
   ViralTray — Workspace Variant A Controller
   ========================================================================== */
(function () {
  "use strict";

  const TIPS = [
    { n: 1, cat: "Morning playbook", text: "Reply-first rule: spend the first 30 minutes of the morning replying to bigger AI and design accounts before posting anything." },
    { n: 2, cat: "Morning playbook", text: "Pick 10 fresh posts (under 1 hour old) in AI tools, marketing and UI/UX and leave replies that add one real point." },
    { n: 3, cat: "Morning playbook", text: "Post your first original draft mid-morning, after replies have warmed up your profile visits." },
    { n: 4, cat: "Morning playbook", text: "Screenshot + 2-line critique: show the screen, name one problem, suggest one fix. Short beats long." },
    { n: 5, cat: "Morning playbook", text: "Side-by-side comparisons travel furthest: same task, two apps, one line of opinion." },
    { n: 6, cat: "Morning playbook", text: "Before/after redesigns with a closing question (\"Left or right?\") pull replies." },
    { n: 7, cat: "Night playbook", text: "Night block: reply again for 20 minutes to everyone who answered your posts and replies today." },
    { n: 8, cat: "Night playbook", text: "Bookmarkable lists win saves: \"7 AI tools I actually use for UI work\" beats a vague opinion." },
    { n: 9, cat: "Night playbook", text: "Turn your best-performing reply of the day into tomorrow's original post." },
    { n: 10, cat: "Night playbook", text: "Avoid generic \"let's connect\" posts. They pull very few views and say nothing about you." },
    { n: 11, cat: "Night playbook", text: "Quote-tweet trending AI launches early with one sharp design angle." },
    { n: 12, cat: "From this week's research", text: "Check bookmarks and profile visits, not just likes. Saves show what people found useful." },
    { n: 13, cat: "From this week's research", text: "Across 107 fast-growing small accounts, the median account made 76% of its posts as replies." },
    { n: 14, cat: "From this week's research", text: "Saveable lists, videos and X Articles broke out most often for small accounts." },
    { n: 15, cat: "From this week's research", text: "In small-account breakout studies, almost 90% of top posts paired a screenshot or video with a short, casual opinion." },
    { n: 16, cat: "From this week's research", text: "Keep a pinned post that shows clearly what you post about so every profile visit converts to a follow." }
  ];

  const TIPS_UI = {
    "show": "Show tips",
    "close": "Close tips",
    "title": "Tips for today",
    "subtitle": "Three ideas to help you create and connect.",
    "kicker": "ViralTray tips",
    "mobile_title": "A little inspiration.",
    "swipe": "Swipe to read each tip.",
    "more": "Show 3 more",
    "shuffle": "Shuffle tips",
    "tap_close": "Tap outside to close",
    "desktop_close_before": "Click outside or press",
    "desktop_close_after": "to close",
    "previous": "Previous tip",
    "next": "Next tip",
    "position1": "Tip 1 of 3",
    "position2": "Tip 2 of 3",
    "position3": "Tip 3 of 3",
    "show1": "Show tip 1",
    "show2": "Show tip 2",
    "show3": "Show tip 3",
    "morning": "Morning playbook",
    "night": "Night playbook",
    "research": "From this week's research"
  };

  const PRO_THEMES = [
    { key: "white", name: "White", desc: "Premium light glass" },
    { key: "green", name: "Green", desc: "Premium dark glass" },
    { key: "metallic", name: "Metallic", desc: "Brushed-metal tiles" },
    { key: "silver", name: "Silver", desc: "Brushed-silver tiles" }
  ];

  const DEFAULT_WHY_MAP = [
    "Relatable, timely, and sparks builder FOMO.",
    "Provocative take + debate bait.",
    "Strong contrarian angle on UX most founders ignore.",
    "Practical value + saveable structure.",
    "High-signal observation that invites replies.",
    "Clear before/after framing that travels well."
  ];

  const STORAGE_FOR_LATER = "viraltray-for-later-v1";
  const STORAGE_PRO_THEME = "viraltray-pro-theme";
  const STORAGE_BRIGHTNESS = "viraltray-brightness-v1";

  const hi = (name, size, cls) => (window.VTIcon ? window.VTIcon(name, { size: size || 16, className: cls || "" }) : "");
  const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

  function formatShortDate(iso) {
    if (!iso) return "";
    const parts = String(iso).slice(0, 10).split("-");
    if (parts.length !== 3) return iso;
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const m = months[Number(parts[1]) - 1];
    return m ? (m + " " + Number(parts[2])) : iso;
  }

  function viralLabel(scoreStr) {
    const m = typeof scoreStr === "number" || typeof scoreStr === "string"
      ? String(scoreStr).trim().match(/^(\d+(?:\.\d+)?|\.\d+)(?:\s*\/\s*10)?$/) : null;
    if (!m) return "";
    const n = Number(m[1]);
    if (!isFinite(n) || n < 1 || n > 10) return "";
    if (n >= 8) return "Viral score: High";
    if (n >= 5) return "Viral score: Medium";
    return "Viral score: Low";
  }

  function closeWhyPopovers(except) {
    document.querySelectorAll('[data-va-info][aria-expanded="true"]').forEach(btn => {
      if (btn === except) return;
      btn.setAttribute("aria-expanded", "false");
      const pop = btn.nextElementSibling;
      if (pop) pop.hidden = true;
    });
  }

  function shortTitle(text) {
    const clean = String(text || "").replace(/\s+/g, " ").trim();
    if (!clean) return "Saved draft";
    return clean.length > 42 ? clean.slice(0, 41) + "…" : clean;
  }


  const BULB_PRIORITY = ["red", "coral", "white", "blue", "purple", "cyan", "green", "pink", "amber"];
  const BULB_TYPES = {
    red:    { key: "tip_bulb_alert",     label: "Account alert",   accent: "#EF4444" },
    coral:  { key: "tip_bulb_important", label: "Important tip",   accent: "#FB7185" },
    white:  { key: "tip_bulb_task",      label: "Task reminder",   accent: "#94A3B8" },
    blue:   { key: "tip_bulb_insight",   label: "Post insights",   accent: "#3B82F6" },
    purple: { key: "tip_bulb_ai",        label: "AI suggestion",   accent: "#A855F7" },
    cyan:   { key: "tip_bulb_trend",     label: "Trend alert",     accent: "#06B6D4" },
    green:  { key: "tip_bulb_feature",   label: "Feature tip",     accent: "#22C55E" },
    pink:   { key: "tip_bulb_milestone", label: "Milestone",       accent: "#EC4899" },
    amber:  { key: "tip_bulb_new",       label: "New tip",         accent: "#F5A524" }
  };

  function bulbTr(key, fallback) {
    try {
      if (window.ViralTrayI18n && window.ViralTrayTranslations && window.ViralTrayTranslations.en[key]) {
        return window.ViralTrayI18n.t(key) || fallback;
      }
    } catch (e) {}
    return fallback;
  }

  const VTBulbHelper = {
    messages: [
      {
        id: "tip-2027-01-02-visual-card",
        type: "amber",
        priority: 9,
        publishedAt: "2027-01-02T06:00:00+06:00",
        title: "Add a screenshot to your design post",
        body: "Visual posts with a clean UI crop or before/after comparison get 2.4x more bookmarks than text-only drafts.",
        target: "first-card"
      },
      {
        id: "tip-2027-01-02-feature-forlater",
        type: "green",
        priority: 7,
        publishedAt: "2027-01-02T06:00:00+06:00",
        title: "Did you know you can queue drafts for another day?",
        body: "Keep your best backup posts ready without losing them when tomorrow's tray refreshes.",
        steps: [
          "Tap the bookmark icon on any post card to save it to For later.",
          "Open For later in the left sidebar and drag cards into your preferred order.",
          "Pick a target date so you always know what goes out next."
        ]
      }
    ],
    extraProviders: [],
    animatedThisVisit: false,

    registerProvider(fn) {
      if (typeof fn === "function") this.extraProviders.push(fn);
    },

    registerMessages(list) {
      if (!Array.isArray(list)) return;
      list.forEach(msg => {
        if (!msg || !msg.id) return;
        const idx = this.messages.findIndex(m => m.id === msg.id);
        if (idx >= 0) this.messages[idx] = msg;
        else this.messages.push(msg);
      });
    },

    getUserId() {
      try {
        const u = window.VTVariantA && window.VTVariantA.api && window.VTVariantA.api.getUser && window.VTVariantA.api.getUser();
        if (u && u.id) return String(u.id);
      } catch (e) {}
      return "anon";
    },

    seenKey() { return "viraltray-bulb-seen-" + this.getUserId(); },

    glowDayKey() {
      const d = (window.VTVariantA && window.VTVariantA.tipProfileDate) ? window.VTVariantA.tipProfileDate() : new Date().toISOString().slice(0, 10);
      return "viraltray-bulb-glows-" + this.getUserId() + "-" + d;
    },

    ensureBaselineSeen() {
      const key = this.seenKey();
      try {
        const raw = localStorage.getItem(key);
        if (raw) return JSON.parse(raw);
        const baseline = {};
        for (let i = 1; i <= TIPS.length; i++) baseline["baseline-tip-" + i] = true;
        localStorage.setItem(key, JSON.stringify(baseline));
        return baseline;
      } catch (e) { return {}; }
    },

    getSeenMap() { return this.ensureBaselineSeen(); },

    markSeen(ids) {
      const map = this.getSeenMap();
      (ids || []).forEach(id => { map[id] = true; });
      try { localStorage.setItem(this.seenKey(), JSON.stringify(map)); } catch (e) {}
    },

    getAllMessages() {
      const out = this.messages.slice();
      this.extraProviders.forEach(fn => {
        try {
          const items = fn();
          if (Array.isArray(items)) items.forEach(m => { if (m && m.id) out.push(m); });
        } catch (e) {}
      });
      return out.sort((a, b) => {
        const pa = BULB_PRIORITY.indexOf(a.type);
        const pb = BULB_PRIORITY.indexOf(b.type);
        return (pa === -1 ? 99 : pa) - (pb === -1 ? 99 : pb);
      });
    },

    getUnseenMessages() {
      const seen = this.getSeenMap();
      return this.getAllMessages().filter(m => !seen[m.id]);
    },

    canGlowToday() {
      try {
        const rec = JSON.parse(localStorage.getItem(this.glowDayKey()) || '{"count":0,"ids":[]}');
        return rec;
      } catch (e) { return { count: 0, ids: [] }; }
    },

    recordGlow(msgId) {
      try {
        const rec = this.canGlowToday();
        if (!rec.ids.includes(msgId)) {
          rec.ids.push(msgId);
          rec.count = rec.ids.length;
          localStorage.setItem(this.glowDayKey(), JSON.stringify(rec));
        }
      } catch (e) {}
    },

    clearLightSpill(fade) {
      const btn = document.getElementById("vaTipHeaderBtn");
      if (btn) {
        btn.classList.remove("vt-bulb-glowing", "vt-bulb-animate");
        btn.removeAttribute("data-bulb-color");
        const badge = btn.querySelector(".vt-bulb-count");
        if (badge) badge.remove();
      }
      document.querySelectorAll(".vt-bulb-spill").forEach(el => {
        if (fade) { el.classList.add("is-fading"); setTimeout(() => el.remove(), 260); }
        else el.remove();
      });
      document.querySelectorAll(".vt-card-bulb-glow").forEach(el => {
        el.classList.remove("vt-card-bulb-glow", "vt-card-bulb-pulse");
        el.removeAttribute("data-bulb-color");
        const tag = el.querySelector(".vt-card-bulb-badge");
        if (tag) tag.remove();
      });
      document.querySelectorAll(".vt-sidebar-bulb-glow").forEach(el => {
        el.classList.remove("vt-sidebar-bulb-glow");
        el.removeAttribute("data-bulb-color");
      });
    },

    applyBulbGlow() {
      this.clearLightSpill(false);
      const btn = document.getElementById("vaTipHeaderBtn");
      if (!btn) return;
      const unseen = this.getUnseenMessages();
      if (!unseen.length) return;
      const top = unseen[0];
      const rec = this.canGlowToday();
      const urgent = top.type === "red" || top.type === "coral" || top.type === "white";
      if (!urgent && rec.count >= 2 && !rec.ids.includes(top.id)) return;
      this.recordGlow(top.id);

      const color = BULB_TYPES[top.type] ? top.type : "amber";
      btn.setAttribute("data-bulb-color", color);
      btn.classList.add("vt-bulb-glowing");
      const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (!this.animatedThisVisit && !reduced) {
        btn.classList.add("vt-bulb-animate");
        this.animatedThisVisit = true;
      }
      if (unseen.length > 1) {
        const b = document.createElement("span");
        b.className = "vt-bulb-count";
        b.textContent = String(unseen.length > 9 ? "9+" : unseen.length);
        btn.appendChild(b);
      }

      // Concept 6 radial light spill anchored to topbar bulb
      const main = document.querySelector(".vt-va-main");
      if (main) {
        const spill = document.createElement("div");
        spill.className = "vt-bulb-spill" + (reduced ? "" : " is-animating");
        spill.setAttribute("data-bulb-color", color);
        spill.setAttribute("aria-hidden", "true");
        main.appendChild(spill);
      }

      // Optional target highlight (card or sidebar item)
      if (top.target === "first-card") {
        const card = document.querySelector("#vaContent .vt-va-card");
        if (card) {
          card.classList.add("vt-card-bulb-glow");
          if (!reduced) card.classList.add("vt-card-bulb-pulse");
          card.setAttribute("data-bulb-color", color);
          if (!card.querySelector(".vt-card-bulb-badge")) {
            const tag = document.createElement("div");
            tag.className = "vt-card-bulb-badge";
            tag.innerHTML = hi("bulb", 13) + "<span>" + esc(bulbTr("tip_bulb_for_post", "Tip for this post")) + "</span>";
            card.insertBefore(tag, card.firstChild);
          }
        }
      } else if (typeof top.target === "string" && top.target.startsWith("selector:")) {
        const sel = top.target.slice(9);
        document.querySelectorAll(sel).forEach(el => {
          el.classList.add("vt-sidebar-bulb-glow");
          el.setAttribute("data-bulb-color", color);
        });
      }
    },

    renderHelperGroupsHtml() {
      const msgs = this.getAllMessages();
      if (!msgs.length) return "";
      const groups = {};
      msgs.forEach(m => {
        const t = BULB_TYPES[m.type] ? m.type : "amber";
        (groups[t] ||= []).push(m);
      });
      const orderedKeys = BULB_PRIORITY.filter(k => groups[k] && groups[k].length);
      if (!orderedKeys.length) return "";

      let html = '<div class="vt-tips-helper-wrap">';
      html += '<div class="vt-tips-helper-head"><span>' + esc(bulbTr("tip_bulb_helper_title", "For you right now")) + '</span></div>';
      orderedKeys.forEach(type => {
        const meta = BULB_TYPES[type];
        const items = groups[type];
        html += '<div class="vt-bulb-group" data-bulb-color="' + type + '">';
        html += '<div class="vt-bulb-group-pill"><span class="vt-bulb-dot"></span><span>' + esc(bulbTr(meta.key, meta.label)) + '</span></div>';
        items.forEach(m => {
          html += '<article class="vt-bulb-msg" data-bulb-msg="' + esc(m.id) + '">';
          html += '<h4>' + esc(m.title) + '</h4>';
          if (m.body) html += '<p>' + esc(m.body) + '</p>';
          if (Array.isArray(m.steps) && m.steps.length) {
            html += '<ol class="vt-bulb-steps">' + m.steps.map(st => '<li>' + esc(st) + '</li>').join("") + '</ol>';
          }
          if (m.extraHtml) html += m.extraHtml;
          if (m.cta && m.cta.label) {
            html += '<button type="button" class="vt-bulb-cta" data-bulb-cta="' + esc(m.id) + '">' + esc(m.cta.label) + '</button>';
          }
          html += '</article>';
        });
        html += '</div>';
      });
      html += '</div>';
      return html;
    }
  };
  window.VTBulbHelper = VTBulbHelper;


  window.VTInfoPanel = {
    sanitizeUrl(raw) {
      if (!raw || typeof raw !== "string") return null;
      const t = raw.trim();
      if (!t || t.toLowerCase() === "none" || t.toLowerCase() === "null") return null;
      try {
        const u = new URL(t);
        if (u.protocol === "https:" || u.protocol === "http:") return u.href;
      } catch (e) {}
      return null;
    },
    typeLabel(t) {
      const map = {
        social_post: "Social post",
        blog: "Blog",
        book_excerpt: "Book excerpt",
        code_snippet: "Code snippet",
        news: "News",
        design_showcase: "Design showcase",
        none: "Original angle"
      };
      return map[t] || (t ? String(t).replace(/_/g, " ") : "Source");
    },
    renderPopover(opts) {
      const id = opts.id || "";
      const tab = opts.tab || "post_drafts";
      const safeUrl = this.sanitizeUrl(opts.sourceUrl);
      const handle = opts.sourceHandle || "";
      const platform = opts.sourcePlatform || (safeUrl ? "Web" : "");
      const sourceType = opts.sourceType || (safeUrl ? "social_post" : "none");
      const thumb = this.sanitizeUrl(opts.sourceThumbnail);
      const rating = opts.rating || "";
      const captions = Array.isArray(opts.captions) ? opts.captions.filter(Boolean) : [];
      const baCaption = opts.beforeAfterCaption || "";
      const whyText = opts.whyText || "";
      const liked = !!opts.liked;
      const disliked = !!opts.disliked;
      const tr = (k, fb) => bulbTr(k, fb);

      let html = '<div class="vt-why-popover vt-source-popover" role="dialog" aria-label="Source and credit info" id="vt-info-' + esc(id) + '" hidden>';
      html += '<div class="vt-source-head">' +
        '<span class="vt-source-title">' + hi("info", 14) + '<span>' + esc(tr("info_panel_source", "Original source")) + '</span></span>' +
        (rating ? '<span class="vt-source-rating">' + esc(tr("info_panel_rating", "Rating")) + ': ' + esc(rating) + '</span>' : '') +
      '</div>';

      html += '<div class="vt-source-box">';
      if (thumb) html += '<img class="vt-source-thumb" src="' + esc(thumb) + '" alt="Source thumbnail" loading="lazy">';
      html += '<div class="vt-source-meta">';
      html += '<div class="vt-source-badges">';
      if (platform) html += '<span class="vt-source-pill">' + esc(platform) + '</span>';
      html += '<span class="vt-source-pill is-type">' + esc(this.typeLabel(sourceType)) + '</span>';
      if (handle) html += '<span class="vt-source-handle">' + esc(handle) + '</span>';
      html += '</div>';
      if (safeUrl) {
        html += '<a class="vt-source-link" href="' + esc(safeUrl) + '" target="_blank" rel="noopener noreferrer">' + esc(tr("info_panel_open_source", "Open source")) + ' ↗</a>';
      } else {
        html += '<span class="vt-source-none">' + esc(tr("info_panel_no_source", "Original angle (no external link)")) + '</span>';
      }
      html += '</div></div>';

      if (whyText) {
        html += '<div class="vt-source-sec"><div class="vt-source-sec-lbl">' + esc(tr("info_panel_why", "Why this draft")) + '</div><div class="vt-why-txt">' + esc(whyText) + '</div></div>';
      }

      if (captions.length) {
        html += '<div class="vt-source-sec"><div class="vt-source-sec-lbl">' + esc(tr("info_panel_credit_captions", "Credit captions")) + '</div><div class="vt-credit-list">';
        captions.slice(0, 3).forEach((cap, idx) => {
          html += '<div class="vt-credit-row"><span class="vt-credit-txt">' + esc(cap) + '</span><button type="button" class="vt-credit-copy" data-info-copy="' + esc(cap) + '" data-info-id="' + esc(id) + '" data-info-tab="' + esc(tab) + '">' + esc(tr("info_panel_copy", "Copy")) + '</button></div>';
        });
        html += '</div></div>';
      }

      if (baCaption) {
        html += '<div class="vt-source-sec"><div class="vt-source-sec-lbl">' + esc(tr("info_panel_before_after", "Before / after caption")) + '</div>' +
          '<div class="vt-credit-row is-ba"><span class="vt-credit-txt">' + esc(baCaption) + '</span><button type="button" class="vt-credit-copy" data-info-copy="' + esc(baCaption) + '" data-info-id="' + esc(id) + '" data-info-tab="' + esc(tab) + '">' + esc(tr("info_panel_copy", "Copy")) + '</button></div>' +
        '</div>';
      }

      html += '<div class="vt-source-fb">' +
        '<span class="vt-source-fb-lbl">' + esc(tr("info_panel_feedback", "Help AI learn")) + '</span>' +
        '<div class="vt-source-fb-btns">' +
          '<button type="button" class="vt-info-vote-btn ' + (liked ? 'is-like' : '') + '" data-info-vote="like" data-info-tab="' + esc(tab) + '" data-info-id="' + esc(id) + '" aria-pressed="' + liked + '">' + hi("thumbsUp", 14) + '<span>' + esc(tr("info_panel_like", "Like")) + '</span></button>' +
          '<button type="button" class="vt-info-vote-btn ' + (disliked ? 'is-dislike' : '') + '" data-info-vote="dislike" data-info-tab="' + esc(tab) + '" data-info-id="' + esc(id) + '" aria-pressed="' + disliked + '">' + hi("thumbsDown", 14) + '<span>' + esc(tr("info_panel_dislike", "Dislike")) + '</span></button>' +
        '</div>' +
      '</div>';

      html += '</div>';
      return html;
    }
  };

  window.VTVariantA = {
    initialized: false,
    api: null,
    nav: "tray",
    subtab: "drafts",
    tipIdx: 0,
    forLater: [],
    editingId: null,
    openMenuId: null,
    dragIdx: null,
    interactedIds: new Set(),
    viewedIds: new Set(),
    skippedIds: new Set(),
    observer: null,

    init(api) {
      if (this.initialized) return;
      this.initialized = true;
      this.api = api;
      document.body.classList.add("vt-va-body");
      this.buildShell();
      this.loadForLaterLocal();
      this.applySavedProThemeAndBrightness();
      this.bindGlobalEvents();
      if (window.VTScheduler) window.VTScheduler.init();
      if (window.VTBulbExtras) window.VTBulbExtras.init();
      this.renderSidebarForLater();
      if (window.VTScheduler) window.VTScheduler.renderSidebarWidget();
      this.renderMain();
      this.syncForLaterFromCloud();
      this.scheduleTipSnackbar();
    },

    isProOrAdmin() {
      if (this.api && typeof this.api.isProOrAdmin === "function") return !!this.api.isProOrAdmin();
      try {
        const p = JSON.parse(localStorage.getItem("viraltray-profile") || "null");
        if (p && (p.plan === "pro" || p.plan === "creator_pro" || p.is_admin === true)) return true;
      } catch (e) {}
      return false;
    },

    logSignal(signal, item, extra) {
      try {
        const sb = this.api && this.api.getSb ? this.api.getSb() : null;
        const user = this.api && this.api.getUser ? this.api.getUser() : null;
        if (!sb || !user) return;
        const localId = item && item.id ? String(item.id) : null;
        const draftId = (this.api && this.api.getDraftRowId && localId) ? this.api.getDraftRowId(localId) : null;
        const tab = (extra && extra.tab) || "post_drafts";
        const variant = (extra && extra.variant) || null;
        const text = (extra && extra.text) || (item && item.text) || null;
        sb.from("draft_signals").insert({
          user_id: user.id,
          draft_id: draftId || null,
          local_id: localId,
          tab: tab,
          signal: signal,
          variant: variant,
          text_snapshot: text ? String(text).slice(0, 600) : null,
          metadata: (extra && extra.meta) || {}
        }).then(() => {}).catch(() => {});
        if (["posted", "copied", "like", "dislike", "edited"].includes(signal)) {
          sb.from("draft_feedback").insert({
            user_id: user.id,
            draft_id: draftId || null,
            tab: tab,
            action: signal,
            variant: variant,
            text_snapshot: text ? String(text).slice(0, 600) : null
          }).then(() => {}).catch(() => {});
        }
      } catch (e) {}
    },

    applySavedProThemeAndBrightness() {
      const pro = this.isProOrAdmin();
      let savedPt = "";
      try { savedPt = localStorage.getItem(STORAGE_PRO_THEME) || ""; } catch (e) {}
      if (pro && PRO_THEMES.some(t => t.key === savedPt)) {
        document.documentElement.setAttribute("data-pro-theme", savedPt);
      } else {
        document.documentElement.removeAttribute("data-pro-theme");
      }
      let bVal = 50;
      try {
        const raw = localStorage.getItem(STORAGE_BRIGHTNESS);
        if (raw !== null && !isNaN(Number(raw))) bVal = Math.max(0, Math.min(100, Number(raw)));
      } catch (e) {}
      this.applyBrightness(pro ? bVal : 50, false);
    },

    setProTheme(themeKey) {
      if (!this.isProOrAdmin()) return;
      if (themeKey && PRO_THEMES.some(t => t.key === themeKey)) {
        document.documentElement.setAttribute("data-pro-theme", themeKey);
        try { localStorage.setItem(STORAGE_PRO_THEME, themeKey); } catch (e) {}
      } else {
        document.documentElement.removeAttribute("data-pro-theme");
        try { localStorage.removeItem(STORAGE_PRO_THEME); } catch (e) {}
      }
      if (this.nav === "settings") this.renderMain();
    },

    applyBrightness(val, persist) {
      const clamped = Math.max(0, Math.min(100, Number(val)));
      const factor = (0.76 + (clamped / 100) * 0.46).toFixed(3);
      document.documentElement.style.setProperty("--va-bright-filter", "brightness(" + factor + ")");
      document.documentElement.style.setProperty("--hgb", (clamped / 100).toFixed(2));
      if (persist && this.isProOrAdmin()) {
        try { localStorage.setItem(STORAGE_BRIGHTNESS, String(clamped)); } catch (e) {}
      }
      const out = document.getElementById("vaBrightPct");
      if (out) out.textContent = Math.round(clamped) + "%";
    },

    loadForLaterLocal() {
      try {
        const raw = localStorage.getItem(STORAGE_FOR_LATER);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) { this.forLater = parsed; return; }
        }
      } catch (e) {}
      this.forLater = [];
    },

    saveForLaterLocal() {
      try { localStorage.setItem(STORAGE_FOR_LATER, JSON.stringify(this.forLater)); } catch (e) {}
    },

    async syncForLaterFromCloud() {
      const sb = this.api && this.api.getSb ? this.api.getSb() : null;
      const user = this.api && this.api.getUser ? this.api.getUser() : null;
      if (!sb || !user) return;
      try {
        const { data, error } = await sb.from("saved_drafts").select("*").eq("user_id", user.id).order("sort_order", { ascending: true }).order("created_at", { ascending: false });
        if (!error && Array.isArray(data)) {
          this.forLater = data.map((r, i) => ({
            id: r.id, draft_id: r.draft_id, local_id: r.local_id || r.id,
            title: r.title || shortTitle(r.draft_text), draft_text: r.draft_text,
            why_text: r.why_text || "", viral_score: r.viral_score || "",
            post_date: r.post_date || "", sort_order: r.sort_order != null ? r.sort_order : i
          }));
          this.saveForLaterLocal();
          this.renderSidebarForLater();
          if (this.nav === "forlater" || (this.nav === "tray" && this.subtab === "drafts")) this.renderMain();
        }
      } catch (e) {}
    },

    isSavedForLater(localId) {
      return this.forLater.some(x => x.local_id === localId);
    },

    async toggleSaveForLater(item, text, why, score) {
      const existingIdx = this.forLater.findIndex(x => x.local_id === item.id);
      const sb = this.api && this.api.getSb ? this.api.getSb() : null;
      const user = this.api && this.api.getUser ? this.api.getUser() : null;
      if (existingIdx >= 0) {
        const removed = this.forLater.splice(existingIdx, 1)[0];
        this.saveForLaterLocal();
        this.renderSidebarForLater();
        this.logSignal("removed_from_later", item, { text });
        if (sb && user && removed && removed.id && !String(removed.id).startsWith("fl-")) {
          sb.from("saved_drafts").delete().eq("id", removed.id).eq("user_id", user.id).then(() => {}).catch(() => {});
        }
        return false;
      }
      const entry = {
        id: "fl-" + Date.now(), local_id: item.id, title: shortTitle(text),
        draft_text: text, why_text: why || "", viral_score: score || "", post_date: "", sort_order: 0
      };
      this.forLater.unshift(entry);
      this.forLater.forEach((x, idx) => { x.sort_order = idx; });
      this.saveForLaterLocal();
      this.renderSidebarForLater();
      this.logSignal("saved_for_later", item, { text });
      if (sb && user) {
        try {
          const draftId = this.api && this.api.getDraftRowId ? this.api.getDraftRowId(item.id) : null;
          const { data } = await sb.from("saved_drafts").insert({
            user_id: user.id, draft_id: draftId || null, local_id: item.id, title: entry.title,
            draft_text: entry.draft_text, why_text: entry.why_text || null, viral_score: entry.viral_score || null,
            post_date: null, sort_order: 0
          }).select().single();
          if (data && data.id) { entry.id = data.id; this.saveForLaterLocal(); }
        } catch (e) {}
      }
      return true;
    },

    async removeForLaterByIndex(idx) {
      const removed = this.forLater.splice(idx, 1)[0];
      if (!removed) return;
      this.forLater.forEach((x, i) => { x.sort_order = i; });
      this.saveForLaterLocal();
      this.renderSidebarForLater();
      this.logSignal("removed_from_later", { id: removed.local_id }, { text: removed.draft_text });
      const sb = this.api && this.api.getSb ? this.api.getSb() : null;
      const user = this.api && this.api.getUser ? this.api.getUser() : null;
      if (sb && user && removed.id && !String(removed.id).startsWith("fl-")) {
        sb.from("saved_drafts").delete().eq("id", removed.id).eq("user_id", user.id).then(() => {}).catch(() => {});
      }
      if (this.nav === "forlater" || (this.nav === "tray" && this.subtab === "drafts")) this.renderMain();
    },

    async updateForLaterDate(idx, dateVal) {
      const entry = this.forLater[idx];
      if (!entry) return;
      entry.post_date = dateVal || "";
      this.saveForLaterLocal();
      this.renderSidebarForLater();
      if (this.nav === "forlater") this.renderMain();
      const sb = this.api && this.api.getSb ? this.api.getSb() : null;
      const user = this.api && this.api.getUser ? this.api.getUser() : null;
      if (sb && user && entry.id && !String(entry.id).startsWith("fl-")) {
        sb.from("saved_drafts").update({ post_date: dateVal || null }).eq("id", entry.id).eq("user_id", user.id).then(() => {}).catch(() => {});
      }
    },

    async reorderForLater(fromIdx, toIdx) {
      if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0 || fromIdx >= this.forLater.length || toIdx >= this.forLater.length) return;
      const moved = this.forLater.splice(fromIdx, 1)[0];
      this.forLater.splice(toIdx, 0, moved);
      this.forLater.forEach((x, i) => { x.sort_order = i; });
      this.saveForLaterLocal();
      this.renderSidebarForLater();
      if (this.nav === "forlater") this.renderMain();
      this.logSignal("reordered_later", { id: moved.local_id }, { text: moved.draft_text, meta: { from: fromIdx, to: toIdx } });
      const sb = this.api && this.api.getSb ? this.api.getSb() : null;
      const user = this.api && this.api.getUser ? this.api.getUser() : null;
      if (sb && user) {
        this.forLater.forEach((x, i) => {
          if (x.id && !String(x.id).startsWith("fl-")) {
            sb.from("saved_drafts").update({ sort_order: i }).eq("id", x.id).eq("user_id", user.id).then(() => {}).catch(() => {});
          }
        });
      }
    },

    buildShell() {
      const legacyMain = document.querySelector("main.vt-workspace-wrap");
      const shell = document.createElement("div");
      shell.className = "vt-va-shell";
      shell.id = "vtVaShell";
      shell.innerHTML =
        '<div class="vt-va-backdrop" id="vaBackdrop"></div>' +
        '<aside class="vt-va-sidebar" id="vaSidebar" aria-label="Workspace navigation">' +
          '<div style="display:flex;align-items:center;gap:6px;">' +
            '<a href="index.html" class="vt-va-brand" aria-label="ViralTray Home">' +
              "<span class=\"vt-va-brand-mark\"><svg class=\"vt-logo-icon\" xmlns=\"http://www.w3.org/2000/svg\" width=\"32\" height=\"22\" viewBox=\"0 0 146 96\" fill=\"#F5A524\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M 26 4 C 30 0 43 -1 49 5 C 55 11 55 19 51 30 L 41 57 C 40 60 42 61 45 57 L 53 39 C 54 37 56 37 58 37 L 88 37 L 115 15 C 126 6 136 6 141 14 C 146 23 141 34 132 42 L 119 53 C 117 55 115 54 115 52 C 115 51 116 50 118 49 C 126 41 132 32 129 26 C 127 20 120 22 113 27 L 48 77 C 35 87 23 93 13 91 C 3 90 -1 80 1 70 C 2 65 5 57 8 49 L 19 17 C 21 11 23 7 26 4 Z\"/><path d=\"M 132 44 L 142 72 C 146 83 142 94 130 96 L 36 96 L 53 84 C 55 83 57 82 60 82 L 119 82 C 125 82 126 78 123 71 L 117 56 Z\"/></svg></span>" +
              "<span class=\"vt-va-brand-name\"><svg class=\"vt-logo-word\" xmlns=\"http://www.w3.org/2000/svg\" width=\"77.0\" height=\"20\" viewBox=\"0 0 369.54 96\" role=\"img\" aria-label=\"viraltray\" translate=\"no\"><g transform=\"scale(0.09329)\"><path fill=\"#FFFFFF\" class=\"vt-wm\" d=\"M278 668 434 219H555L345 770H209L0 219H122Z\"/><path fill=\"#F5A524\" class=\"vt-wm-i\" d=\"M730 219V770H616V219Z M 616.00 0.00 H 730.00 V 114.00 H 616.00 Z\"/><path fill=\"#FFFFFF\" class=\"vt-wm\" d=\"M1134 210V328H1105Q1038 328 1003.5 362Q969 396 969 480V770H855V219H969V299Q994 257 1035.5 233.5Q1077 210 1134 210Z\"/><path fill=\"#FFFFFF\" class=\"vt-wm\" d=\"M1436 210Q1501 210 1549.5 235.5Q1598 261 1627 299V219H1742V770H1627V688Q1598 727 1548 753Q1498 779 1434 779Q1363 779 1304 742.5Q1245 706 1210.5 640.5Q1176 575 1176 492Q1176 409 1210.5 345Q1245 281 1304.5 245.5Q1364 210 1436 210ZM1460 309Q1416 309 1378 330.5Q1340 352 1316.5 393.5Q1293 435 1293 492Q1293 549 1316.5 592Q1340 635 1378.5 657.5Q1417 680 1460 680Q1504 680 1542 658Q1580 636 1603.5 593.5Q1627 551 1627 494Q1627 437 1603.5 395Q1580 353 1542 331Q1504 309 1460 309Z\"/><path fill=\"#FFFFFF\" class=\"vt-wm\" d=\"M1981 30V770H1867V30Z\"/><path fill=\"#FFFFFF\" class=\"vt-wm\" d=\"M2239 312V617Q2239 648 2253.5 661.5Q2268 675 2303 675H2373V770H2283Q2206 770 2165 734Q2124 698 2124 617V312H2059V219H2124V82H2239V219H2373V312Z\"/><path fill=\"#FFFFFF\" class=\"vt-wm\" d=\"M2732 210V328H2703Q2636 328 2601.5 362Q2567 396 2567 480V770H2453V219H2567V299Q2592 257 2633.5 233.5Q2675 210 2732 210Z\"/><path fill=\"#FFFFFF\" class=\"vt-wm\" d=\"M3034 210Q3099 210 3147.5 235.5Q3196 261 3225 299V219H3340V770H3225V688Q3196 727 3146 753Q3096 779 3032 779Q2961 779 2902 742.5Q2843 706 2808.5 640.5Q2774 575 2774 492Q2774 409 2808.5 345Q2843 281 2902.5 245.5Q2962 210 3034 210ZM3058 309Q3014 309 2976 330.5Q2938 352 2914.5 393.5Q2891 435 2891 492Q2891 549 2914.5 592Q2938 635 2976.5 657.5Q3015 680 3058 680Q3102 680 3140 658Q3178 636 3201.5 593.5Q3225 551 3225 494Q3225 437 3201.5 395Q3178 353 3140 331Q3102 309 3058 309Z\"/><path fill=\"#FFFFFF\" class=\"vt-wm\" d=\"M3961 219 3623 1029H3505L3617 761L3400 219H3527L3682 639L3843 219Z\"/></g></svg></span>" +
            '</a>' +
            '<button type="button" class="vt-va-sidebar-close" id="vaSidebarClose" aria-label="Close navigation">' + hi("close", 16) + '</button>' +
          '</div>' +
          '<nav class="vt-va-nav" aria-label="Main navigation">' +
            '<button type="button" class="vt-va-nav-item active" data-va-nav="tray">' + hi("home", 18) + '<span>Today\'s tray</span></button>' +
            '<button type="button" class="vt-va-nav-item" data-va-nav="scheduler">' + hi("calendar", 18) + '<span>Scheduler</span><span class="vt-va-nav-badge" id="vaNavSchedCount">0</span></button>' +
            '<button type="button" class="vt-va-nav-item" data-va-nav="forlater">' + hi("bookmark", 18) + '<span>For later</span><span class="vt-va-nav-badge" id="vaNavFlCount">0</span></button>' +
            '<button type="button" class="vt-va-nav-item" data-va-nav="canvas">' + hi("canvas", 18) + '<span>Canvas</span></button>' +
            '<button type="button" class="vt-va-nav-item" data-va-nav="settings">' + hi("settings", 18) + '<span>Settings</span></button>' +
            '<a class="vt-va-nav-item vt-va-admin-link" id="vaAdminPanelLink" href="admin.html" hidden>' + hi("shield", 18) + '<span>Admin panel</span></a>' +
          '</nav>' +
          '<section class="vt-sched-mini-card" id="vaSidebarSchedCard" data-va-nav="scheduler" role="button" tabindex="0" aria-label="Next in rotation"></section>' +
          '<section class="vt-forlater-box" aria-label="For later saved drafts">' +
            '<div class="vt-fl-head">' + hi("bookmark", 16) + '<span>For later</span><span class="vt-fl-count" id="vaBoxFlCount">0</span></div>' +
            '<div class="vt-fl-list" id="vaSidebarFlList"></div>' +
            '<button type="button" class="vt-fl-view-all" id="vaViewAllLaterBtn"><span>View all drafts</span>' + hi("arrow-right", 14) + '</button>' +
          '</section>' +
        '</aside>' +
        '<div class="vt-va-main" id="vaMain">' +
          '<div class="vt-va-topbar" id="vaTopbar">' +
            '<button type="button" class="vt-va-mobile-menu" id="vaMobileMenuBtn" aria-label="Open navigation">' + hi("menu", 18) + '</button>' +
            '<h1 class="vt-va-page-title" id="vaPageTitle">Today\'s tray</h1>' +
            '<div class="vt-va-day-pills" id="vaDayPills" role="group" aria-label="Filter by day">' +
              '<button type="button" class="vt-va-day-pill" data-va-day="today" aria-pressed="true">Today</button>' +
              '<button type="button" class="vt-va-day-pill" data-va-day="yesterday" aria-pressed="false">Yesterday</button>' +
              '<button type="button" class="vt-va-day-pill" data-va-day="all" aria-pressed="false">All</button>' +
            '</div>' +
            '<div class="vt-va-topbar-right">' +
              '<div class="vt-va-subtabs" id="vaSubtabs" role="tablist" aria-label="Tray categories">' +
                '<button type="button" class="vt-va-subtab active" data-va-sub="drafts">' + hi("home", 14) + '<span>Posts</span></button>' +
                '<button type="button" class="vt-va-subtab" data-va-sub="showcases">' + hi("bulb", 14) + '<span data-i18n="Inspirations">Inspirations</span></button>' +
                '<button type="button" class="vt-va-subtab" data-va-sub="replies">' + hi("replies", 14) + '<span>Replies</span></button>' +
              '</div>' +
              '<button type="button" class="vt-va-icon-btn" id="vaTipHeaderBtn" aria-label="Show tips" title="Show tips" aria-controls="vaTipsOverlay" aria-haspopup="dialog" aria-expanded="false">' + hi("bulb", 18) + '</button>' +
              '<button type="button" class="vt-va-icon-btn" id="vaQuickThemeBtn" aria-label="Toggle dark or light mode" title="Toggle Dark / Light"></button>' +
              '<button type="button" class="vt-va-profile-chip" id="vaProfileChip" title="Account & profiles">' + hi("user", 15) + '<span id="vaProfileHandle">@zimgrids</span></button>' +
            '</div>' +
          '</div>' +
          '<div id="vaContent"></div>' +
        '</div>';
      if (legacyMain && legacyMain.parentNode) {
        legacyMain.parentNode.insertBefore(shell, legacyMain);
        const host = document.createElement("div");
        host.id = "vaLegacyHost";
        host.hidden = true;
        host.appendChild(legacyMain);
        document.getElementById("vaMain").appendChild(host);
      } else {
        document.body.appendChild(shell);
      }
      this.syncThemeToggleIcon();
      this.syncProfileChip();
    },

    syncThemeToggleIcon() {
      const btn = document.getElementById("vaQuickThemeBtn");
      if (!btn) return;
      const isLight = document.documentElement.getAttribute("data-theme") === "light";
      btn.innerHTML = isLight ? hi("moon", 16) : hi("sun", 16);
    },

    syncMobileHeader() {
      const top = document.getElementById("vaTopbar");
      if (!top) return;
      if (!this._mobileHeaderMQ) {
        this._mobileHeaderMQ = window.matchMedia("(max-width: 780px)");
        this._mobileHeaderMQ.addEventListener("change", () => this.syncMobileHeader());
        window.addEventListener("viraltray:language", () => this.syncMobileHeader());
      }
      const mobile = this._mobileHeaderMQ.matches;
      const right = top.querySelector(".vt-va-topbar-right");
      const bulb = document.getElementById("vaTipHeaderBtn");
      const theme = document.getElementById("vaQuickThemeBtn");
      const chip = document.getElementById("vaProfileChip");
      const label = document.getElementById("vaProfileHandle");
      const handle = label ? (label.textContent || "@zimgrids") : "@zimgrids";
      const bn = document.documentElement.lang === "bn";
      const account = (bn ? "অ্যাকাউন্ট ও প্রোফাইল" : "Account & profiles") + ": " + handle;
      if (chip) chip.title = mobile ? account : "Account & profiles";
      let row = document.getElementById("vaHeaderRow");
      const wasFocused = top.contains(document.activeElement) ? document.activeElement : null;
      if (mobile && !row) {
        this._headerOriginal = {
          top: Array.from(top.childNodes),
          right: Array.from(right.childNodes)
        };
        row = document.createElement("div");
        row.id = "vaHeaderRow";
        top.prepend(row);
        const ids = ["vaMobileMenuBtn", "vaPageTitle", "vaQuickThemeBtn", "vaTipHeaderBtn", "vaProfileChip"];
        row.append(...ids.map(id => document.getElementById(id)));
      } else if (!mobile && row) {
        this._headerOriginal.right.forEach(node => right.appendChild(node));
        this._headerOriginal.top.forEach(node => top.appendChild(node));
        row.remove();
        this._headerOriginal = null;
      }
      if (wasFocused && document.activeElement !== wasFocused) wasFocused.focus({ preventScroll: true });
      const side = document.getElementById("vaSidebar");
      let profile = document.getElementById("vaSidebarProfile");
      if (mobile && side) {
        if (!profile) {
          profile = document.createElement("button");
          profile.type = "button";
          profile.id = "vaSidebarProfile";
          profile.innerHTML = hi("user", 18) + "<span></span>";
          profile.addEventListener("click", () => {
            side.classList.remove("open");
            const backdrop = document.getElementById("vaBackdrop");
            if (backdrop) backdrop.classList.remove("open");
            const open = document.getElementById("drawerOpenBtn");
            if (open) open.click();
          });
          side.appendChild(profile);
        }
        profile.querySelector("span").textContent = handle;
        profile.title = account;
        profile.setAttribute("aria-label", account);
      } else if (profile) profile.remove();
    },

    syncProfileChip() {
      const lbl = document.getElementById("vaProfileHandle");
      const topLbl = document.getElementById("topHandleLabel");
      if (lbl && topLbl) lbl.textContent = topLbl.textContent || "@zimgrids";
      this.syncMobileHeader();
    },


    renderTipBar() {
      if (document.getElementById("vaTipSnackbar")) return;
      const el = document.createElement("div");
      el.id = "vaTipSnackbar";
      el.className = "vt-tip-snackbar";
      el.setAttribute("role", "status");
      el.setAttribute("aria-live", "polite");
      el.setAttribute("aria-atomic", "false");
      el.innerHTML =
        '<span class="vt-tip-snackbar-icon" aria-hidden="true">' + hi("bulb", 18) + '</span>' +
        '<span class="vt-tip-snackbar-text" id="vaTipText" aria-atomic="true"></span>' +
        '<button type="button" class="vt-tip-snackbar-next" id="vaTipNext" aria-label="Next tip">Next</button>' +
        '<button type="button" class="vt-tip-snackbar-close" id="vaTipsClose" aria-label="Close tip"><span aria-hidden="true">×</span></button>';
      el.inert = true;
      el.setAttribute("aria-hidden", "true");
      document.body.appendChild(el);

      const controller = this;
      const s = this.tipSnack = {
        el: el, visible: false, timer: null, exitTimer: null,
        started: 0, remaining: 9000, hover: false, touch: false, focus: false,
        layoutTimer: null
      };

      el.addEventListener("click", (e) => {
        if (e.target.closest("#vaTipNext")) {
          controller.advanceTip();
        } else if (e.target.closest("#vaTipsClose")) {
          controller.hideTipSnackbar();
        } else {
          controller.hideTipSnackbar();
          controller.openTipFromHeader();
        }
      });
      el.addEventListener("keydown", (e) => {
        if (e.key === "Escape") { e.stopPropagation(); controller.hideTipSnackbar(); }
      });
      el.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") { s.hover = true; controller.syncTipTimer(); } });
      el.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") { s.hover = false; controller.syncTipTimer(); } });
      el.addEventListener("touchstart", () => { s.touch = true; controller.syncTipTimer(); }, { passive: true });
      const endTouch = (e) => { if (!e.touches || e.touches.length === 0) { s.touch = false; controller.syncTipTimer(); } };
      el.addEventListener("touchend", endTouch, { passive: true });
      el.addEventListener("touchcancel", endTouch, { passive: true });
      if (window.ViralTrayI18n) window.ViralTrayI18n.apply(el);
    },

    tipProfileDate() {
      let tz = "Asia/Dhaka";
      try { tz = (this.api && this.api.getTimezone && this.api.getTimezone()) || Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Dhaka"; } catch (e) {}
      try {
        const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
        const get = (t) => parts.find(p => p.type === t).value;
        return get("year") + "-" + get("month") + "-" + get("day");
      } catch (e) { return new Date().toISOString().slice(0, 10); }
    },

    markTipSession() {
      this.tipSeenInMemory = true;
      try { sessionStorage.setItem("viraltray-tip-snackbar-session", "1"); } catch (e) {}
    },

    scheduleTipSnackbar() {
      if (this.tipScheduled) return;
      this.tipScheduled = true;
      this.tipStartTimer = setTimeout(() => {
        this.tipStartTimer = null;
        let seen = !!this.tipSeenInMemory;
        try { seen = seen || sessionStorage.getItem("viraltray-tip-snackbar-session") === "1"; } catch (e) {}
        if (seen) return;
        const key = "viraltray-tip-snackbar-" + this.tipProfileDate();
        let count = 0;
        try { count = parseInt(localStorage.getItem(key) || "0", 10) || 0; } catch (e) {}
        if (count >= 3) return;
        this.markTipSession();
        try { localStorage.setItem(key, String(count + 1)); } catch (e) {}
        this.showTipSnackbar();
      }, 2500);
    },

    renderTipText() {
      const text = document.getElementById("vaTipText");
      if (!text) return;
      const cur = TIPS[this.tipIdx % TIPS.length];
      const localized = window.ViralTrayI18n ? (window.ViralTrayI18n.t("tip_snackbar_" + cur.n) || cur.text) : cur.text;
      text.textContent = localized;
      text.setAttribute("title", localized);
    },

    showTipSnackbar() {
      this.renderTipBar();
      const s = this.tipSnack;
      if (!s) return;
      clearTimeout(s.exitTimer);
      const reopening = !s.visible;
      this.renderTipText();
      if (reopening) {
        s.visible = true;
        s.el.classList.remove("is-leaving", "is-visible");
        s.el.inert = false;
        s.el.removeAttribute("aria-hidden");
        void s.el.offsetWidth;
        s.el.classList.add("is-visible");
        document.body.classList.add("vt-tip-snackbar-visible");
      }
      this.resetTipTimer();
    },

    advanceTip() {
      this.tipIdx = (this.tipIdx + 1) % TIPS.length;
      if (this.tipSnack && this.tipSnack.visible) {
        this.renderTipText();
        this.resetTipTimer();
      }
    },

    syncTipTimer() {
      const s = this.tipSnack;
      if (!s || !s.visible) return;
      const paused = s.hover || s.touch || s.focus;
      if (paused && s.timer) {
        clearTimeout(s.timer);
        s.timer = null;
        s.remaining = Math.max(0, s.remaining - (Date.now() - s.started));
      } else if (!paused && !s.timer) {
        s.started = Date.now();
        s.timer = setTimeout(() => { s.timer = null; this.hideTipSnackbar(); }, s.remaining);
      }
    },

    resetTipTimer() {
      const s = this.tipSnack;
      if (!s) return;
      clearTimeout(s.timer);
      s.timer = null;
      s.remaining = 9000;
      this.syncTipTimer();
    },

    hideTipSnackbar() {
      const s = this.tipSnack;
      if (!s || !s.visible) return;
      s.visible = false;
      clearTimeout(s.timer);
      clearTimeout(s.exitTimer);
      s.timer = null;
      s.el.inert = true;
      s.el.setAttribute("aria-hidden", "true");
      s.el.classList.remove("is-visible");
      s.el.classList.add("is-leaving");
      document.body.classList.remove("vt-tip-snackbar-visible");
      s.exitTimer = setTimeout(() => { s.el.classList.remove("is-leaving"); }, 260);
    },

    tipsGroup() {
      return [0, 1, 2].map(i => TIPS[(this.tipIdx + i) % TIPS.length]);
    },

    openTipFromHeader() {
      if (this.tipsOpen) return;
      this.hideTipSnackbar();
      if (window.VTBulbHelper) {
        const unseenIds = window.VTBulbHelper.getUnseenMessages().map(m => m.id);
        window.VTBulbHelper.markSeen(unseenIds);
        window.VTBulbHelper.clearLightSpill(true);
      }
      const controller = this;
      if (!this.tipsContent) {
        this.tipsContent = this.tipsGroup();
        this.tipsCursor = this.tipIdx;
      }
      this.tipsSlide = 0;
      const overlay = document.createElement("div");
      overlay.id = "vaTipsOverlay";
      overlay.className = "vt-tips-overlay";
      const media = window.matchMedia("(max-width: 780px)");
      let slideTimer = null;
      let pointerTarget = null;

      const tr = key => {
        const full = "tips_overlay_" + key;
        if (window.ViralTrayI18n && window.ViralTrayTranslations && window.ViralTrayTranslations.en[full]) {
          return window.ViralTrayI18n.t(full);
        }
        return TIPS_UI[key] || "";
      };
      const tipText = tip => window.ViralTrayI18n ? (window.ViralTrayI18n.t("tip_snackbar_" + tip.n) || tip.text) : tip.text;
      const number = n => {
        const s = String(n).padStart(2, "0");
        return isBangla() ? s.replace(/\d/g, d => "০১২৩৪৫৬৭৮৯"[Number(d)]) : s;
      };
      const isBangla = () => !!window.ViralTrayI18n && window.ViralTrayI18n.getLanguage() === "bn";
      const category = tip => {
        const key = tip.cat === "Morning playbook" ? "morning" : tip.cat === "Night playbook" ? "night" : "research";
        const name = key === "morning" ? "sun" : key === "night" ? "moon" : "book";
        return '<span class="vt-tips-category">' + hi(name, 14) + '<span>' + esc(window.ViralTrayI18n ? (window.ViralTrayI18n.t("tips_overlay_" + key) || tip.cat) : tip.cat) + '</span></span>';
      };
      const closeButton = () => '<button type="button" class="vt-tips-close" data-tips-action="close" aria-label="' + esc(tr("close")) + '" title="' + esc(tr("close")) + '">' + hi("close", 20) + '</button>';

      function updateSlide(i) {
        controller.tipsSlide = i;
        const other = overlay.querySelector(".vt-tips-other");
        if (!other) return;
        overlay.querySelectorAll(".vt-tips-slide").forEach((el, idx) => {
          el.classList.toggle("is-active", idx === i);
          el.setAttribute("aria-hidden", idx === i ? "false" : "true");
        });
        overlay.querySelectorAll(".vt-tips-dot").forEach((el, idx) => {
          el.classList.toggle("is-active", idx === i);
          el.setAttribute("aria-current", idx === i ? "true" : "false");
        });
        overlay.querySelector(".vt-tips-position").textContent = tr("position" + (i + 1));
        other.innerHTML = controller.tipsContent.map((tip, idx) => idx === i ? "" :
          '<button type="button" class="vt-tips-mini" data-tips-slide="' + idx + '" data-tip="' + tip.n + '" aria-label="' + esc(tr("show" + (idx + 1)) + ": " + tipText(tip)) + '"><span class="vt-tips-mini-num">' + number(idx + 1) + '</span><span class="vt-tips-text">' + esc(tipText(tip)) + '</span></button>'
        ).join("");
      }

      function goToSlide(i, animate) {
        const track = overlay.querySelector(".vt-tips-track");
        if (!track) return;
        i = (i + 3) % 3;
        const slides = track.querySelectorAll(".vt-tips-slide");
        const target = slides[i];
        const left = target.offsetLeft - slides[0].offsetLeft;
        clearTimeout(slideTimer);
        updateSlide(i);
        const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        // Jump directly when wrapping so the carousel does not animate across every card.
        track.scrollTo({ left: left, behavior: animate && !reduced ? "smooth" : "instant" });
      }

      function render(focusKey) {
        clearTimeout(slideTimer);
        const mobile = media.matches;
        const title = mobile ? tr("mobile_title") : tr("title");
        let body;
        if (mobile) {
          body =
            '<div class="vt-tips-head"><div><div class="vt-tips-kicker">' + hi("bulb", 16) + '<span>' + esc(tr("kicker")) + '</span></div><h2 id="vaTipsTitle">' + esc(title) + '</h2><p>' + esc(tr("swipe")) + '</p></div>' + closeButton() + '</div>' +
            '<div class="vt-tips-track" role="region" aria-label="' + esc(tr("kicker")) + '" tabindex="0" data-tips-focus="track">' +
              controller.tipsContent.map((tip, i) =>
                '<article class="vt-tips-slide" role="group" aria-label="' + esc(tr("position" + (i + 1))) + '" data-tip="' + tip.n + '"><div class="vt-tips-slide-top"><span class="vt-tips-big" aria-hidden="true">' + number(i + 1) + '</span><span class="vt-tips-slide-icon">' + hi("bulb", 23) + '</span></div>' + category(tip) + '<p class="vt-tips-text">' + esc(tipText(tip)) + '</p></article>'
              ).join("") +
            '</div>' +
            '<div class="vt-tips-controls"><span class="vt-tips-position" aria-live="polite"></span><div class="vt-tips-dots">' +
              controller.tipsContent.map((tip, i) => '<button type="button" class="vt-tips-dot" data-tips-slide="' + i + '" aria-label="' + esc(tr("show" + (i + 1))) + '"></button>').join("") +
            '</div><div class="vt-tips-arrows"><button type="button" class="vt-tips-arrow" data-tips-action="prev" aria-label="' + esc(tr("previous")) + '">' + hi("arrow-left", 17) + '</button><button type="button" class="vt-tips-arrow" data-tips-action="next" aria-label="' + esc(tr("next")) + '">' + hi("arrow-right", 17) + '</button></div></div>' +
            '<div class="vt-tips-other"></div>' +
            '<div class="vt-tips-footer"><button type="button" class="vt-tips-primary" data-tips-action="shuffle">' + hi("refresh", 18) + '<span>' + esc(tr("shuffle")) + '</span></button><p class="vt-tips-dismiss">' + esc(tr("tap_close")) + '</p></div>';
        } else {
          body =
            '<div class="vt-tips-head"><div class="vt-tips-title-row"><div class="vt-tips-icon">' + hi("bulb", 24) + '</div><div><h2 id="vaTipsTitle">' + esc(title) + '</h2><p>' + esc(tr("subtitle")) + '</p></div></div>' + closeButton() + '</div>' +
            '<div class="vt-tips-cards" aria-live="polite">' +
              controller.tipsContent.map((tip, i) => '<article class="vt-tips-card' + (i === 0 ? ' is-active' : '') + '" data-tip="' + tip.n + '"><div class="vt-tips-card-meta">' + category(tip) + '<span class="vt-tips-num">' + number(i + 1) + '</span></div><p class="vt-tips-text">' + esc(tipText(tip)) + '</p></article>').join("") +
            '</div>' +
            '<div class="vt-tips-footer"><button type="button" class="vt-tips-primary" data-tips-action="more">' + hi("refresh", 18) + '<span>' + esc(tr("more")) + '</span></button><p class="vt-tips-dismiss"><span>' + esc(tr("desktop_close_before")) + '</span> <kbd>Esc</kbd> <span>' + esc(tr("desktop_close_after")) + '</span></p></div>';
        }
        const scroll = overlay.scrollTop;
        const helperHtml = window.VTBulbHelper ? window.VTBulbHelper.renderHelperGroupsHtml() : "";
        overlay.innerHTML = '<section class="vt-tips-dialog ' + (mobile ? 'vt-tips-mobile' : 'vt-tips-desktop') + '" role="dialog" aria-modal="true" aria-labelledby="vaTipsTitle" tabindex="-1">' + body + helperHtml + '</section>';
        overlay.scrollTop = scroll;
        if (mobile) {
          updateSlide(controller.tipsSlide || 0);
          goToSlide(controller.tipsSlide || 0, false);
          const track = overlay.querySelector(".vt-tips-track");
          track.addEventListener("scroll", () => {
            clearTimeout(slideTimer);
            slideTimer = setTimeout(() => {
              if (!track.isConnected) return;
              const slides = Array.from(track.querySelectorAll(".vt-tips-slide"));
              let best = 0;
              let distance = Infinity;
              slides.forEach((slide, i) => {
                const d = Math.abs(slide.offsetLeft - slides[0].offsetLeft - track.scrollLeft);
                if (d < distance) { distance = d; best = i; }
              });
              if (best !== controller.tipsSlide) {
                const focused = document.activeElement;
                updateSlide(best);
                if (focused && !focused.isConnected) track.focus({ preventScroll: true });
              }
            }, 100);
          }, { passive: true });
        }
        if (focusKey) {
          let target = overlay.querySelector('[data-tips-action="' + focusKey + '"]') || overlay.querySelector(".vt-tips-close");
          target.focus({ preventScroll: true });
        }
      }

      function focusable() {
        return Array.from(overlay.querySelectorAll('button:not([disabled]), [href], input, select, textarea, [tabindex="0"]'))
          .filter(el => el.getClientRects().length > 0);
      }

      overlay.addEventListener("pointerdown", e => { pointerTarget = e.target; });
      overlay.addEventListener("click", e => {
        const target = e.target instanceof Element ? e.target : null;
        if (!target) return;
        const close = target.closest('[data-tips-action="close"]');
        if (close) { controller.closeTips(); return; }
        const outside = target === overlay || target.matches(".vt-tips-dialog, .vt-tips-footer");
        if (outside) {
          if (!pointerTarget || pointerTarget === target) controller.closeTips();
          return;
        }
        const actionEl = target.closest("[data-tips-action]");
        const slideEl = target.closest("[data-tips-slide]");
        if (slideEl) {
          const fromMini = slideEl.matches(".vt-tips-mini");
          const i = Number(slideEl.getAttribute("data-tips-slide"));
          const wrap = Math.abs(i - controller.tipsSlide) > 1;
          goToSlide(i, !wrap);
          if (fromMini) overlay.querySelector(".vt-tips-track").focus({ preventScroll: true });
          return;
        }
        if (!actionEl) return;
        const action = actionEl.getAttribute("data-tips-action");
        if (action === "prev" || action === "next") {
          const step = action === "next" ? 1 : -1;
          const next = (controller.tipsSlide + step + 3) % 3;
          goToSlide(next, Math.abs(next - controller.tipsSlide) === 1);
        } else if (action === "more" || action === "shuffle") {
          const ctaBtn = e.target.closest("[data-bulb-cta]");
        if (ctaBtn && window.VTBulbHelper) {
          const mid = ctaBtn.getAttribute("data-bulb-cta");
          const msg = window.VTBulbHelper.getAllMessages().find(m => m.id === mid);
          if (msg && msg.cta && typeof msg.cta.onClick === "function") { close(); msg.cta.onClick(); }
          return;
        }
        if (action === "more") {
            const cursor = controller.tipsCursor || 0;
            const next = (cursor + 3) % TIPS.length;
            controller.tipsCursor = next;
            controller.tipIdx = next;
            controller.tipsContent = [0, 1, 2].map(i => TIPS[(next + i) % TIPS.length]);
          } else {
            const previous = new Set(controller.tipsContent.map(t => t.n));
            const pool = TIPS.filter(t => !previous.has(t.n));
            for (let i = pool.length - 1; i > 0; i--) {
              const j = Math.floor(Math.random() * (i + 1));
              [pool[i], pool[j]] = [pool[j], pool[i]];
            }
            controller.tipsContent = pool.slice(0, 3);
          }
          controller.tipsSlide = 0;
          render(action);
          overlay.scrollTop = 0;
        }
      });

      function onKey(e) {
        if (!controller.tipsOpen) return;
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopImmediatePropagation();
          controller.closeTips();
          return;
        }
        if (e.key === "Tab") {
          const items = focusable();
          const first = items[0], last = items[items.length - 1];
          if (!overlay.contains(document.activeElement)) {
            e.preventDefault();
            (e.shiftKey ? last : first).focus();
          } else if (e.shiftKey && (document.activeElement === first || !items.includes(document.activeElement))) {
            e.preventDefault();
            last.focus();
          } else if (!e.shiftKey && (document.activeElement === last || !items.includes(document.activeElement))) {
            e.preventDefault();
            first.focus();
          }
          e.stopPropagation();
          return;
        }
        if (media.matches && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
          e.preventDefault();
          const next = (controller.tipsSlide + (e.key === "ArrowRight" ? 1 : 2)) % 3;
          goToSlide(next, Math.abs(next - controller.tipsSlide) === 1);
        }
      }

      function onFocus(e) {
        if (controller.tipsOpen && !overlay.contains(e.target)) {
          const first = overlay.querySelector(".vt-tips-close");
          if (first) first.focus({ preventScroll: true });
        }
      }

      function rerender() {
        const active = document.activeElement;
        const key = active && overlay.contains(active) ? active.getAttribute("data-tips-action") : null;
        render(key || "close");
      }

      const inerted = [];
      function makeInert(el) {
        if (el === overlay || el.id === "tz-auth-gate" || el.matches("script, style, link")) return;
        if (inerted.some(item => item.el === el)) return;
        inerted.push({ el: el, inert: el.inert });
        el.inert = true;
      }

      this.tipsOpen = true;
      document.body.appendChild(overlay);
      Array.from(document.body.children).forEach(makeInert);
      const observer = new MutationObserver(records => {
        records.forEach(record => record.addedNodes.forEach(node => {
          if (node.nodeType === 1 && node.parentNode === document.body) makeInert(node);
        }));
      });
      observer.observe(document.body, { childList: true });
      document.documentElement.classList.add("vt-tips-open");
      document.body.classList.add("vt-tips-open");
      window.addEventListener("keydown", onKey, true);
      document.addEventListener("focusin", onFocus);
      window.addEventListener("viraltray:language", rerender);
      media.addEventListener("change", rerender);
      const header = document.getElementById("vaTipHeaderBtn");
      if (header) header.setAttribute("aria-expanded", "true");
      render("close");

      this._closeTips = () => {
        clearTimeout(slideTimer);
        observer.disconnect();
        window.removeEventListener("keydown", onKey, true);
        document.removeEventListener("focusin", onFocus);
        window.removeEventListener("viraltray:language", rerender);
        media.removeEventListener("change", rerender);
        overlay.remove();
        inerted.forEach(item => { item.el.inert = item.inert; });
        document.documentElement.classList.remove("vt-tips-open");
        document.body.classList.remove("vt-tips-open");
        controller.tipsOpen = false;
        controller._closeTips = null;
        const trigger = document.getElementById("vaTipHeaderBtn");
        if (trigger) {
          trigger.setAttribute("aria-expanded", "false");
          trigger.focus({ preventScroll: true });
        }
      };
    },

    closeTips() {
      if (this.tipsOpen && this._closeTips) this._closeTips();
    },

    renderSidebarForLater() {
      const list = document.getElementById("vaSidebarFlList");
      const boxCnt = document.getElementById("vaBoxFlCount");
      const navCnt = document.getElementById("vaNavFlCount");
      if (boxCnt) boxCnt.textContent = String(this.forLater.length);
      if (navCnt) navCnt.textContent = String(this.forLater.length);
      if (!list) return;
      if (!this.forLater.length) {
        list.innerHTML = '<div class="vt-fl-empty">No saved drafts yet. Tap "Save for later" on any card.</div>';
        return;
      }
      list.innerHTML = this.forLater.slice(0, 6).map((item, idx) =>
        '<div class="vt-fl-item" draggable="true" data-fl-idx="' + idx + '">' +
          '<span class="vt-fl-drag" title="Drag to reorder">' + hi("drag", 14) + '</span>' +
          '<span class="vt-fl-title" title="' + esc(item.draft_text) + '">' + esc(item.title || shortTitle(item.draft_text)) + '</span>' +
          '<button type="button" class="vt-fl-date-btn" data-fl-date-idx="' + idx + '" title="Set posting date">' + (item.post_date ? esc(formatShortDate(item.post_date)) : "+ Date") + '</button>' +
          '<button type="button" class="vt-fl-rm-btn" data-fl-rm-idx="' + idx + '" aria-label="Remove saved draft" title="Remove">' + hi("close", 13) + '</button>' +
        '</div>'
      ).join("");
    },

    renderMain() {
      const titleEl = document.getElementById("vaPageTitle");
      const dayPills = document.getElementById("vaDayPills");
      if (dayPills) {
        dayPills.querySelectorAll("[data-va-day]").forEach(b => {
          if (this.api && this.api.getDayFilter) b.setAttribute("aria-pressed", String(this.api.getDayFilter() === b.getAttribute("data-va-day")));
        });
      }
      const subtabs = document.getElementById("vaSubtabs");
      const content = document.getElementById("vaContent");
      const legacyHost = document.getElementById("vaLegacyHost");
      document.querySelectorAll("[data-va-nav]").forEach(b => b.classList.toggle("active", b.getAttribute("data-va-nav") === this.nav));
      document.querySelectorAll("[data-va-sub]").forEach(b => b.classList.toggle("active", b.getAttribute("data-va-sub") === this.subtab));
      this.syncProfileChip();
      if (this.nav === "tray") {
        if (titleEl) titleEl.textContent = "Today's tray";
        if (dayPills) dayPills.hidden = false;
        if (subtabs) subtabs.hidden = false;
        if (this.subtab === "drafts") {
          if (legacyHost) legacyHost.hidden = true;
          content.hidden = false;
          this.renderTrayPosts(content);
        } else {
          content.hidden = true;
          if (legacyHost) legacyHost.hidden = false;
          if (this.api && this.api.selectLegacyTab) this.api.selectLegacyTab(this.subtab);
        }
        if (window.VTBulbHelper) requestAnimationFrame(() => window.VTBulbHelper.applyBulbGlow());
        return;
      }
      if (legacyHost) legacyHost.hidden = true;
      content.hidden = false;
      if (dayPills) dayPills.hidden = true;
      if (subtabs) subtabs.hidden = true;
      if (this.nav === "scheduler") { if (titleEl) titleEl.textContent = "Scheduler"; if (window.VTScheduler) window.VTScheduler.renderView(content); }
      else if (this.nav === "forlater") { if (titleEl) titleEl.textContent = "For later"; this.renderForLaterFull(content); }
      else if (this.nav === "canvas") { if (titleEl) titleEl.textContent = "Canvas"; this.renderCanvasView(content); }
      else if (this.nav === "settings") { if (titleEl) titleEl.textContent = "Settings"; this.renderSettingsView(content); }
      if (window.VTBulbHelper) requestAnimationFrame(() => window.VTBulbHelper.applyBulbGlow());
    },

    renderTrayPosts(container) {
      const posts = (this.api && this.api.getFilteredPosts) ? this.api.getFilteredPosts() : [];
      if (!posts.length) {
        container.innerHTML = '<div class="vt-va-card" style="text-align:center;padding:38px 20px;"><p style="margin:0 0 12px;color:var(--va-text-2);">No drafts for this day filter yet.</p><button type="button" class="vt-act-btn" style="max-width:160px;margin:0 auto;" data-va-day="all">Show all drafts</button></div>';
        return;
      }
      const rotBanner = window.VTScheduler ? window.VTScheduler.renderTrayBannerHtml() : "";
      container.innerHTML = rotBanner + '<div class="vt-va-grid" id="vaDraftsGrid">' + posts.map((item, idx) => {
        const state = this.api.getState();
        const activeV = state.selectedVariants[item.id] || "V1";
        const vObj = (item.variants && (item.variants[activeV] || item.variants.V1)) || { text: "", score: "" };
        const editKey = item.id + ":" + activeV;
        const text = state.editedDrafts[editKey] != null ? state.editedDrafts[editKey] : (vObj.text || "");
        const isSaved = this.isSavedForLater(item.id);
        const isEditing = this.editingId === item.id;
        const isMenuOpen = this.openMenuId === item.id;
        const isStarter = !String(item.id || "").startsWith("eng-");
        const whyText = (vObj.why || item.why || (isStarter ? DEFAULT_WHY_MAP[idx % DEFAULT_WHY_MAP.length] : "")).trim();
        const liked = this.api.fbActive("post_drafts", item.id, "like");
        const disliked = this.api.fbActive("post_drafts", item.id, "dislike");
        const vBtns = ["V1", "V2", "V3", "V4"].map(v => '<button type="button" class="vt-more-vbtn ' + (activeV === v ? "active" : "") + '" data-va-variant="' + v + '" data-id="' + esc(item.id) + '">' + v + '</button>').join("");
        let reviewHtml = window.VTExpertReview ? window.VTExpertReview.buttonHtml(item.id, "post_drafts") : "";
        if (reviewHtml) reviewHtml = reviewHtml.replace(/(<button[^>]*>)/, (m) => m + hi("users", 15));
        const saveLabel = isSaved ? "Saved" : "Save for later";
        return '<article class="vt-va-card vt-va-compact" data-va-card-id="' + esc(item.id) + '">' +
          '<div class="vt-va-card-top">' +
            (viralLabel(vObj.score) ? '<span class="vt-viral-pill' + (viralLabel(vObj.score) === "Viral score: Low" ? ' is-low' : viralLabel(vObj.score) === "Viral score: Medium" ? ' is-medium' : '') + '"><span>' + esc(viralLabel(vObj.score)) + '</span></span>' : "") +
            '<div class="vt-va-card-tools">' +
              ('<div class="vt-info-wrap">' +
                '<button type="button" class="vt-info-btn" data-va-info="' + esc(item.id) + '" aria-label="Source, rating and credit info" title="Source & credit info" aria-expanded="false" aria-controls="vt-info-' + esc(item.id) + '">' + hi("info", 17) + '</button>' +
                window.VTInfoPanel.renderPopover({
                  id: item.id,
                  tab: "post_drafts",
                  sourceUrl: item.source_url || (item.quoteSource && item.quoteSource.url) || "",
                  sourceHandle: item.source_handle || (item.quoteSource && item.quoteSource.handle) || "",
                  sourcePlatform: item.source_platform || (item.quoteSource ? "X" : ""),
                  sourceType: item.source_type || (item.source_url ? "social_post" : "none"),
                  sourceThumbnail: item.source_thumbnail || "",
                  rating: item.source_rating || vObj.score || "",
                  captions: item.credit_captions || item.captions || (item.source_handle ? ["Inspired by " + item.source_handle + " — adapted for your niche."] : []),
                  beforeAfterCaption: item.before_after_caption || "",
                  whyText: whyText,
                  liked: liked,
                  disliked: disliked
                }) +
              '</div>') +
              '<div class="vt-more-wrap">' +
                '<button type="button" class="vt-more-btn" data-va-menu-btn="' + esc(item.id) + '" aria-label="More options" title="More options" aria-expanded="' + isMenuOpen + '">' + hi("more", 18) + '</button>' +
                '<div class="vt-more-menu"' + (isMenuOpen ? "" : " hidden") + '>' +
                  '<button type="button" class="vt-more-item ' + (liked ? "active" : "") + '" data-va-vote="like" data-id="' + esc(item.id) + '">' + hi("thumbs-up", 15) + '<span>Like</span></button>' +
                  '<button type="button" class="vt-more-item ' + (disliked ? "active" : "") + '" data-va-vote="dislike" data-id="' + esc(item.id) + '">' + hi("thumbs-down", 15) + '<span>Dislike</span></button>' +
                  '<button type="button" class="vt-more-item" data-va-edit="' + esc(item.id) + '">' + hi("edit", 15) + '<span>' + (isEditing ? "Done editing" : "Edit draft") + '</span></button>' +
                  reviewHtml +
                  '<div class="vt-more-variants" aria-label="Variants">' + vBtns + '</div>' +
                '</div>' +
              '</div>' +
            '</div>' +
          '</div>' +
          (isEditing ? '<textarea class="vt-va-edit-area" data-va-textarea="' + esc(item.id) + '">' + esc(text) + '</textarea>' : '<div class="vt-va-body-text">' + esc(text) + '</div>') +
          '<div class="vt-va-actions">' +
            '<button type="button" class="vt-act-btn is-save ' + (isSaved ? "saved" : "") + '" data-va-save="' + esc(item.id) + '" aria-label="' + saveLabel + '" title="' + saveLabel + '" aria-pressed="' + isSaved + '">' + hi("bookmark", 17) + '</button>' +
            '<button type="button" class="vt-act-btn" data-va-copy="' + esc(item.id) + '" aria-label="Copy draft" title="Copy draft">' + hi("copy", 17) + '</button>' +
            '<a class="vt-act-btn is-post-x" href="https://x.com/intent/post?text=' + encodeURIComponent(text) + '" target="_blank" rel="noopener noreferrer" data-va-postx="' + esc(item.id) + '"><span class="vt-x-ico">' + hi("x-twitter", 13) + '</span><span>Post on X</span></a>' +
          '</div>' +
          (window.VTExpertReview ? window.VTExpertReview.statusHtml(item.id) + window.VTExpertReview.panelHtml(item.id) : "") +
        '</article>';
      }).join("") + '</div>';
      this.observeCardSignals();
    },

    observeCardSignals() {
      if (this.observer) this.observer.disconnect();
      if (typeof IntersectionObserver === "undefined") return;
      const timers = new Map();
      this.observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
          const id = entry.target.getAttribute("data-va-card-id");
          if (!id) return;
          if (entry.isIntersecting) {
            if (!this.viewedIds.has(id) && !timers.has(id)) {
              timers.set(id, setTimeout(() => {
                this.viewedIds.add(id);
                const item = this.findPostById(id);
                if (item) this.logSignal("viewed", item, { text: this.getPostText(item) });
              }, 1500));
            }
          } else {
            if (timers.has(id)) { clearTimeout(timers.get(id)); timers.delete(id); }
            if (this.viewedIds.has(id) && !this.interactedIds.has(id) && !this.skippedIds.has(id)) {
              this.skippedIds.add(id);
              const item = this.findPostById(id);
              if (item) this.logSignal("skipped", item, { text: this.getPostText(item) });
            }
          }
        });
      }, { threshold: 0.45 });
      document.querySelectorAll("[data-va-card-id]").forEach(el => this.observer.observe(el));
    },

    findPostById(id) {
      const posts = (this.api && this.api.getAllPosts) ? this.api.getAllPosts() : [];
      return posts.find(p => p.id === id) || null;
    },

    getPostText(item) {
      const state = this.api.getState();
      const activeV = state.selectedVariants[item.id] || "V1";
      const vObj = (item.variants && (item.variants[activeV] || item.variants.V1)) || {};
      const editKey = item.id + ":" + activeV;
      return state.editedDrafts[editKey] != null ? state.editedDrafts[editKey] : (vObj.text || "");
    },

    renderForLaterFull(container) {
      if (!this.forLater.length) {
        container.innerHTML = '<div class="vt-va-card" style="text-align:center;padding:42px 20px;"><p style="margin:0 0 12px;color:var(--va-text-2);">Your For later queue is empty. Save drafts from Today\'s tray to schedule and reorder them here.</p><button type="button" class="vt-act-btn is-save" style="max-width:190px;margin:0 auto;" data-va-nav="tray">Go to Today\'s tray</button></div>';
        return;
      }
      container.innerHTML = '<div class="vt-fl-full-list" id="vaFlFullList">' + this.forLater.map((item, idx) =>
        '<article class="vt-fl-full-card" draggable="true" data-fl-full-idx="' + idx + '">' +
          '<span class="vt-fl-drag" style="margin-top:4px;" title="Drag to reorder">' + hi("drag", 18) + '</span>' +
          '<div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:10px;">' +
            '<div class="vt-va-body-text">' + esc(item.draft_text) + '</div>' +
            '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;">' +
              '<label style="display:inline-flex;align-items:center;gap:6px;font-size:12.5px;color:var(--va-text-2);">' + hi("calendar", 14) + '<span>Post date:</span><input type="date" class="vt-fl-date-input" data-fl-date-input="' + idx + '" value="' + esc(item.post_date || "") + '"></label>' +
              '<a class="vt-act-btn is-post-x" style="height:32px;padding:0 12px;" href="https://x.com/intent/post?text=' + encodeURIComponent(item.draft_text) + '" target="_blank" rel="noopener noreferrer"><span class="vt-x-ico">' + hi("x-twitter", 13) + '</span><span>Post on X</span></a>' +
              '<button type="button" class="vt-act-btn" style="height:32px;padding:0 12px;" data-fl-copy-idx="' + idx + '">' + hi("copy", 14) + '<span>Copy</span></button>' +
              '<button type="button" class="vt-act-btn" style="height:32px;padding:0 12px;color:#EF4444;" data-fl-rm-idx="' + idx + '">' + hi("trash", 14) + '<span>Remove</span></button>' +
            '</div>' +
          '</div>' +
        '</article>'
      ).join("") + '</div>';
    },

    renderCanvasView(container) {
      container.innerHTML =
        '<div style="display:flex;justify-content:flex-end;margin-bottom:10px;"><a href="canvas.html" class="vt-act-btn" style="height:34px;padding:0 13px;">' + hi("maximize", 15) + '<span>Open Fullscreen Canvas</span></a></div>' +
        '<div class="vt-canvas-frame-wrap"><iframe src="canvas.html?embed=1" title="ViralTray UI Canvas" allow="fullscreen"></iframe></div>';
    },

    renderSettingsView(container) {
      const pro = this.isProOrAdmin();
      const curMode = document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
      const curProTheme = document.documentElement.getAttribute("data-pro-theme") || "";
      let bVal = 50;
      try { const raw = localStorage.getItem(STORAGE_BRIGHTNESS); if (raw !== null && !isNaN(Number(raw))) bVal = Math.max(0, Math.min(100, Number(raw))); } catch (e) {}
      const planLabel = pro ? "Creator Pro" : "Early Bird";
      const handle = (document.getElementById("topHandleLabel") && document.getElementById("topHandleLabel").textContent) || "@zimgrids";
      const themeTiles = PRO_THEMES.map(t => {
        const isActive = pro && curProTheme === t.key;
        return '<button type="button" class="vt-theme-tile ' + (isActive ? "active" : "") + (pro ? "" : " locked") + '" data-va-pro-theme="' + t.key + '"' + (pro ? "" : ' aria-disabled="true"') + '>' +
          '<span class="vt-sw vt-sw-' + t.key + '" aria-hidden="true"></span>' +
          '<span class="vt-theme-info"><div class="vt-theme-name">' + t.name + '</div><div class="vt-theme-desc">' + t.desc + '</div></span>' +
          '<span class="vt-lock-pill">' + (pro ? (isActive ? hi("check", 16) : "") : hi("lock", 15)) + '</span>' +
        '</button>';
      }).join("");
      container.innerHTML =
        '<div class="vt-settings-grid">' +
          '<section class="vt-set-card" aria-label="Appearance and themes">' +
            '<h2 class="vt-set-title">' + hi("palette", 18) + '<span>Themes & Appearance</span></h2>' +
            '<p class="vt-set-sub">Early Bird includes Dark and Light mode. Creator Pro unlocks all 4 studio themes and brightness control.</p>' +
            '<div class="vt-mode-row" role="group" aria-label="Base color mode">' +
              '<button type="button" class="vt-mode-btn ' + (!curProTheme && curMode === "dark" ? "active" : "") + '" data-va-base-theme="dark">' + hi("moon", 16) + '<span>Dark</span></button>' +
              '<button type="button" class="vt-mode-btn ' + (!curProTheme && curMode === "light" ? "active" : "") + '" data-va-base-theme="light">' + hi("sun", 16) + '<span>Light</span></button>' +
            '</div>' +
            '<div class="vt-pro-themes-grid" role="group" aria-label="Creator Pro themes">' + themeTiles + '</div>' +
            (pro ? "" : '<div class="vt-pro-upsell-bar"><span>Unlock White, Green, Metallic & Silver themes</span><a href="pricing.html">Upgrade to Creator Pro →</a></div>') +
            '<div class="vt-bright-box ' + (pro ? "" : "locked") + '">' +
              '<div class="vt-bright-head"><span style="display:inline-flex;align-items:center;gap:6px;">' + hi("sliders", 15) + '<span>Brightness</span>' + (pro ? "" : hi("lock", 14)) + '</span><span id="vaBrightPct">' + (pro ? Math.round(bVal) + "%" : "Pro only") + '</span></div>' +
              '<div class="vt-bright-row">' + hi("moon", 15) + '<input type="range" id="vaBrightnessRange" class="vt-bright-range" min="0" max="100" step="1" value="' + (pro ? bVal : 50) + '"' + (pro ? "" : " disabled") + ' aria-label="Workspace brightness">' + hi("sun", 15) + '</div>' +
              (pro ? "" : '<a href="pricing.html" style="font-size:12px;font-weight:700;color:var(--va-accent);text-decoration:none;">Upgrade to Creator Pro to adjust brightness →</a>') +
            '</div>' +
          '</section>' +
          '<section class="vt-set-card" aria-label="Workspace account">' +
            '<h2 class="vt-set-title">' + hi("user", 18) + '<span>Account & Schedule</span></h2>' +
            '<p class="vt-set-sub">Signed in profile: <strong>' + esc(handle) + '</strong> · Plan: <strong>' + esc(planLabel) + '</strong></p>' +
            '<div style="display:flex;flex-direction:column;gap:10px;">' +
              '<button type="button" class="vt-act-btn" id="vaOpenDropTimeBtn" style="justify-content:flex-start;padding:0 14px;">' + hi("clock", 16) + '<span>Change daily tray drop time</span></button>' +
              '<button type="button" class="vt-act-btn" id="vaOpenProfilesBtn" style="justify-content:flex-start;padding:0 14px;">' + hi("layers", 16) + '<span>Manage creator profiles</span></button>' +
              '<a href="pricing.html" class="vt-act-btn" style="justify-content:flex-start;padding:0 14px;">' + hi("sparkle", 16) + '<span>View plan & pricing</span></a>' +
            '</div>' +
          '</section>' +
        '</div>';
    },

    bindGlobalEvents() {
      const shell = document.getElementById("vtVaShell");
      if (!shell) return;
      const setMobileSidebar = (open) => {
        const sbEl = document.getElementById("vaSidebar");
        const bdEl = document.getElementById("vaBackdrop");
        if (sbEl) sbEl.classList.toggle("open", open);
        if (bdEl) bdEl.classList.toggle("open", open);
      };
      document.addEventListener("click", (e) => {
        const t = e.target;
        if (!(t instanceof Element)) return;
        const info = t.closest("[data-va-info]");
        if (info) {
          const open = info.getAttribute("aria-expanded") !== "true";
          closeWhyPopovers(info);
          info.setAttribute("aria-expanded", String(open));
          info.nextElementSibling.hidden = !open;
          if (open && this.openMenuId) {
            document.querySelectorAll('.vt-va-compact .vt-more-menu:not([hidden])').forEach(menu => {
              menu.hidden = true;
              const btn = menu.parentElement.querySelector("[data-va-menu-btn]");
              if (btn) btn.setAttribute("aria-expanded", "false");
            });
            this.openMenuId = null;
          }
          return;
        }
        const infoCopyBtn = t.closest("[data-info-copy]");
        if (infoCopyBtn) {
          const clip = infoCopyBtn.getAttribute("data-info-copy") || "";
          const cid = infoCopyBtn.getAttribute("data-info-id") || "";
          const ctab = infoCopyBtn.getAttribute("data-info-tab") || "post_drafts";
          if (clip && navigator.clipboard) navigator.clipboard.writeText(clip).catch(() => {});
          this.logSignal("copied", { id: cid }, { tab: ctab, text: clip });
          const orig = infoCopyBtn.textContent;
          infoCopyBtn.textContent = bulbTr("copied", "Copied");
          setTimeout(() => { infoCopyBtn.textContent = orig; }, 1300);
          return;
        }
        const infoVoteBtn = t.closest("[data-info-vote]");
        if (infoVoteBtn) {
          const vote = infoVoteBtn.getAttribute("data-info-vote");
          const vid = infoVoteBtn.getAttribute("data-info-id") || "";
          const vtab = infoVoteBtn.getAttribute("data-info-tab") || "post_drafts";
          if (this.api && this.api.toggleFbMark) this.api.toggleFbMark(vtab, vid, vote);
          this.logSignal(vote, { id: vid }, { tab: vtab });
          const fbBox = infoVoteBtn.closest(".vt-source-fb-btns");
          if (fbBox) {
            const isLiked = !!(this.api && this.api.fbActive && this.api.fbActive(vtab, vid, "like"));
            const isDisliked = !!(this.api && this.api.fbActive && this.api.fbActive(vtab, vid, "dislike"));
            const lb = fbBox.querySelector('[data-info-vote="like"]');
            const db = fbBox.querySelector('[data-info-vote="dislike"]');
            if (lb) { lb.classList.toggle("is-like", isLiked); lb.setAttribute("aria-pressed", String(isLiked)); }
            if (db) { db.classList.toggle("is-dislike", isDisliked); db.setAttribute("aria-pressed", String(isDisliked)); }
          }
          return;
        }
        const wrap = t.closest(".vt-info-wrap");
        closeWhyPopovers(wrap ? wrap.querySelector("[data-va-info]") : null);
      });
      document.addEventListener("keydown", (e) => {
        if (e.key !== "Escape") return;
        const info = document.querySelector('[data-va-info][aria-expanded="true"]');
        if (info) {
          closeWhyPopovers();
          info.focus({ preventScroll: true });
          return;
        }
        const menu = document.querySelector('.vt-va-compact .vt-more-menu:not([hidden])');
        if (menu) {
          menu.hidden = true;
          this.openMenuId = null;
          const btn = menu.parentElement.querySelector("[data-va-menu-btn]");
          if (btn) { btn.setAttribute("aria-expanded", "false"); btn.focus({ preventScroll: true }); }
        }
      });
      shell.addEventListener("focusin", (e) => {
        const wrap = e.target instanceof Element ? e.target.closest(".vt-info-wrap") : null;
        closeWhyPopovers(wrap ? wrap.querySelector("[data-va-info]") : null);
      });
      shell.addEventListener("click", (e) => {
        if (e.target instanceof Element && e.target.closest(".vt-info-wrap")) return;
        const t = e.target;
        if (t.closest("#vaMobileMenuBtn")) return setMobileSidebar(true);
        if (t.closest("#vaSidebarClose") || t.closest("#vaBackdrop")) return setMobileSidebar(false);
        const navBtn = t.closest("[data-va-nav]");
        if (navBtn) { this.nav = navBtn.getAttribute("data-va-nav"); this.openMenuId = null; setMobileSidebar(false); this.renderMain(); return; }
        if (t.closest("#vaViewAllLaterBtn")) { this.nav = "forlater"; setMobileSidebar(false); this.renderMain(); return; }
        const subBtn = t.closest("[data-va-sub]");
        if (subBtn) { this.subtab = subBtn.getAttribute("data-va-sub"); this.renderMain(); return; }
        const dayBtn = t.closest("[data-va-day]");
        if (dayBtn) {
          const d = dayBtn.getAttribute("data-va-day");
          document.querySelectorAll("[data-va-day]").forEach(b => b.setAttribute("aria-pressed", String(b.getAttribute("data-va-day") === d)));
          if (this.api && this.api.setDayFilter) this.api.setDayFilter(d);
          this.renderMain();
          return;
        }
        if (t.closest("#vaQuickThemeBtn")) {
          const next = document.documentElement.getAttribute("data-theme") === "light" ? "dark" : "light";
          document.documentElement.removeAttribute("data-pro-theme");
          try { localStorage.removeItem(STORAGE_PRO_THEME); } catch (err) {}
          if (this.api && this.api.applyTheme) this.api.applyTheme(next, true);
          this.syncThemeToggleIcon();
          return;
        }
        if (t.closest("#vaProfileChip") || t.closest("#vaOpenProfilesBtn")) { const b = document.getElementById("drawerOpenBtn"); if (b) b.click(); return; }
        if (t.closest("#vaOpenDropTimeBtn")) { if (this.api && this.api.openDropTime) this.api.openDropTime(t.closest("#vaOpenDropTimeBtn")); return; }
        if (t.closest("#vaTipHeaderBtn")) { this.openTipFromHeader(); return; }
        if (t.closest("[data-sched-tray-copy]")) {
          const due = window.VTScheduler && window.VTScheduler.getTodayRotationItem();
          if (due && navigator.clipboard) navigator.clipboard.writeText(due.text).catch(() => {});
          if (window.VTScheduler) window.VTScheduler.markServedAction("copied");
          const btn = t.closest("[data-sched-tray-copy]");
          if (btn) { const sp = btn.querySelector("span"); if (sp) { const o = sp.textContent; sp.textContent = "Copied"; setTimeout(() => { sp.textContent = o; }, 1200); } }
          return;
        }
        if (t.closest("[data-sched-tray-postx]")) {
          if (window.VTScheduler) window.VTScheduler.markServedAction("posted");
          return;
        }
        if (t.closest("[data-sched-tray-skip]")) {
          if (window.VTScheduler) window.VTScheduler.markServedAction("skipped");
          return;
        }
        const menuBtn = t.closest("[data-va-menu-btn]");
        if (menuBtn) { const id = menuBtn.getAttribute("data-va-menu-btn"); this.openMenuId = this.openMenuId === id ? null : id; this.renderMain(); return; }
        const voteBtn = t.closest("[data-va-vote]");
        if (voteBtn) {
          const vote = voteBtn.getAttribute("data-va-vote"); const id = voteBtn.getAttribute("data-id"); const item = this.findPostById(id);
          if (item) { this.interactedIds.add(id); this.api.toggleFbMark("post_drafts", id, vote); this.logSignal(vote, item, { variant: this.api.getState().selectedVariants[id] || "V1", text: this.getPostText(item) }); this.openMenuId = null; this.renderMain(); }
          return;
        }
        const editBtn = t.closest("[data-va-edit]");
        if (editBtn) { const id = editBtn.getAttribute("data-va-edit"); this.editingId = this.editingId === id ? null : id; this.openMenuId = null; this.renderMain(); return; }
        const vBtn = t.closest("[data-va-variant]");
        if (vBtn) { const v = vBtn.getAttribute("data-va-variant"); const id = vBtn.getAttribute("data-id"); this.api.getState().selectedVariants[id] = v; this.api.saveState(); this.openMenuId = null; this.renderMain(); return; }
        const saveBtn = t.closest("[data-va-save]");
        if (saveBtn) {
          const id = saveBtn.getAttribute("data-va-save"); const item = this.findPostById(id);
          if (item) { this.interactedIds.add(id); const text = this.getPostText(item); const av = this.api.getState().selectedVariants[id] || "V1"; const vo = (item.variants && item.variants[av]) || {}; this.toggleSaveForLater(item, text, vo.why || item.why || "", vo.score || "").then(() => this.renderMain()); }
          return;
        }
        const postX = t.closest("[data-va-postx]");
        if (postX) { const id = postX.getAttribute("data-va-postx"); const item = this.findPostById(id); if (item) { this.interactedIds.add(id); this.logSignal("posted", item, { variant: this.api.getState().selectedVariants[id] || "V1", text: this.getPostText(item) }); } return; }
        const reviewBtn = t.closest("[data-review-request]");
        if (reviewBtn) {
          const menu = reviewBtn.closest(".vt-more-menu");
          if (menu) {
            menu.hidden = true;
            this.openMenuId = null;
            const btn = menu.parentElement.querySelector("[data-va-menu-btn]");
            if (btn) { btn.setAttribute("aria-expanded", "false"); btn.focus({ preventScroll: true }); }
          }
          const rid = reviewBtn.getAttribute("data-review-request");
          const ritem = this.findPostById(rid);
          if (ritem && window.VTExpertReview) window.VTExpertReview.click(rid, "post_drafts", this.getPostText(ritem));
          return;
        }
        const copyBtn = t.closest("[data-va-copy]");
        if (copyBtn) {
          const id = copyBtn.getAttribute("data-va-copy"); const item = this.findPostById(id);
          if (item) { this.interactedIds.add(id); const text = this.getPostText(item); if (navigator.clipboard) navigator.clipboard.writeText(text).catch(() => {}); this.logSignal("copied", item, { variant: this.api.getState().selectedVariants[id] || "V1", text }); copyBtn.innerHTML = hi("check", 17); copyBtn.setAttribute("aria-label", "Copied"); copyBtn.setAttribute("title", "Copied"); setTimeout(() => { copyBtn.innerHTML = hi("copy", 17); copyBtn.setAttribute("aria-label", "Copy draft"); copyBtn.setAttribute("title", "Copy draft"); }, 1400); }
          return;
        }
        const flRm = t.closest("[data-fl-rm-idx]");
        if (flRm) { this.removeForLaterByIndex(Number(flRm.getAttribute("data-fl-rm-idx"))); return; }
        const flCopy = t.closest("[data-fl-copy-idx]");
        if (flCopy) { const entry = this.forLater[Number(flCopy.getAttribute("data-fl-copy-idx"))]; if (entry && navigator.clipboard) { navigator.clipboard.writeText(entry.draft_text || "").catch(() => {}); flCopy.innerHTML = hi("check", 14) + "<span>Copied</span>"; setTimeout(() => { flCopy.innerHTML = hi("copy", 14) + "<span>Copy</span>"; }, 1400); } return; }
        const flDateBtn = t.closest("[data-fl-date-idx]");
        if (flDateBtn) { this.nav = "forlater"; this.renderMain(); return; }
        const baseBtn = t.closest("[data-va-base-theme]");
        if (baseBtn) { const mode = baseBtn.getAttribute("data-va-base-theme"); this.setProTheme(""); if (this.api && this.api.applyTheme) this.api.applyTheme(mode, true); this.syncThemeToggleIcon(); this.renderMain(); return; }
        const proBtn = t.closest("[data-va-pro-theme]");
        if (proBtn) { if (!this.isProOrAdmin()) { location.href = "pricing.html"; return; } this.setProTheme(proBtn.getAttribute("data-va-pro-theme")); return; }
        if (this.openMenuId && !t.closest(".vt-more-wrap")) { this.openMenuId = null; this.renderMain(); }
      });
      shell.addEventListener("input", (e) => {
        const ta = e.target.closest("[data-va-textarea]");
        if (ta) {
          const id = ta.getAttribute("data-va-textarea"); const st = this.api.getState(); const av = st.selectedVariants[id] || "V1";
          st.editedDrafts[id + ":" + av] = ta.value; this.api.saveState(); this.interactedIds.add(id);
          clearTimeout(this._editTimer);
          this._editTimer = setTimeout(() => { const item = this.findPostById(id); if (item) this.logSignal("edited", item, { variant: av, text: ta.value }); }, 1800);
          return;
        }
        if (e.target && e.target.id === "vaBrightnessRange") this.applyBrightness(e.target.value, true);
      });
      shell.addEventListener("change", (e) => {
        const di = e.target.closest("[data-fl-date-input]");
        if (di) this.updateForLaterDate(Number(di.getAttribute("data-fl-date-input")), di.value);
      });
      shell.addEventListener("dragstart", (e) => {
        const el = e.target.closest("[data-fl-idx],[data-fl-full-idx]"); if (!el) return;
        this.dragIdx = Number(el.getAttribute("data-fl-idx") || el.getAttribute("data-fl-full-idx"));
        el.classList.add("dragging"); if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
      });
      shell.addEventListener("dragover", (e) => {
        const el = e.target.closest("[data-fl-idx],[data-fl-full-idx]"); if (!el || this.dragIdx === null) return;
        e.preventDefault(); el.classList.add("drag-over");
      });
      shell.addEventListener("dragleave", (e) => { const el = e.target.closest("[data-fl-idx],[data-fl-full-idx]"); if (el) el.classList.remove("drag-over"); });
      shell.addEventListener("drop", (e) => {
        const el = e.target.closest("[data-fl-idx],[data-fl-full-idx]"); if (!el || this.dragIdx === null) return;
        e.preventDefault(); el.classList.remove("drag-over");
        const toIdx = Number(el.getAttribute("data-fl-idx") || el.getAttribute("data-fl-full-idx"));
        const fromIdx = this.dragIdx; this.dragIdx = null; this.reorderForLater(fromIdx, toIdx);
      });
      shell.addEventListener("dragend", () => { this.dragIdx = null; shell.querySelectorAll(".dragging,.drag-over").forEach(n => n.classList.remove("dragging", "drag-over")); });
    }
  };
})();
