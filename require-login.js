/* ViralTray — require a signed-in session on private app pages */
(function () {
  "use strict";
  var root = document.documentElement;
  var KEY = "sb-pxgnntwyxljkbicybdhc-auth-token";
  var redirecting = false;
  var started = false;
  var verifiedUser = null;
  var checkId = 0;

  function hide() {
    root.setAttribute("data-vt-auth", "pending");
    if (document.body) document.body.inert = true;
  }
  function show() {
    if (redirecting) return;
    root.removeAttribute("data-vt-auth");
    if (document.body) document.body.inert = false;
  }
  function valid(s) {
    return !!(s && s.access_token && s.user && s.user.id && !s.user.is_anonymous);
  }
  function stored() {
    try { return localStorage.getItem(KEY); } catch (e) { return null; }
  }
  function redirect() {
    hide();
    if (redirecting) return;
    redirecting = true;
    var target = location;
    try {
      if (window !== window.top && window.top.location.origin === location.origin &&
          /^\/ViralTray\/(workspace|canvas|dashboard|onboarding|admin)\.html$/.test(window.top.location.pathname)) {
        target = window.top.location;
      }
    } catch (e) {}
    var login = "/ViralTray/login.html?next=" + encodeURIComponent(target.pathname + target.search);
    target.replace(login);
  }

  hide();
  try { localStorage.removeItem("viraltray-demo-mode"); } catch (e) {}

  var query = new URLSearchParams(location.search);
  var hash = new URLSearchParams(location.hash.replace(/^#/, ""));
  var callback = ["code", "access_token"].some(function (k) { return query.has(k) || hash.has(k); });
  if (!stored() && !callback) redirect();

  async function check() {
    if (redirecting) return;
    var id = ++checkId;
    var VT = window.ViralTrayDB;
    if (!VT || !VT.client) { redirect(); return; }
    var timer;
    try {
      var result = await Promise.race([
        VT.client.auth.getSession(),
        new Promise(function (resolve) { timer = setTimeout(function () { resolve(null); }, 15000); })
      ]);
      if (redirecting || id !== checkId) return;
      var session = result && result.data && result.data.session;
      if (!session || !valid(session)) { redirect(); return; }
      if (verifiedUser && verifiedUser !== session.user.id) {
        hide();
        location.reload();
        return;
      }
      verifiedUser = session.user.id;
      show();
    } catch (e) {
      if (id === checkId) redirect();
    } finally {
      clearTimeout(timer);
    }
  }

  var signOutTimer = null;
  function signedOut() {
    hide();
    checkId++;
    if (signOutTimer) return;
    // Let the page's own sign-out handler finish clearing its local account data.
    signOutTimer = setTimeout(redirect, 50);
  }

  function start() {
    if (started || redirecting) return;
    started = true;
    var VT = window.ViralTrayDB;
    if (!VT || !VT.client) { redirect(); return; }
    VT.client.auth.onAuthStateChange(function (event, session) {
      if (event === "SIGNED_OUT") signedOut();
      else if (verifiedUser && session && session.user && session.user.id !== verifiedUser) {
        hide();
        setTimeout(function () { location.reload(); }, 0);
      }
    });
    check();
  }

  window.ViralTrayRequireLogin = { redirect: redirect, hide: hide, signedOut: signedOut, start: start };

  document.addEventListener("DOMContentLoaded", function () {
    if (root.hasAttribute("data-vt-auth")) hide();
    start();
  });
  window.addEventListener("storage", function (e) {
    if (e.key !== KEY && e.key !== null) return;
    if (!stored()) redirect();
    else if (started) check();
  });
  window.addEventListener("pageshow", function (e) {
    if (!e.persisted) return;
    hide();
    if (redirecting) { location.reload(); return; }
    check();
  });
  window.addEventListener("focus", function () {
    if (verifiedUser && !stored()) redirect();
  });
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible" && verifiedUser && !stored()) redirect();
  });
})();
