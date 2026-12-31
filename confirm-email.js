/* ViralTray — shared email confirmation helpers */
(function () {
  "use strict";
  var KEY = "viraltray-confirm-pending-v1";
  var memory = null;

  function stored() {
    try {
      var v = JSON.parse(localStorage.getItem(KEY) || "null");
      if (v && typeof v === "object") return v;
    } catch (e) {}
    return memory;
  }
  function save(v) {
    memory = v;
    try {
      if (v) localStorage.setItem(KEY, JSON.stringify(v));
      else localStorage.removeItem(KEY);
    } catch (e) {}
  }
  function clean(email) { return String(email || "").trim().toLowerCase(); }
  function valid(email) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email); }

  function remember(email, startCooldown) {
    email = clean(email);
    var prev = stored();
    var until = prev && prev.email === email ? Number(prev.until || 0) : 0;
    if (startCooldown) until = Date.now() + 60000;
    save({ email: email, until: until });
  }

  function clear(email) {
    var prev = stored();
    if (prev && (!email || prev.email === clean(email))) save(null);
  }

  function isRateLimit(err) {
    if (!err) return false;
    var code = String(err.code || "");
    var msg = String(err.message || "");
    return err.status === 429 || code === "over_email_send_rate_limit" ||
      code === "over_request_rate_limit" ||
      /rate.?limit|too many|only request this after|security purposes/i.test(msg + " " + code);
  }

  // Wire a resend form. markup is defined by each page.
  function bindResend(prefix, fixedEmail) {
    var $ = function (name) { return document.getElementById(prefix + name); };
    var form = $("Form"), button = $("Resend"), input = $("Input"),
        status = $("Status"), errorBox = $("Error"), countdown = $("Countdown");
    var email = clean(fixedEmail), busy = false, timer = 0;

    if (input) input.value = email;

    function activeEmail() { return input ? clean(input.value) : email; }
    function remaining() {
      var v = stored(), e = activeEmail();
      if (!v || !e || v.email !== e) return 0;
      return Math.max(0, Math.ceil((Number(v.until || 0) - Date.now()) / 1000));
    }
    function tick() {
      var left = remaining();
      button.disabled = busy || left > 0;
      button.textContent = busy ? "Sending…" : "Resend email";
      countdown.textContent = left > 0 ? "You can resend the email in " + left + "s." : "";
    }
    function refresh(nextEmail) {
      if (typeof nextEmail === "string") {
        email = clean(nextEmail);
        if (input) input.value = email;
      }
      status.textContent = "";
      errorBox.textContent = "";
      tick();
      if (!timer) timer = setInterval(tick, 250);
    }

    async function submit(e) {
      if (e) e.preventDefault();
      if (busy || remaining() > 0) return;
      status.textContent = "";
      errorBox.textContent = "";
      var target = activeEmail();
      if (!valid(target)) {
        errorBox.textContent = "Enter a valid email like you@domain.com";
        if (input) input.focus();
        return;
      }
      var db = window.ViralTrayDB;
      if (!db || !db.client) {
        errorBox.textContent = "The sign-in service could not load. Check your connection and try again.";
        return;
      }
      busy = true;
      tick();
      try {
        var res = await db.client.auth.resend({
          type: "signup",
          email: target,
          options: { emailRedirectTo: db.confirmationRedirect() }
        });
        if (res.error) {
          if (isRateLimit(res.error)) {
            remember(target, true);
            errorBox.textContent = "Too many emails have been requested. Please wait a while before trying again. If an email already arrived, check your inbox and spam folder.";
          } else {
            errorBox.textContent = "We couldn't send the email right now. Please check your connection and try again.";
          }
        } else {
          remember(target, true);
          status.textContent = "If this address needs confirmation, a new link is on its way. Check your inbox and spam folder.";
        }
      } catch (err) {
        errorBox.textContent = "Network error. Please check your connection and try again.";
      } finally {
        busy = false;
        tick();
      }
    }

    form.addEventListener("submit", submit);
    if (input) input.addEventListener("input", function () {
      status.textContent = "";
      errorBox.textContent = "";
      tick();
    });
    window.addEventListener("storage", function (e) { if (e.key === KEY) tick(); });
    refresh();
    return { refresh: refresh };
  }

  async function ensureProfile(user) {
    var db = window.ViralTrayDB;
    if (!db || !db.client || !user) return null;
    try {
      var res = await db.client.from("profiles").select("*").eq("id", user.id).maybeSingle();
      if (res.error) return null;
      if (res.data) return res.data;
      var saved = await db.saveProfile(user.id, { email: user.email || "" });
      if (saved && saved.error) return null;
      return await db.loadProfile(user.id);
    } catch (e) { return null; }
  }

  window.ViralTrayConfirm = {
    stored: stored,
    remember: remember,
    clear: clear,
    bindResend: bindResend,
    isRateLimit: isRateLimit,
    ensureProfile: ensureProfile
  };
})();
