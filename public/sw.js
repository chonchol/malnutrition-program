const CACHE_NAME = "haefa-shell-v2";
const OFFLINE_PAGE = "/offline.html";
const OFFLINE_ASSETS = [
  "/manifest.webmanifest",
  "/icon-192.png",
  "/icon-512.png",
];
const APP_ROUTES = [
  "/",
  "/auth/login",
  "/patients/new",
  "/dashboard",
  "/dashboard/reports",
  "/dashboard/charts",
  "/dashboard/chat",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await cache.add(OFFLINE_PAGE);
      await Promise.all(
        OFFLINE_ASSETS.map(async (path) => {
          try {
            const request = new Request(new URL(path, self.location.origin), {
              credentials: "same-origin",
            });
            const response = await fetch(request);
            if (response.ok) await cache.put(request, response);
          } catch {
            // Offline assets are cached when they are next available online.
          }
        })
      );
      const assetUrls = new Set();
      await Promise.all(
        APP_ROUTES.map(async (path) => {
          try {
            const request = new Request(new URL(path, self.location.origin), {
              credentials: "same-origin",
            });
            const response = await fetch(request);
            if (
              response.ok &&
              response.headers.get("content-type")?.includes("text/html")
            ) {
              const markup = await response.clone().text();
              const assetPattern = /(?:src|href)=["']([^"']*\/_next\/static\/[^"']+)["']/g;
              let match;
              while ((match = assetPattern.exec(markup))) {
                assetUrls.add(new URL(match[1], self.location.origin).href);
              }
              await cache.put(request, response);
            }
          } catch {
            // A route that cannot be reached during install is cached when visited online.
          }
        })
      );
      await Promise.all(
        Array.from(assetUrls).map(async (url) => {
          try {
            const request = new Request(url, { credentials: "same-origin" });
            const response = await fetch(request);
            if (response.ok) await cache.put(request, response);
          } catch {
            // Missing build assets are fetched and cached when the route is next visited online.
          }
        })
      );
    })()
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith("haefa-shell-") && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (url.pathname.startsWith("/api/")) return;

  if (url.pathname === "/manifest.webmanifest") {
    event.respondWith(
      (async () => {
        const cached = await caches.match(request);
        if (cached) return cached;

        const response = await fetch(request);
        if (response.ok) {
          await caches.open(CACHE_NAME).then((cache) =>
            cache.put(request, response.clone())
          );
        }
        return response;
      })()
    );
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);
          if (response.ok && response.headers.get("content-type")?.includes("text/html")) {
            await caches.open(CACHE_NAME).then((cache) =>
              cache.put(request, response.clone())
            );
          }
          return response;
        } catch {
          return (
            (await caches.match(request)) ||
            (await caches.match(OFFLINE_PAGE))
          );
        }
      })()
    );
    return;
  }

  if (
    url.pathname.startsWith("/_next/static/") ||
    ["script", "style", "font", "image"].includes(request.destination)
  ) {
    event.respondWith(
      caches.match(request).then(async (cached) => {
        if (cached) return cached;
        const response = await fetch(request);
        if (response.ok) {
          await caches.open(CACHE_NAME).then((cache) =>
            cache.put(request, response.clone())
          );
        }
        return response;
      })
    );
  }
});
