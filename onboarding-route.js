/* ViralTray — shared onboarding routing */
(function () {
  "use strict";
  var VT = window.ViralTrayDB;
  if (!VT || !VT.client) return;

  function needs(row) {
    if (row && row.suspended) return false;
    // Fail open if an older profile schema is returned.
    if (row && !Object.prototype.hasOwnProperty.call(row, "onboarding_completed_at")) return false;
    if (!row) return true;
    return !row.onboarding_completed_at && row.onboarding_completed !== true;
  }

  function recovery() {
    var p = VT.initialAuthParams;
    return !!p && p.get("type") === "recovery";
  }

  async function check(user) {
    if (!user || recovery()) return { redirect: false, row: null, error: null };
    try {
      var res = await VT.client.from("profiles").select("*").eq("id", user.id).maybeSingle();
      if (res.error) return { redirect: false, row: null, error: res.error };
      return { redirect: needs(res.data), row: res.data || null, error: null };
    } catch (e) {
      return { redirect: false, row: null, error: e };
    }
  }

  async function redirectIfNeeded(user) {
    var result = await check(user);
    if (result.redirect) location.replace("./onboarding.html");
    return result.redirect;
  }

  function generationKey(id) { return "viraltray-first-tray-" + id; }
  function getGeneration(id) {
    try { return JSON.parse(localStorage.getItem(generationKey(id)) || "null"); } catch (e) { return null; }
  }
  function setGeneration(id, state) {
    try {
      if (!state) localStorage.removeItem(generationKey(id));
      else localStorage.setItem(generationKey(id), JSON.stringify({ state: state, started: state === "running" ? Date.now() : ((getGeneration(id) || {}).started || Date.now()) }));
    } catch (e) {}
  }

  window.ViralTrayOnboarding = {
    needs: needs, check: check, redirectIfNeeded: redirectIfNeeded,
    getGeneration: getGeneration, setGeneration: setGeneration
  };

  var page = location.pathname.split("/").pop();
  var p = VT.initialAuthParams;
  var callback = !!p && (p.has("access_token") || p.has("code"));
  var auto = page === "dashboard.html" || page === "canvas.html" ||
    ((page === "index.html" || page === "") && callback);
  if (!auto || recovery()) return;
  if (page === "canvas.html" && new URLSearchParams(location.search).get("demo") === "1") return;

  VT.getSession().then(function (session) {
    if (session && session.user) return redirectIfNeeded(session.user);
  }).catch(function () {});
})();
