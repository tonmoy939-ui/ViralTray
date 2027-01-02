/* ViralTray loading screen "Shimmer Reveal" */
(function () {
  var CAP_MS = 2200;
  var MIN_MS = 1100;
  var started = performance.now();
  var finished = false;
  var loaded = document.readyState === "complete";
  var observer = null;

  function screen() { return document.getElementById("vt-loading-screen"); }
  function reduced() {
    try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; }
  }
  function authPending() {
    return document.documentElement.getAttribute("data-vt-auth") === "pending";
  }
  function remove(el) {
    if (el && el.parentNode) el.parentNode.removeChild(el);
  }
  function fadeOut() {
    if (finished) return;
    finished = true;
    if (observer) { observer.disconnect(); observer = null; }
    var el = screen();
    if (!el) return;
    el.style.pointerEvents = "none";
    el.setAttribute("aria-hidden", "true");
    el.classList.add("vt-load-out");
    setTimeout(function () {
      el.hidden = true;
      remove(el);
    }, reduced() ? 120 : 350);
  }
  function check() {
    if (finished) return;
    if (loaded && !authPending()) {
      var wait = reduced() ? 0 : MIN_MS - (performance.now() - started);
      if (wait > 0) setTimeout(fadeOut, wait); else fadeOut();
    }
  }

  window.addEventListener("load", function () { loaded = true; check(); });
  if (window.MutationObserver) {
    observer = new MutationObserver(check);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-vt-auth"] });
  }
  window.addEventListener("pageshow", function (e) {
    if (e.persisted) {
      finished = true;
      if (observer) { observer.disconnect(); observer = null; }
      remove(screen());
    }
  });

  setTimeout(fadeOut, Math.max(0, CAP_MS - started));
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", check);
  }
  check();
})();
