/* ViralTray — install prompt and service worker registration */
(function () {
  "use strict";
  var DISMISSED = "viraltray-install-dismissed-v1";
  var deferred = null;
  var banner = null;
  var installed = false;
  var script = document.currentScript;
  var base = script ? new URL("./", script.src) : new URL("./", location.href);
  var page = location.pathname.split("/").pop();

  function dismissed() {
    try { return localStorage.getItem(DISMISSED) === "1"; } catch (e) { return false; }
  }
  function remember() {
    try { localStorage.setItem(DISMISSED, "1"); } catch (e) {}
  }
  function standalone() {
    return installed || (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || window.navigator.standalone === true;
  }
  function isIOS() {
    var ua = navigator.userAgent || "";
    return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  }
  function remove() {
    if (banner && banner.parentNode) banner.parentNode.removeChild(banner);
    banner = null;
  }

  function show(ios) {
    if (banner || standalone() || dismissed() || !document.body) return;
    // Keep the first-time setup and admin security screens unobstructed.
    if (page === "onboarding.html" || page === "admin.html" || page === "confirmed.html") return;

    var style = document.createElement("style");
    style.textContent =
      "#vt-install{position:fixed;left:12px;right:auto;bottom:calc(54px + env(safe-area-inset-bottom,0px));z-index:130;width:min(340px,calc(100vw - 24px));box-sizing:border-box;display:flex;align-items:center;gap:10px;padding:10px 12px;background:#141416;color:#F4F4F5;border:1px solid #303034;border-radius:14px;box-shadow:0 8px 28px rgba(0,0,0,.35);font:400 13px/1.4 Inter,system-ui,sans-serif}" +
      "#vt-install *{box-sizing:border-box}#vt-install img{width:32px;height:32px;border-radius:8px;flex:none}" +
      "#vt-install .vt-install-copy{flex:1;min-width:0}#vt-install .vt-install-copy p{margin:0;color:#D4D4D8;font-size:12.5px}" +
      "#vt-install button{font:600 13px/1.2 Inter,system-ui,sans-serif;cursor:pointer}" +
      "#vt-install .vt-install-go{border:0;border-radius:8px;background:#F59E0B;color:#09090B;padding:10px 12px}" +
      "#vt-install .vt-install-close{border:0;background:transparent;color:#A1A1AA;width:32px;height:32px;flex:none;font-size:20px;border-radius:6px}" +
      "#vt-install :focus-visible{outline:2px solid #F59E0B;outline-offset:2px}" +
      "@media(min-width:720px){#vt-install{bottom:16px;left:16px}}";
    document.head.appendChild(style);

    banner = document.createElement("aside");
    banner.id = "vt-install";
    banner.setAttribute("aria-label", "Install ViralTray");
    var img = document.createElement("img");
    img.src = new URL("icons/icon-192.png", base).href;
    img.alt = "";
    banner.appendChild(img);
    var copy = document.createElement("div");
    copy.className = "vt-install-copy";
    if (ios) {
      var title = document.createElement("p");
      title.textContent = "Install ViralTray: Share > Add to Home Screen";
      copy.appendChild(title);
    } else {
      var go = document.createElement("button");
      go.type = "button";
      go.className = "vt-install-go";
      go.textContent = "Install ViralTray";
      go.addEventListener("click", async function () {
        if (!deferred) return;
        var promptEvent = deferred;
        deferred = null;
        try {
          await promptEvent.prompt();
          var choice = await promptEvent.userChoice;
          if (choice && choice.outcome === "accepted") remember();
        } catch (e) {}
        remove();
      });
      copy.appendChild(go);
    }
    banner.appendChild(copy);
    var close = document.createElement("button");
    close.type = "button";
    close.className = "vt-install-close";
    close.setAttribute("aria-label", "Dismiss install prompt");
    close.textContent = "×";
    close.addEventListener("click", function () { remember(); remove(); });
    banner.appendChild(close);
    document.body.appendChild(banner);
  }

  window.addEventListener("beforeinstallprompt", function (event) {
    event.preventDefault();
    deferred = event;
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { show(false); }, { once: true });
    else show(false);
  });
  window.addEventListener("appinstalled", function () {
    installed = true;
    deferred = null;
    remember();
    remove();
  });

  function ready() {
    if (isIOS()) show(true);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", ready);
  else ready();

  if ("serviceWorker" in navigator && window.isSecureContext) {
    var register = function () {
      navigator.serviceWorker.register(new URL("sw.js", base).href, { scope: base.pathname, updateViaCache: "none" })
        .catch(function (err) { console.warn("[ViralTray] App installation is unavailable.", err); });
    };
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
  }
})();
