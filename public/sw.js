/* SmartSpend Service Worker: Offline App Shell, Background Sync & Web Push */

const CACHE_NAME = "smartspend-shell-v1";
const STATIC_ASSETS = [
  "/",
  "/history",
  "/analytics",
  "/settings",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
  "/icons/apple-touch-icon.png",
  "/icons/badge-72.png",
];

const IDB_NAME = "smartspend-offline-v1";
const IDB_VERSION = 1;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.allSettled(
        STATIC_ASSETS.map((url) =>
          cache.add(new Request(url, { credentials: "same-origin" })).catch(() => null)
        )
      );
    })
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never intercept API routes in SW cache — offline data is managed in IndexedDB
  if (url.pathname.startsWith("/api/")) return;

  // Static Next.js assets & icons: Cache-First
  if (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname === "/manifest.webmanifest"
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        });
      })
    );
    return;
  }

  // Page navigations & Next RSC requests: Network-First with cache fallback
  if (request.mode === "navigate" || request.headers.get("accept")?.includes("text/html")) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) return cached;
          const rootCached = await caches.match("/");
          if (rootCached) return rootCached;
          return new Response(
            "<!doctype html><html><body style='font-family:sans-serif;padding:24px;background:#090d16;color:#f8fafc'><h2>SmartSpend Offline</h2><p>App shell could not be loaded yet. Reconnect once to cache offline routes.</p></body></html>",
            { headers: { "Content-Type": "text/html; charset=utf-8" } }
          );
        })
    );
  }
});

// Background Sync handler: flushes pending IndexedDB mutations even if UI is closed
function openOfflineDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("expenses")) {
        db.createObjectStore("expenses", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("syncQueue")) {
        db.createObjectStore("syncQueue", { keyPath: "opId" });
      }
      if (!db.objectStoreNames.contains("meta")) {
        db.createObjectStore("meta", { keyPath: "key" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function getAllFromStore(db, storeName) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

function clearSyncedOps(db, opIds) {
  return new Promise((resolve, reject) => {
    if (!opIds.length) return resolve();
    const tx = db.transaction("syncQueue", "readwrite");
    const store = tx.objectStore("syncQueue");
    for (const id of opIds) {
      store.delete(id);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function flushOfflineSyncInWorker() {
  try {
    const db = await openOfflineDb();
    const ops = await getAllFromStore(db, "syncQueue");
    if (!ops.length) {
      db.close();
      return;
    }

    ops.sort((a, b) => (a.createdAtMs || 0) - (b.createdAtMs || 0));

    const res = await fetch("/api/sync", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ operations: ops }),
    });

    if (res.ok) {
      const data = await res.json();
      const ackIds = Array.isArray(data.acknowledgedOpIds) ? data.acknowledgedOpIds : [];
      await clearSyncedOps(db, ackIds);

      const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of clients) {
        client.postMessage({ type: "SMARTSPEND_SYNC_COMPLETED", syncedCount: ackIds.length });
      }
    }
    db.close();
  } catch (err) {
    // Keep queued operations intact for retry
    throw err;
  }
}

self.addEventListener("sync", (event) => {
  if (event.tag === "smartspend-sync") {
    event.waitUntil(flushOfflineSyncInWorker());
  }
});

self.addEventListener("push", (event) => {
  let payload = {
    title: "SmartSpend Alert",
    body: "You have a new budget notification.",
    url: "/",
    tag: "smartspend-alert",
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-72.png",
      tag: payload.tag || "smartspend-alert",
      renotify: false,
      data: { url: payload.url || "/" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || "/";

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ("focus" in client) {
          client.focus();
          if ("navigate" in client && !client.url.endsWith(targetUrl)) {
            client.navigate(targetUrl).catch(() => null);
          }
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});

self.addEventListener("message", (event) => {
  if (!event.data) return;
  if (event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  } else if (event.data.type === "SHOW_LOCAL_NOTIFICATION" && event.data.payload) {
    const p = event.data.payload;
    event.waitUntil(
      self.registration.showNotification(p.title || "SmartSpend", {
        body: p.body || "",
        icon: "/icons/icon-192.png",
        badge: "/icons/badge-72.png",
        tag: p.tag || "smartspend-local",
        data: { url: p.url || "/" },
      })
    );
  }
});
