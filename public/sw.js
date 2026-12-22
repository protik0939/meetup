const STATIC_CACHE = "meetup-static-v2";
const PAGE_CACHE = "meetup-pages-v2";
const API_CACHE = "meetup-api-v2";
const ALL_CACHES = [STATIC_CACHE, PAGE_CACHE, API_CACHE];

const PRECACHE_URLS = [
  "/",
  "/offline",
  "/Logo.png",
  "/pwa/icon-192x192.png",
  "/pwa/icon-512x512.png",
  "/manifest.webmanifest",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) =>
        Promise.allSettled(
          PRECACHE_URLS.map((url) =>
            cache.add(new Request(url, { cache: "reload" })),
          ),
        ),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => !ALL_CACHES.includes(k))
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never cache auth or cron endpoints
  if (
    url.pathname.startsWith("/api/auth") ||
    url.pathname.startsWith("/api/cron")
  ) {
    return;
  }

  // 1. Static Next.js chunks, fonts, and public icons/images -> Cache First + revalidate
  if (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/pwa/") ||
    url.pathname === "/Logo.png" ||
    url.pathname === "/icon.png" ||
    /\.(?:js|css|woff2?|png|jpg|jpeg|webp|svg|ico)$/i.test(url.pathname)
  ) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const networkFetch = fetch(request)
          .then((res) => {
            if (res && res.ok) {
              cache.put(request, res.clone()).catch(() => undefined);
            }
            return res;
          })
          .catch(() => null);

        if (cached) {
          event.waitUntil(networkFetch);
          return cached;
        }
        const fresh = await networkFetch;
        return fresh || new Response("", { status: 504 });
      }),
    );
    return;
  }

  // 2. Read-only API calls -> Network First, fallback to cached JSON
  if (url.pathname.startsWith("/api/")) {
    event.respondWith(
      caches.open(API_CACHE).then(async (cache) => {
        try {
          const fresh = await fetch(request);
          if (fresh && fresh.ok) {
            cache.put(request, fresh.clone()).catch(() => undefined);
          }
          return fresh;
        } catch {
          const cached = await cache.match(request);
          if (cached) return cached;
          return new Response(
            JSON.stringify({ offline: true, error: "Offline mode" }),
            {
              status: 503,
              headers: { "Content-Type": "application/json" },
            },
          );
        }
      }),
    );
    return;
  }

  // 3. Page navigations & Next.js RSC data -> Network First, fallback to cached page or /offline
  event.respondWith(
    caches.open(PAGE_CACHE).then(async (cache) => {
      try {
        const fresh = await fetch(request);
        if (fresh && fresh.ok) {
          cache.put(request, fresh.clone()).catch(() => undefined);
        }
        return fresh;
      } catch {
        const cached = await cache.match(request);
        if (cached) return cached;

        if (request.mode === "navigate") {
          const offlineFallback = await caches.match("/offline");
          if (offlineFallback) return offlineFallback;
        }
        return new Response("Offline", { status: 503 });
      }
    }),
  );
});

// Background Sync trigger when connectivity resumes
self.addEventListener("sync", (event) => {
  if (event.tag === "meetup-offline-sync") {
    event.waitUntil(
      self.clients
        .matchAll({ type: "window", includeUncontrolled: true })
        .then((clients) => {
          for (const client of clients) {
            client.postMessage({ type: "MEETUP_TRIGGER_SYNC" });
          }
        }),
    );
  }
});

// Proactive whole-webapp offline caching triggered while user is online
self.addEventListener("message", (event) => {
  if (event.data?.type === "MEETUP_PREFETCH_ROUTES" && Array.isArray(event.data.urls)) {
    const urls = event.data.urls.filter(
      (u) => typeof u === "string" && u.startsWith("/"),
    );

    const notifyClients = async (payload) => {
      const clients = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      for (const client of clients) {
        client.postMessage(payload);
      }
    };

    event.waitUntil(
      caches.open(PAGE_CACHE).then(async (cache) => {
        const total = urls.length;
        let completed = 0;
        await notifyClients({
          type: "MEETUP_PREFETCH_PROGRESS",
          completed: 0,
          total,
          done: false,
        });

        const batchSize = 3;
        for (let i = 0; i < urls.length; i += batchSize) {
          const batch = urls.slice(i, i + batchSize);
          await Promise.allSettled(
            batch.map(async (url) => {
              try {
                const req = new Request(url, {
                  method: "GET",
                  credentials: "include",
                });
                const res = await fetch(req);
                if (res && res.ok) {
                  await cache.put(req, res.clone());
                }
              } catch {
                // Ignore individual route prefetch errors
              } finally {
                completed += 1;
              }
            }),
          );
          await notifyClients({
            type: "MEETUP_PREFETCH_PROGRESS",
            completed,
            total,
            done: completed >= total,
          });
        }
      }),
    );
  }
});

// ==========================================
// Web Push Notifications
// ==========================================

self.addEventListener("push", (event) => {
  if (!event.data) return;

  let data = {
    title: "Meetuplex Notification",
    body: "You have a new update in Meetuplex.",
    url: "/dashboard",
    icon: "/Logo.png",
    badge: "/Logo.png",
    tag: "meetup-notification",
  };

  try {
    const parsed = event.data.json();
    data = { ...data, ...parsed };
  } catch {
    data.body = event.data.text();
  }

  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: data.icon || "/Logo.png",
      badge: data.badge || "/Logo.png",
      ...(data.image ? { image: data.image } : {}),
      tag: data.tag || "meetup-notification",
      data: { url: data.url || "/dashboard" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = event.notification?.data?.url || "/dashboard";

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if ("focus" in client) {
            client.navigate(targetUrl).catch(() => undefined);
            return client.focus();
          }
        }
        return self.clients.openWindow(targetUrl);
      }),
  );
});
