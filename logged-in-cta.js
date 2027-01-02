/* ViralTray: signed-in visitors see "Open my workspace" on the homepage and pricing page */
(function () {
  var KEY = "sb-pxgnntwyxljkbicybdhc-auth-token";
  var SELECTORS = [
    "#navPrimaryCta",
    "#mobilePrimaryCta",
    ".zg-hero-actions a.zg-btn-amber",
    ".zg-price-btn.early-bird",
    ".zg-price-btn.standard",
    ".zg-final-actions a.zg-btn-amber",
    "a.button.early",
    "a.button[href='login.html?plan=pro']"
  ];
  var LABEL = "Open my workspace";
  var TARGET = "workspace.html";
  var originals = [];

  function links() {
    var out = [];
    SELECTORS.forEach(function (sel) {
      var found;
      try { found = document.querySelectorAll(sel); } catch (e) { return; }
      for (var i = 0; i < found.length; i++) {
        if (found[i].tagName === "A" && out.indexOf(found[i]) === -1) out.push(found[i]);
      }
    });
    return out;
  }

  function remember(list) {
    list.forEach(function (a) {
      for (var i = 0; i < originals.length; i++) if (originals[i].el === a) return;
      originals.push({ el: a, html: a.innerHTML, href: a.getAttribute("href") });
    });
  }
  function originalOf(a) {
    for (var i = 0; i < originals.length; i++) if (originals[i].el === a) return originals[i];
    return null;
  }

  function isSignedIn() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return false;
      var data = JSON.parse(raw);
      if (!data || typeof data !== "object") return false;
      if (typeof data.access_token !== "string" || data.access_token === "") return false;
      var user = data.user;
      if (!user || typeof user !== "object" || !user.id) return false;
      if (user.is_anonymous === true) return false;
      if (data.expires_at !== undefined && data.expires_at !== null) {
        var exp = Number(data.expires_at);
        if (isFinite(exp) && exp * 1000 <= Date.now()) {
          return typeof data.refresh_token === "string" && data.refresh_token !== "";
        }
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  function applyI18n(a) {
    try {
      if (window.ViralTrayI18n && typeof window.ViralTrayI18n.apply === "function") window.ViralTrayI18n.apply(a);
    } catch (e) {}
  }

  function decide() {
    var list = links();
    remember(list);
    var signedIn = isSignedIn();
    list.forEach(function (a) {
      if (signedIn) {
        if (a.textContent !== LABEL) a.textContent = LABEL;
        if (a.getAttribute("href") !== TARGET) a.setAttribute("href", TARGET);
      } else {
        var o = originalOf(a);
        if (o) {
          if (a.innerHTML !== o.html) a.innerHTML = o.html;
          if (o.href === null) a.removeAttribute("href");
          else if (a.getAttribute("href") !== o.href) a.setAttribute("href", o.href);
        }
      }
      a.classList.remove("vt-cta-pending");
      applyI18n(a);
    });
  }

  function start() {
    remember(links());
    decide();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();

  window.addEventListener("storage", function (e) {
    if (e.key === KEY || e.key === null) decide();
  });

  // Safety: never leave the buttons hidden longer than 400ms.
  setTimeout(function () {
    links().forEach(function (a) { a.classList.remove("vt-cta-pending"); });
  }, 400);
})();
