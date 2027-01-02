/* ViralTray service worker — static shell only */
var CACHE_PREFIX = "viraltray-shell-";
var CACHE = CACHE_PREFIX + "2027-01-02-admin-chat-attachments-v22";
var SCOPE = new URL(self.registration.scope);
var ASSETS = [
  "auth-gate.js",
  "require-login.js",
  "loading-screen.css",
  "loading-screen.js",
  "logged-in-cta.js",
  "completion.css",
  "completion.js",
  "supabase-client.js",
  "confirm-email.js",
  "onboarding-route.js",
  "niches.js",
  "onboarding.js",
  "pwa.js",
  "i18n-dict.js",
  "i18n.js",
  "manifest.webmanifest",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon-maskable-512.png",
  "icons/apple-touch-icon.png",
  "icons/favicon-32.png",
  "favicon.ico",
  "assets/logo/favicon.svg",
  "assets/logo/icon.svg",
  "assets/logo/wordmark.svg",
  "assets/logo/lockup.svg",
  "assets/logo/logo.css",
  "assets/logo/logo.js"
];
var PAGES = [
  "index.html", "login.html", "workspace.html", "canvas.html", "dashboard.html",
  "admin.html", "viraltray-progress.html", "confirmed.html", "onboarding.html"
];

function local(path) { return new URL(path, SCOPE).href; }

self.addEventListener("install", function (event) {
  event.waitUntil((async function () {
    var cache = await caches.open(CACHE);
    // Individual caching lets an unavailable optional asset avoid blocking installation.
    await Promise.all(ASSETS.concat(PAGES).map(async function (path) {
      try {
        var res = await fetch(new Request(local(path), { cache: "reload" }));
        if (cacheable(res)) await cache.put(local(path), res);
      } catch (e) {}
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", function (event) {
  event.waitUntil((async function () {
    var keys = await caches.keys();
    await Promise.all(keys.filter(function (key) {
      return key.indexOf(CACHE_PREFIX) === 0 && key !== CACHE;
    }).map(function (key) { return caches.delete(key); }));
    await self.clients.claim();
  })());
});

function cacheable(res) {
  return res && res.ok && res.type === "basic" && !res.redirected;
}

self.addEventListener("fetch", function (event) {
  var req = event.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  if (url.origin !== SCOPE.origin || url.pathname.indexOf(SCOPE.pathname) !== 0) return;
  if (req.headers.has("authorization")) return;

  var relative = url.pathname.slice(SCOPE.pathname.length);
  if (relative === "") relative = "index.html";
  var isPage = PAGES.indexOf(relative) >= 0;
  var isAsset = ASSETS.indexOf(relative) >= 0;
  if (!isPage && !isAsset) return;

  // OAuth and email-confirmation callbacks go directly to the network.
  var authParams = ["code", "access_token", "refresh_token", "token_hash", "token", "type", "error", "error_code", "error_description"];
  if (authParams.some(function (key) { return url.searchParams.has(key); })) return;

  event.respondWith((async function () {
    var cache = await caches.open(CACHE);
    try {
      var res = await fetch(req);
      if (cacheable(res)) {
        // Never store query strings; all supported shell files are static.
        var copy = res.clone();
        event.waitUntil(cache.put(local(relative), copy).catch(function () {}));
      }
      return res;
    } catch (e) {
      var cached = await cache.match(local(relative));
      if (cached) return cached;
      if (req.mode === "navigate") {
        return new Response(
          '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ViralTray — Offline</title></head><body style="background:#0A0A0B;color:#F4F4F5;font-family:system-ui,sans-serif;padding:32px"><h1>You’re offline</h1><p>Connect to the internet and reload ViralTray.</p></body></html>',
          { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } }
        );
      }
      return Response.error();
    }
  })());
});
