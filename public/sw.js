const STATIC_CACHE = "meetuplex-static-v3";
const PAGE_CACHE = "meetuplex-pages-v3";
const API_CACHE = "meetuplex-api-v3";
const ALL_CACHES = [STATIC_CACHE, PAGE_CACHE, API_CACHE];
const MAX_PAGE_ENTRIES = 80;
const MAX_API_ENTRIES = 40;

const OFFLINE_DB_NAME = "meetup-offline-db";
const OFFLINE_STORE = "mutation_queue";

const PRECACHE_URLS = [
  "/",
  "/offline",
  "/Logo.png",
  "/pwa/icon-192x192.png",
  "/pwa/icon-512x512.png",
  "/manifest.webmanifest",
];

async function trimCache(cacheName, maxEntries) {
  try {
    const cache = await caches.open(cacheName);
    const keys = await cache.keys();
    if (keys.length > maxEntries) {
      const toDelete = keys.slice(0, keys.length - maxEntries);
      await Promise.all(toDelete.map((k) => cache.delete(k)));
    }
  } catch {
    // ignore trim errors
  }
}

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

  // Never cache auth, cron, or offline route-list endpoints
  if (
    url.pathname.startsWith("/api/auth") ||
    url.pathname.startsWith("/api/cron") ||
    url.pathname.startsWith("/api/offline")
  ) {
    return;
  }

  // 1. Static Next.js chunks, fonts, and public icons/images -> Cache First + revalidate
  if (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/pwa/") ||
    url.pathname === "/Logo.png" ||
    url.pathname === "/icon.png" ||
    /\.(?:js|css|woff2?|png|jpg|jpeg|webp|avif|svg|ico)$/i.test(url.pathname)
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
            event.waitUntil(trimCache(API_CACHE, MAX_API_ENTRIES));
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
          event.waitUntil(trimCache(PAGE_CACHE, MAX_PAGE_ENTRIES));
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

// ==========================================
// True Closed-Tab Background Sync Helpers
// ==========================================

function openSwOfflineDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(OFFLINE_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(OFFLINE_STORE)) {
        db.createObjectStore(OFFLINE_STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function runSwClosedTabSync() {
  let db;
  try {
    db = await openSwOfflineDb();
    const items = await new Promise((resolve, reject) => {
      const tx = db.transaction(OFFLINE_STORE, "readonly");
      const req = tx.objectStore(OFFLINE_STORE).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });

    items.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));

    for (const item of items) {
      if (item.conflict) continue; // Needs user choice when app opens

      try {
        const res = await fetch("/api/offline/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            type: item.type,
            eventId: item.eventId,
            payload: item.payload,
            baseUpdatedAt: item.baseUpdatedAt,
            force: Boolean(item.force),
          }),
        });

        const data = await res.json().catch(() => null);
        if (res.ok && data && data.ok === true) {
          // Confirmed synced — safe to delete from IndexedDB
          await new Promise((resolve, reject) => {
            const tx = db.transaction(OFFLINE_STORE, "readwrite");
            tx.objectStore(OFFLINE_STORE).delete(item.id);
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
          });
        } else if (res.status === 409 && data && data.conflict) {
          // Mark conflict safely without deleting
          await new Promise((resolve, reject) => {
            const tx = db.transaction(OFFLINE_STORE, "readwrite");
            tx.objectStore(OFFLINE_STORE).put({
              ...item,
              conflict: true,
              attempts: (item.attempts || 0) + 1,
              lastError:
                data.error || "Modified by another user while offline.",
            });
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
          });
        } else if (res.status === 401 || res.status >= 500) {
          break;
        }
      } catch {
        break;
      }
    }
  } finally {
    if (db) db.close();
  }
}

// Background Sync trigger when connectivity resumes (works with open OR closed tabs)
self.addEventListener("sync", (event) => {
  if (event.tag === "meetup-offline-sync") {
    event.waitUntil(
      self.clients
        .matchAll({ type: "window", includeUncontrolled: true })
        .then(async (clients) => {
          if (clients.length > 0) {
            for (const client of clients) {
              client.postMessage({ type: "MEETUP_TRIGGER_SYNC" });
            }
          } else {
            await runSwClosedTabSync();
          }
        }),
    );
  }
});

// Proactive whole-webapp offline caching & sign-out cache invalidation
self.addEventListener("message", (event) => {
  if (event.data?.type === "MEETUP_CLEAR_USER_CACHES") {
    event.waitUntil(
      Promise.all([caches.delete(PAGE_CACHE), caches.delete(API_CACHE)]),
    );
    return;
  }

  if (
    event.data?.type === "MEETUP_PREFETCH_ROUTES" &&
    Array.isArray(event.data.urls)
  ) {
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
        await trimCache(PAGE_CACHE, MAX_PAGE_ENTRIES);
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
