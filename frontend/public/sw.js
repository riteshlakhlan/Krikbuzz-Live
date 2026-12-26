/* Krikbuzz Live service worker
   - App-shell navigation fallback (offline shell)
   - Runtime caching of GET API responses so the scorecard works offline
   - Push event handling for wicket notifications
   - Precached build assets injected by the vite plugin (PRECACHE_ASSETS)
*/

const CACHE = "krikbuzz-v1";
const API_CACHE = "krikbuzz-api-v1";

// Assets emitted by the production build (injected at build time).
const PRECACHE = [
  "/",
  /* __PRECACHE_ASSETS__ */
  "/manifest.json",
  "/icon.svg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      // Cache individually so one missing file doesn't fail the whole install.
      await Promise.all(
        PRECACHE.map((url) =>
          cache.add(url).catch((e) => console.warn("precache failed:", url, e.message))
        )
      );
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((k) => k !== CACHE && k !== API_CACHE).map((k) => caches.delete(k))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // API GET requests: network-first, cache successful responses, fall back to cache offline.
  if (url.pathname.startsWith("/api/")) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            caches.open(API_CACHE).then((cache) => cache.put(request, response.clone()));
          }
          return response;
        })
        .catch(() =>
          caches.match(request).then((cached) => cached || Response.error())
        )
    );
    return;
  }

  // Same-origin static/app-shell assets: cache-first, network update.
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const network = fetch(request)
          .then((response) => {
            if (response && response.ok && response.type === "basic") {
              caches.open(CACHE).then((cache) => cache.put(request, response.clone()));
            }
            return response;
          })
          .catch(() => cached);
        return cached || network;
      })
    );
  }
});

self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { body: event.data ? event.data.text() : "New update" };
  }

  const title = data.title || "Krikbuzz Live";
  const options = {
    body: data.body || "A wicket has fallen.",
    icon: "/icon.svg",
    badge: "/icon.svg",
    data: data.data || { url: "/" },
    tag: data.tag || "wicket",
    renotify: Boolean(data.renotify),
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.waitUntil(
    (async () => {
      const url = (event.notification.data && event.notification.data.url) || "/";
      const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of clients) {
        if (client.url.includes(self.location.origin)) {
          await client.focus();
          if (client.navigate) client.navigate(url);
          return;
        }
      }
      await self.clients.openWindow(url);
    })()
  );
});