const BUILD_HASH = "c7cd02de";
const CACHE_NAME = "toner-shell-v19-c7cd02de";
const COVER_CACHE_NAME = "toner-cover-cache-v1";
const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./publishers.json",
  "./assets/tokens-layout.css?v=c7cd02de",
  "./assets/cards-reader.css?v=c7cd02de",
  "./assets/timeline.css?v=c7cd02de",
  "./js/state-data.js?v=c7cd02de",
  "./js/media-cover.js?v=c7cd02de",
  "./js/views-render.js?v=c7cd02de",
  "./js/notifications.js?v=c7cd02de",
  "./js/interactions.js?v=c7cd02de",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(
          SHELL_ASSETS.map((asset) =>
            fetch(new Request(asset, { cache: "no-cache" })).then((res) => {
              if (res && res.ok) {
                return cache.put(asset, res);
              }
              return undefined;
            })
          )
        )
      )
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
      .then(() => self.clients.matchAll({ type: "window", includeUncontrolled: true }))
      .then((clients) => {
        for (const client of clients) {
          client.postMessage({ type: "TONER_SW_UPDATED", version: CACHE_NAME });
        }
      })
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

  // 新聞 JSON 與導覽頁面維持網路優先；靜態殼層僅在符合當前建置雜湊時走 Cache-First，其餘一律 Network-First 避免舊版殘留
  const isNav = req.mode === "navigate";
  const isRegistryJson = /\/publishers\.json$/i.test(url.pathname);
  const isShellStatic = /\.(?:css|js|png|svg|ico|webmanifest)$/i.test(url.pathname) && !/\/sw\.js$/i.test(url.pathname);

  if (!isNav && !isShellStatic && !isRegistryJson) return;

  if (isShellStatic) {
    const reqVer = url.searchParams.get("v") || "";
    const isExactBuildAsset = Boolean(BUILD_HASH && BUILD_HASH !== "dev" && reqVer === BUILD_HASH);

    if (isExactBuildAsset) {
      event.respondWith(
        caches.open(CACHE_NAME).then((cache) =>
          cache.match(req).then((cached) => {
            if (cached) return cached;
            return fetch(req).then((res) => {
              if (res && res.ok) {
                cache.put(req, res.clone()).catch(() => {});
              }
              return res;
            });
          })
        )
      );
      return;
    }

    event.respondWith(
      fetch(new Request(req, { cache: "no-cache" }))
        .then((res) => {
          if (res && res.ok) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.open(CACHE_NAME).then((cache) => cache.match(req)))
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

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const rawTarget = event.notification?.data?.url || "./";
  let targetUrl = new URL("./", self.registration.scope).toString();
  try {
    const parsed = new URL(rawTarget, self.registration.scope);
    if (parsed.origin === self.location.origin) {
      targetUrl = parsed.toString();
    }
  } catch {}

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.startsWith(self.registration.scope) && "focus" in client) {
          client.postMessage({ type: "TONER_NAVIGATE", url: targetUrl });
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});

self.addEventListener("periodicsync", (event) => {
  if (event.tag !== "toner-digest-check") return;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        client.postMessage({ type: "TONER_CHECK_NOTIFICATIONS" });
      }
    })
  );
});
