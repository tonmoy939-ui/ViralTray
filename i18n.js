/* ViralTray — interface language only. Drafts and generated designs stay unchanged. */
(function () {
  "use strict";
  var KEY = "viraltray_lang";
  var PENDING = "viraltray_lang_pending";
  var dict = window.ViralTrayTranslations || { en: {}, bn: {} };
  var lookup = new Map();
  Object.keys(dict.en).forEach(function (key) { lookup.set(dict.en[key], key); });

  var EXCLUDE = [
    "script", "style", "code", "pre", "noscript", "textarea", "svg",
    "[contenteditable]:not([contenteditable='false'])", "[translate='no']", "[data-i18n-skip]",
    ".vt-draft-editor", ".vt-quote-source", ".vt-slot-tag", ".vt-format-tag",
    ".vt-ui-card-title", ".vt-slide-pill", ".vt-mockup-stage", ".vt-board-slide-meta",
    ".vt-caption-item > span", ".vt-prompt-box", ".vt-target-post", ".vt-reply-draft-box",
    ".zg-draft-copy", ".zg-ui-mockup", ".zg-ui-title", ".zg-ui-cap-item > span", ".zg-insp-text",
    "#world", "#chosenCreators", "#topHandleLabel", "#drawerAccountEmail"
  ].join(",");

  function normalize(s) { return String(s == null ? "" : s).replace(/\s+/g, " ").trim(); }
  function readLang() {
    try { return localStorage.getItem(KEY) === "bn" ? "bn" : "en"; } catch (e) { return "en"; }
  }
  var lang = readLang();
  var textState = new WeakMap();
  var attrState = new WeakMap();
  var observer = null;

  function bnWord(s) {
    var key = lookup.get(normalize(s));
    if (key) return dict.bn[key];
    return Object.prototype.hasOwnProperty.call(dict.bn || {}, normalize(s)) ? dict.bn[normalize(s)] : s;
  }
  var patterns = [
    [/^Step (\d+) of (\d+)$/, function (m) { return "ধাপ " + m[1] + " / " + m[2]; }],
    [/^(\d+) of (\d+) selected$/, function (m) { return m[2] + "টির মধ্যে " + m[1] + "টি বেছে নেওয়া হয়েছে"; }],
    [/^(\d+) selected$/, function (m) { return m[1] + "টি নির্বাচিত"; }],
    [/^(\d+)\/(\d+) added$/, function (m) { return m[2] + "টির মধ্যে " + m[1] + "টি যোগ হয়েছে"; }],
    [/^Add (@[A-Za-z0-9_]+)$/, function (m) { return m[1] + " যোগ করুন"; }],
    [/^Remove (@[A-Za-z0-9_]+)$/, function (m) { return m[1] + " সরিয়ে ফেলুন"; }],
    [/^Remove (.+)\? Its drafts will be deleted too\.$/, function (m) { return m[1] + " সরিয়ে ফেলবেন? এর ড্রাফটগুলোও মুছে যাবে।"; }],
    [/^Removed (.+)$/, function (m) { return m[1] + " সরিয়ে ফেলা হয়েছে"; }],
    [/^Switched to (.+)$/, function (m) { return m[1] + "-এ বদলানো হয়েছে"; }],
    [/^Daily tray time set to (.+) ✓$/, function (m) { return "প্রতিদিনের ট্রের সময় " + m[1] + " ঠিক করা হয়েছে ✓"; }],
    [/^Viewing batch: (.+)$/, function (m) { return "যে ট্রে দেখছেন: " + bnWord(m[1]); }],
    [/^Today \((.+)\)$/, function (m) { return "আজ (" + m[1] + ")"; }],
    [/^Angle: (.+)$/, function (m) { return "দৃষ্টিভঙ্গি: " + m[1]; }],
    [/^(\d+) \/ (\d+) chars$/, function (m) { return m[1] + " / " + m[2] + " অক্ষর"; }],
    [/^(\d+) chars$/, function (m) { return m[1] + " অক্ষর"; }],
    [/^Topics: (.+)$/, function (m) { return "বিষয়: " + (window.ViralTrayNiches ? window.ViralTrayNiches.split(m[1]) : m[1].split(", ")).map(bnWord).join(", "); }],
    [/^Creators: (.+)$/, function (m) { return "ক্রিয়েটর: " + m[1]; }],
    [/^Tone: (.+)$/, function (m) { return "লেখার ধরন: " + bnWord(m[1]); }],
    [/^Goal: (.+)$/, function (m) { return "লক্ষ্য: " + bnWord(m[1]); }],
    [/^Scanning trending posts in (.+)$/, function (m) { return bnWord(m[1]) + " বিষয়ে ট্রেন্ডিং পোস্ট খোঁজা হচ্ছে"; }],
    [/^Studying (.+)'s style$/, function (m) { return m[1] + "-এর লেখার ধরন দেখা হচ্ছে"; }],
    [/^Studying top (.+) creators in your niche$/, function (m) { return "আপনার বিষয়ের শীর্ষ " + m[1] + " ক্রিয়েটরদের দেখা হচ্ছে"; }],
    [/^Matching your (.+) voice$/, function (m) { return "আপনার " + m[1] + "-এর লেখার ধরনের সঙ্গে মেলানো হচ্ছে"; }],
    [/^Writing V1–V4 variants for (.+)$/, function (m) { return bnWord(m[1]) + " বিষয়ে V1–V4 ভার্সন লেখা হচ্ছে"; }],
    [/^Tuned for (.+) on (.+)$/, function (m) { return m[2] + "-এ " + m[1] + "-এর জন্য সাজানো"; }],
    [/^You're all set, (.+) 🎉$/, function (m) { return "সব প্রস্তুত, " + m[1] + " 🎉"; }],
    [/^Sign-in didn't finish: (.+)$/, function (m) { return "সাইন ইন সম্পূর্ণ হয়নি: " + m[1]; }],
    [/^Saved on this device, but syncing to your account failed: (.+)$/, function (m) { return "এই ডিভাইসে সংরক্ষিত হয়েছে, কিন্তু আপনার অ্যাকাউন্টে সিঙ্ক হয়নি: " + m[1]; }],
    [/^Exporting (\d+) PNGs? \(1200×900\)$/, function (m) { return m[1] + "টি PNG এক্সপোর্ট হচ্ছে (1200×900)"; }],
    [/^Downloaded (\d+) (.+) PNG \(1200×900\)$/, function (m) { return m[1] + "টি PNG ডাউনলোড হয়েছে (1200×900)"; }],
    [/^Prompt copied for (.+)$/, function (m) { return m[1] + "-এর প্রম্পট কপি হয়েছে"; }],
    [/^Caption copied for (.+)$/, function (m) { return m[1] + "-এর ক্যাপশন কপি হয়েছে"; }],
    [/^Reset (.+) to original draft$/, function (m) { return m[1] + " মূল ড্রাফটে ফিরিয়ে আনা হয়েছে"; }],
    [/^Reply to (.+) copied$/, function (m) { return m[1] + "-এর রিপ্লাই কপি হয়েছে"; }],
    [/^Downloading (\d+) of (\d+)…$/, function (m) { return m[2] + "টির মধ্যে " + m[1] + "টি ডাউনলোড হচ্ছে…"; }],
    [/^Select all (\d+) slides?$/, function (m) { return "সব " + m[1] + "টি স্লাইড নির্বাচন করুন"; }],
    [/^Last updated (.+)$/, function (m) { return "সর্বশেষ আপডেট " + m[1]; }],
    [/^Could not save:\s*(.+)$/, function (m) { return "সংরক্ষণ করা যায়নি: " + m[1]; }],
    [/^You can resend the email in (\d+)\s*(s|sec|seconds?)?\.?$/, function (m) { return m[1] + " সেকেন্ড পর আবার ইমেইল পাঠাতে পারবেন।"; }],
    [/^Resend in (\d+)s?$/, function (m) { return m[1] + " সেকেন্ড পর আবার পাঠান"; }],
    [/^Edit (.+) (V[1-4]) draft text$/, function (m) { return m[1] + " " + m[2] + " ড্রাফটের লেখা সম্পাদনা করুন"; }],
    [/^Variants for (.+)$/, function (m) { return m[1] + "-এর ভার্সন"; }],
    [/^Tomorrow at (.+)$/i, function (m) { return "আগামীকাল " + m[1]; }],
    [/^today at (.+)$/i, function (m) { return "আজ " + m[1]; }],
    [/^Opening (.+?)…?$/, function (m) { return m[1] + " খোলা হচ্ছে…"; }]
  ];

  function translate(source) {
    var s = normalize(source);
    if (lang !== "bn" || !s) return source;
    var key = lookup.get(s);
    if (key) return dict.bn[key];
    if (Object.prototype.hasOwnProperty.call(dict.bn || {}, s)) return dict.bn[s];
    for (var i = 0; i < patterns.length; i++) {
      var m = s.match(patterns[i][0]);
      if (m) return patterns[i][1](m);
    }
    return source;
  }

  function output(original) {
    if (lang === "en") return original;
    var core = normalize(original);
    if (!core) return original;
    var translated = translate(core);
    if (translated === core) return original;
    var lead = original.match(/^\s*/)[0];
    var tail = original.match(/\s*$/)[0];
    return lead + translated + tail;
  }

  function excluded(el) {
    return !el || (el.nodeType === 1 && !!el.closest(EXCLUDE));
  }

  function processText(node) {
    var parent = node.parentElement;
    if (!parent || excluded(parent)) return;
    var value = node.nodeValue;
    var st = textState.get(node);
    if (!st || value !== st.rendered) {
      st = { original: value, rendered: value };
      textState.set(node, st);
    }
    var next = output(st.original);
    if (next !== value) node.nodeValue = next;
    st.rendered = next;
    var key = lookup.get(normalize(st.original));
    if (key) {
      var onlyText = Array.prototype.every.call(parent.childNodes, function (c) {
        return c === node || (c.nodeType === 3 && !normalize(c.nodeValue)) || c.nodeType === 8;
      });
      if (onlyText && parent.getAttribute("data-i18n") !== key) parent.setAttribute("data-i18n", key);
    }
  }

  var ATTRS = ["placeholder", "aria-label", "title", "alt"];
  function processElement(el) {
    // Allow translating labels and placeholders of textareas, but never their contents.
    var area = el.tagName === "TEXTAREA";
    if (excluded(el)) {
      if (!area || !el.parentElement || excluded(el.parentElement)) return;
    }
    var states = attrState.get(el);
    for (var i = 0; i < ATTRS.length; i++) {
      var attr = ATTRS[i];
      if (!el.hasAttribute(attr)) continue;
      if (!states) { states = {}; attrState.set(el, states); }
      var value = el.getAttribute(attr);
      var st = states[attr];
      if (!st || value !== st.rendered) st = states[attr] = { original: value, rendered: value };
      var next = output(st.original);
      if (next !== value) el.setAttribute(attr, next);
      st.rendered = next;
      if (attr === "placeholder") {
        var key = lookup.get(normalize(st.original));
        if (key && el.getAttribute("data-i18n-placeholder") !== key) el.setAttribute("data-i18n-placeholder", key);
      }
    }
  }

  function apply(root) {
    if (!root) return;
    if (root.nodeType === 3) { processText(root); return; }
    if (root.nodeType !== 1 && root.nodeType !== 9) return;
    if (root.nodeType === 1) {
      processElement(root);
      if (excluded(root)) return;
    }
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode: function (node) {
        if (node.nodeType === 1 && excluded(node)) {
          if (node.tagName === "TEXTAREA") processElement(node);
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    var n;
    while ((n = walker.nextNode())) {
      if (n.nodeType === 3) processText(n);
      else processElement(n);
    }
  }

  function renderLanguage() {
    document.documentElement.setAttribute("lang", lang);
    if (lang === "bn" && !document.getElementById("vt-bn-font")) {
      var font = document.createElement("link");
      font.id = "vt-bn-font";
      font.rel = "stylesheet";
      font.href = "https://fonts.googleapis.com/css2?family=Hind+Siliguri:wght@400;500;600;700&display=swap";
      document.head.appendChild(font);
    }
    apply(document.documentElement);
    document.querySelectorAll("[data-vt-lang]").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.getAttribute("data-vt-lang") === lang));
    });
  }

  var db = function () { return window.ViralTrayDB; };
  var changeVersion = 0;
  var saveQueue = Promise.resolve();

  async function saveToProfile(value) {
    var VT = db();
    if (!VT || !VT.client) return;
    try {
      var session = await VT.getSession();
      if (!session || !session.user) return;
      var res = await VT.client.from("profiles").update({ preferred_language: value }).eq("id", session.user.id).select("id").maybeSingle();
      if (!res.error && res.data) {
        try {
          if (localStorage.getItem(KEY) === value) localStorage.removeItem(PENDING);
        } catch (e) {}
      }
    } catch (e) {
      // Language remains saved locally even if the optional profile column is unavailable.
    }
  }

  function queueSave(value) {
    saveQueue = saveQueue.then(function () { return saveToProfile(value); });
    return saveQueue;
  }

  function setLanguage(value, persist) {
    if (value !== "en" && value !== "bn") return;
    lang = value;
    try { localStorage.setItem(KEY, value); } catch (e) {}
    renderLanguage();
    if (persist !== false) {
      changeVersion++;
      try { localStorage.setItem(PENDING, value); } catch (e) {}
      queueSave(value);
    }
    window.dispatchEvent(new CustomEvent("viraltray:language", { detail: { lang: lang } }));
  }

  async function syncProfile() {
    var VT = db();
    if (!VT || !VT.client) return;
    var version = changeVersion;
    try {
      var session = await VT.getSession();
      if (!session || !session.user) return;
      var pending = null, local = null;
      try { pending = localStorage.getItem(PENDING); local = localStorage.getItem(KEY); } catch (e) {}
      var res = await VT.client.from("profiles").select("preferred_language").eq("id", session.user.id).maybeSingle();
      if (res.error || !res.data || version !== changeVersion) return;
      var saved = res.data.preferred_language;
      if (pending === "en" || pending === "bn") {
        if (saved !== pending) await queueSave(pending);
        else { try { localStorage.removeItem(PENDING); } catch (e) {} }
      } else if (saved === "en" || saved === "bn") {
        if (saved !== lang) setLanguage(saved, false);
      } else if (local === "en" || local === "bn") {
        await queueSave(local);
      }
    } catch (e) {}
  }

  function mountToggle() {
    if (document.getElementById("vt-lang-switch")) return;
    var page = location.pathname.split("/").pop() || "index.html";
    var selectors = {
      "index.html": ".zg-nav-right",
      "login.html": ".vt-top",
      "confirmed.html": ".vt-top",
      "onboarding.html": ".topbar",
      "workspace.html": ".vt-floating-right",
      "dashboard.html": ".top-actions",
      "canvas.html": "header.top",
      "pricing.html": ".vt-topbar",
      "contact.html": ".vt-topbar",
      "waitlist.html": ".vt-topbar"
    };
    var host = document.querySelector(selectors[page] || "header");
    if (!host) return;

    var wrap = document.createElement("div");
    wrap.id = "vt-lang-switch";
    wrap.className = "vt-lang-switch";
    wrap.setAttribute("role", "group");
    wrap.setAttribute("aria-label", "Language / ভাষা");
    wrap.setAttribute("translate", "no");
    [["en", "EN"], ["bn", "বাংলা"]].forEach(function (item, index) {
      if (index) {
        var sep = document.createElement("span");
        sep.textContent = "|";
        sep.setAttribute("aria-hidden", "true");
        wrap.appendChild(sep);
      }
      var b = document.createElement("button");
      b.type = "button";
      b.textContent = item[1];
      b.setAttribute("data-vt-lang", item[0]);
      b.setAttribute("lang", item[0]);
      b.setAttribute("aria-label", item[0] === "en" ? "English" : "বাংলা");
      b.setAttribute("aria-pressed", String(lang === item[0]));
      b.addEventListener("click", function () { setLanguage(item[0], true); });
      wrap.appendChild(b);
    });

    if (page === "workspace.html") host.insertBefore(wrap, host.firstChild);
    else if (page === "index.html") host.insertBefore(wrap, host.firstChild);
    else if (page === "login.html" || page === "confirmed.html") {
      var right = document.createElement("div");
      right.style.cssText = "display:flex;align-items:center;justify-content:flex-end;gap:6px;";
      var theme = host.querySelector("#themeToggle");
      host.appendChild(right);
      right.appendChild(wrap);
      if (theme) right.appendChild(theme);
      host.style.gridTemplateColumns = "32px minmax(0,1fr) auto";
      host.style.gap = "4px";
    }
    else if (page === "canvas.html") host.insertBefore(wrap, host.querySelector(".switch"));
    else if (page === "dashboard.html") host.insertBefore(wrap, host.firstChild);
    else if (page === "onboarding.html") {
      var actions = document.createElement("div");
      actions.className = "vt-onboarding-actions";
      var out = document.getElementById("signOut");
      host.appendChild(actions);
      actions.appendChild(wrap);
      if (out) actions.appendChild(out);
    } else {
      host.appendChild(wrap);
      host.style.justifyContent = "space-between";
    }
  }

  function installStyles() {
    var style = document.createElement("style");
    style.id = "vt-i18n-style";
    style.textContent =
      ".vt-lang-switch{display:inline-flex;align-items:center;gap:2px;flex:0 0 auto;width:auto;padding:2px;border:1px solid #77777766;border-radius:999px;background:#141416;color:#D4D4D8;font:500 12px/1.2 Inter,system-ui,sans-serif;white-space:nowrap;box-sizing:border-box}" +
      ".vt-lang-switch>span{color:#71717A;font-size:11px}" +
      ".vt-lang-switch button{appearance:none;border:0;background:transparent;color:#D4D4D8;border-radius:999px;padding:5px 7px;margin:0;min-width:0;min-height:26px;font:600 12px/1.2 Inter,system-ui,sans-serif;cursor:pointer;box-shadow:none;width:auto}" +
      ".vt-lang-switch button[aria-pressed=true]{background:#F59E0B;color:#09090B}" +
      ".vt-lang-switch button:focus-visible{outline:2px solid #F59E0B;outline-offset:2px}" +
      ".vt-onboarding-actions{display:flex;align-items:center;gap:10px}" +
      "html[lang=bn] body :not(.vt-draft-editor):not(.vt-mockup-stage):not(.vt-mockup-stage *):not(.zg-ui-mockup):not(.zg-ui-mockup *):not(svg):not(svg *)," +
      "html[lang=bn] body{font-family:'Hind Siliguri',Inter,system-ui,-apple-system,sans-serif!important;letter-spacing:normal}" +
      "html[lang=bn] body :is(h1,h2,h3,h4,p,button,a,label,select,option){overflow-wrap:break-word;word-break:normal}" +
      "@media(max-width:600px){" +
      ".zg-navbar .zg-nav-right{gap:4px!important}" +
      
      ".zg-navbar-inner{gap:6px!important}" +
      
      ".zg-navbar .zg-logo{flex-shrink:0}" +
      ".vt-lang-switch button{padding:4px 5px;font-size:11px;min-height:24px}" +
      "header.topbar:has(.top-actions),.topbar:has(.top-actions){height:auto;min-height:60px;padding-top:8px;padding-bottom:8px;flex-wrap:wrap}" +
      ".top-actions{flex-wrap:wrap;justify-content:flex-end;gap:5px}" +
      "#vt-lang-switch{flex-shrink:0}" +
      "}" +
      "@media(max-width:400px){" +
      ".zg-navbar .zg-login-link{padding-left:4px!important;padding-right:4px!important;font-size:12px!important}" +
      ".vt-floating-right{gap:5px!important}" +
      "}";
    style.textContent += "@media(max-width:600px){.zg-navbar-inner{flex-wrap:wrap;height:auto;min-height:64px;padding-top:8px;padding-bottom:8px;row-gap:6px}.zg-navbar .zg-nav-right{margin-left:auto}.zg-navbar .zg-nav-cta{display:none!important}}";
    document.head.appendChild(style);

  }

  function init() {
    installStyles();
    mountToggle();
    renderLanguage();
    observer = new MutationObserver(function (records) {
      // Continue recording original text even in English so switching remains consistent.
      for (var i = 0; i < records.length; i++) {
        var r = records[i];
        if (r.type === "characterData") {
          if (lang !== "en" || textState.has(r.target)) processText(r.target);
          else {
            var p = r.target.parentElement;
            if (p && !excluded(p)) processText(r.target);
          }
        } else if (r.type === "attributes") {
          processElement(r.target);
        } else {
          for (var j = 0; j < r.addedNodes.length; j++) apply(r.addedNodes[j]);
        }
      }
    });
    observer.observe(document.documentElement, {
      subtree: true, childList: true, characterData: true,
      attributes: true, attributeFilter: ATTRS
    });

    syncProfile();
    var VT = db();
    if (VT && VT.client && VT.client.auth && VT.client.auth.onAuthStateChange) {
      VT.client.auth.onAuthStateChange(function (event) {
        if (event === "SIGNED_IN") setTimeout(syncProfile, 0);
      });
    }
  }

  // Translate native browser dialogs without changing their return values.
  ["alert", "confirm"].forEach(function (name) {
    var original = window[name];
    if (typeof original !== "function") return;
    window[name] = function (message) {
      var args = Array.prototype.slice.call(arguments);
      if (typeof message === "string") args[0] = translate(message);
      return original.apply(window, args);
    };
  });

  window.addEventListener("storage", function (e) {
    if (e.key === KEY) {
      lang = readLang();
      renderLanguage();
    }
  });

  window.ViralTrayI18n = {
    t: function (key) {
      if (!key) return "";
      if (Object.prototype.hasOwnProperty.call(dict.en, key)) return lang === "bn" ? dict.bn[key] : dict.en[key];
      return translate(key);
    },
    getLanguage: function () { return lang; },
    setLanguage: setLanguage,
    apply: apply
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
