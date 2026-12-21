const CACHE_NAME = "toner-shell-v9";
const COVER_CACHE_NAME = "toner-cover-cache-v1";
const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./publishers.json",
  "./assets/tokens-layout.css",
  "./assets/cards-reader.css",
  "./assets/timeline.css",
  "./js/firebase-client.js",
  "./js/state-data.js",
  "./js/media-cover.js",
  "./js/views-render.js",
  "./js/interactions.js",
  "./apple-touch-icon.png",
  "./pwa-192x192.png",
  "./pwa-512x512.png",
  "./pwa-maskable-512x512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_ASSETS).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  const keep = new Set([CACHE_NAME, COVER_CACHE_NAME]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => !keep.has(key))
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);

  // 高頻／開源 Wikimedia 縮圖採 Cache-First，已有本地快取直接零延遲回傳
  if (url.hostname === "thumb.wikimedia.org" || url.hostname === "upload.wikimedia.org") {
    event.respondWith(
      caches.open(COVER_CACHE_NAME).then((cache) =>
        cache.match(req).then((cached) => {
          if (cached) return cached;
          return fetch(req)
            .then((res) => {
              if (res && res.ok) {
                cache.put(req, res.clone()).catch(() => {});
              }
              return res;
            })
            .catch(() => cached);
        })
      )
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  // 新聞 JSON 與導覽頁面維持網路優先，確保資料即時性；靜態殼層資源採 SWR 快取加速
  const isNav = req.mode === "navigate";
  const isRegistryJson = /\/publishers\.json$/i.test(url.pathname);
  const isShellStatic = /\.(?:css|js|png|svg|ico|webmanifest)$/i.test(url.pathname) && !/\/sw\.js$/i.test(url.pathname);

  if (!isNav && !isShellStatic && !isRegistryJson) return;

  if (isShellStatic) {
    event.respondWith(
      caches.match(req).then((cached) => {
        const netFetch = fetch(req)
          .then((res) => {
            if (res && res.ok) {
              const clone = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => {});
            }
            return res;
          })
          .catch(() => cached);
        return cached || netFetch;
      })
    );
    return;
  }

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => {});
        }
        return res;
      })
      .catch(() =>
        caches.match(req).then((cached) => {
          if (cached) return cached;
          if (isNav) return caches.match("./index.html");
          return undefined;
        })
      )
  );
});
