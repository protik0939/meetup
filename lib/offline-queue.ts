"use client";

export type OfflineActionType =
  | "rsvp.update"
  | "profile.update"
  | "event.update"
  | "task.create"
  | "task.update"
  | "task.delete"
  | "shopping.create"
  | "shopping.update"
  | "shopping.delete"
  | "poll.create"
  | "poll.vote"
  | "announcement.create"
  | "announcement.read"
  | "announcement.delete"
  | "payment.submit"
  | "expense.create"
  | "expense.delete"
  | "chat.send";

export interface QueuedOfflineMutation {
  id: string;
  type: OfflineActionType;
  eventId?: string;
  payload: unknown;
  label: string;
  baseUpdatedAt?: string;
  conflict?: boolean;
  force?: boolean;
  createdAt: number;
  attempts: number;
  lastError?: string | null;
}

export interface SyncProgressUpdate {
  completed: number;
  total: number;
  currentLabel: string;
}

const DB_NAME = "meetup-offline-db";
const DB_VERSION = 1;
const STORE_NAME = "mutation_queue";

let activeSyncPromise: Promise<{
  synced: number;
  failed: number;
  conflicts: number;
}> | null = null;

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !("indexedDB" in window)) {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Failed to open DB"));
  });
}

function notifyQueueChanged() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("meetup-queue-changed"));
  }
}

async function putQueuedAction(item: QueuedOfflineMutation): Promise<void> {
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  notifyQueueChanged();
}

export async function enqueueOfflineAction(input: {
  type: OfflineActionType;
  eventId?: string;
  payload: unknown;
  label: string;
  baseUpdatedAt?: string;
}): Promise<QueuedOfflineMutation> {
  const item: QueuedOfflineMutation = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    type: input.type,
    eventId: input.eventId,
    payload: input.payload,
    label: input.label,
    baseUpdatedAt: input.baseUpdatedAt,
    conflict: false,
    force: false,
    createdAt: Date.now(),
    attempts: 0,
    lastError: null,
  };

  await putQueuedAction(item);

  // Register Background Sync API tag (supported for closed-tab sync too)
  if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
    try {
      const reg = await navigator.serviceWorker.ready;
      const syncManager = (
        reg as ServiceWorkerRegistration & {
          sync?: { register: (tag: string) => Promise<void> };
        }
      ).sync;
      if (syncManager) {
        await syncManager.register("meetup-offline-sync");
      }
    } catch {
      // Fallback: online event listener in PwaProvider will sync automatically
    }
  }

  return item;
}

export async function getQueuedActions(): Promise<QueuedOfflineMutation[]> {
  try {
    const db = await openOfflineDb();
    const items = await new Promise<QueuedOfflineMutation[]>(
      (resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const req = tx.objectStore(STORE_NAME).getAll();
        req.onsuccess = () =>
          resolve((req.result as QueuedOfflineMutation[]) ?? []);
        req.onerror = () => reject(req.error);
      },
    );
    db.close();
    return items.sort((a, b) => a.createdAt - b.createdAt);
  } catch {
    return [];
  }
}

export async function removeQueuedAction(id: string): Promise<void> {
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  notifyQueueChanged();
}

/**
 * Purges user-specific page/API caches and IndexedDB mutation queue on sign-out
 * so private event data is never left behind on shared devices.
 */
export async function clearAllOfflineCachesAndQueue(): Promise<void> {
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    notifyQueueChanged();
  } catch {
    // ignore
  }

  if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
    try {
      const reg = await navigator.serviceWorker.ready;
      const worker = reg.active ?? navigator.serviceWorker.controller;
      worker?.postMessage({ type: "MEETUP_CLEAR_USER_CACHES" });
    } catch {
      // ignore
    }
  }

  if (typeof window !== "undefined" && "caches" in window) {
    try {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => k.includes("-pages-") || k.includes("-api-"))
          .map((k) => caches.delete(k)),
      );
    } catch {
      // ignore
    }
  }
}

/**
 * Force-syncs a single conflicted item (user chose "Overwrite Server").
 */
export async function forceSyncQueuedItem(
  id: string,
): Promise<{ ok: boolean; error?: string }> {
  const items = await getQueuedActions();
  const target = items.find((i) => i.id === id);
  if (!target) return { ok: false, error: "Item not found in queue." };

  try {
    const res = await fetch("/api/offline/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        type: target.type,
        eventId: target.eventId,
        payload: target.payload,
        baseUpdatedAt: target.baseUpdatedAt,
        force: true,
      }),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      error?: string;
    } | null;

    if (res.ok && data?.ok === true) {
      await removeQueuedAction(target.id);
      return { ok: true };
    }

    const errMessage = data?.error ?? `Server returned HTTP ${res.status}`;
    await putQueuedAction({
      ...target,
      attempts: (target.attempts ?? 0) + 1,
      lastError: errMessage,
    });
    return { ok: false, error: errMessage };
  } catch {
    return { ok: false, error: "Network error while force-syncing." };
  }
}

/**
 * Safely replays queued offline mutations in FIFO order.
 * Guarantees:
 * - Single-flight mutex prevents duplicate submissions.
 * - Browser data is ONLY removed after the server confirms `{ ok: true }`.
 * - Conflicts (HTTP 409) are flagged safely for user choice (Overwrite vs Keep Server).
 */
export async function syncOfflineQueue(
  onProgress?: (progress: SyncProgressUpdate) => void,
): Promise<{
  synced: number;
  failed: number;
  conflicts: number;
}> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return { synced: 0, failed: 0, conflicts: 0 };
  }

  if (activeSyncPromise) {
    return activeSyncPromise;
  }

  activeSyncPromise = (async () => {
    const allItems = await getQueuedActions();
    const runnable = allItems.filter((item) => !item.conflict);
    if (runnable.length === 0) {
      return {
        synced: 0,
        failed: 0,
        conflicts: allItems.filter((i) => i.conflict).length,
      };
    }

    const total = runnable.length;
    let synced = 0;
    let failed = 0;
    let conflicts = 0;
    let processed = 0;

    for (const item of runnable) {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        break;
      }

      onProgress?.({
        completed: processed,
        total,
        currentLabel: item.label,
      });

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

        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          conflict?: boolean;
          error?: string;
        } | null;

        if (res.ok && data?.ok === true) {
          // Confirmed persisted on server — safe to clear from browser IndexedDB
          await removeQueuedAction(item.id);
          synced += 1;
          processed += 1;
          onProgress?.({
            completed: processed,
            total,
            currentLabel: item.label,
          });
        } else if (res.status === 409 && data?.conflict) {
          // Conflict detected — preserve safely for user resolution
          await putQueuedAction({
            ...item,
            conflict: true,
            attempts: (item.attempts ?? 0) + 1,
            lastError:
              data.error ?? "Modified by another user while you were offline.",
          });
          conflicts += 1;
          processed += 1;
        } else {
          // NEVER delete unconfirmed data; preserve safely with error details for retry
          const errMessage =
            data?.error ??
            (res.status === 401
              ? "Please sign in to sync your offline changes."
              : `Server returned HTTP ${res.status}`);
          await putQueuedAction({
            ...item,
            attempts: (item.attempts ?? 0) + 1,
            lastError: errMessage,
          });
          failed += 1;
          if (res.status === 401 || res.status >= 500) {
            break;
          }
        }
      } catch {
        // Network interrupted mid-sync — keep item intact and pause until online again
        await putQueuedAction({
          ...item,
          attempts: (item.attempts ?? 0) + 1,
          lastError: "Connection interrupted. Waiting to retry.",
        });
        failed += 1;
        break;
      }
    }

    return { synced, failed, conflicts };
  })();

  try {
    return await activeSyncPromise;
  } finally {
    activeSyncPromise = null;
  }
}

export async function runOfflineCapableAction<
  T extends { ok: boolean; error?: string },
>(params: {
  onlineAction: () => Promise<T>;
  offline: {
    type: OfflineActionType;
    eventId?: string;
    payload: unknown;
    label: string;
    baseUpdatedAt?: string;
  };
}): Promise<{ ok: true; queuedOffline: boolean } | { ok: false; error: string }> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    await enqueueOfflineAction(params.offline);
    return { ok: true, queuedOffline: true };
  }

  try {
    const res = await params.onlineAction();
    if (!res.ok) {
      return { ok: false, error: res.error ?? "Action failed" };
    }
    return { ok: true, queuedOffline: false };
  } catch {
    // Network interrupted mid-request: queue safely in browser IndexedDB
    await enqueueOfflineAction(params.offline);
    return { ok: true, queuedOffline: true };
  }
}
