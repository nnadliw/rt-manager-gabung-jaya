"use strict";
// Bump CACHE for every release that changes a shell asset.
const CACHE_PREFIX = "rt-manager-static-";
const CACHE = CACHE_PREFIX + "v1.2.0";
const ASSETS = [
  "/index.html",
  "/app.css",
  "/mobile.css",
  "/experience.css",
  "/google-login.js",
  "/views.js",
  "/core.js",
  "/qr.js",
  "/demo.js",
  "/documents.js",
  "/app.js",
  "/pwa.js",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/maskable-512.png",
  "/icons/apple-touch-icon.png",
];
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) =>
        cache.addAll(
          ASSETS.map((url) => new Request(url, { cache: "reload" })),
        ),
      ),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE)
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});
self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
});
self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  // Never intercept API, uploads, account responses, or external requests.
  if (
    req.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/")
  )
    return;
  const navigation =
    req.mode === "navigate" &&
    (url.pathname === "/" || url.pathname === "/index.html");
  if (!navigation && (!ASSETS.includes(url.pathname) || url.search)) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const key = navigation ? "/index.html" : url.pathname;
      const stored = await cache.match(key);
      if (stored) return stored;
      // Only the explicit static allowlist can enter Cache Storage.
      const response = await fetch(key, { cache: "no-cache" });
      if (response.ok && response.type !== "opaque")
        await cache.put(key, response.clone());
      return response;
    })(),
  );
});
