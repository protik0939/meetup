"use client";

export type OfflineActionType =
  | "rsvp.update"
  | "profile.update"
  | "task.create"
  | "task.update"
  | "shopping.create"
  | "shopping.update"
  | "poll.vote"
  | "announcement.create"
  | "announcement.read"
  | "payment.submit"
  | "expense.create";

export interface QueuedOfflineMutation {
  id: string;
  type: OfflineActionType;
  eventId?: string;
  payload: unknown;
  label: string;
  createdAt: number;
}

const DB_NAME = "meetup-offline-db";
const DB_VERSION = 1;
const STORE_NAME = "mutation_queue";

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

export async function enqueueOfflineAction(input: {
  type: OfflineActionType;
  eventId?: string;
  payload: unknown;
  label: string;
}): Promise<QueuedOfflineMutation> {
  const item: QueuedOfflineMutation = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    type: input.type,
    eventId: input.eventId,
    payload: input.payload,
    label: input.label,
    createdAt: Date.now(),
  };

  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();

  // Register Background Sync API tag if supported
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

  notifyQueueChanged();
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

export async function syncOfflineQueue(): Promise<{
  synced: number;
  failed: number;
}> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return { synced: 0, failed: 0 };
  }

  const items = await getQueuedActions();
  if (items.length === 0) return { synced: 0, failed: 0 };

  let synced = 0;
  let failed = 0;

  for (const item of items) {
    try {
      const res = await fetch("/api/offline/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: item.type,
          eventId: item.eventId,
          payload: item.payload,
        }),
      });

      if (res.ok) {
        await removeQueuedAction(item.id);
        synced += 1;
      } else if (res.status >= 400 && res.status < 500 && res.status !== 401) {
        // Permanent validation/permission error — drop so queue doesn't block forever
        await removeQueuedAction(item.id);
        failed += 1;
      } else {
        failed += 1;
        break;
      }
    } catch {
      failed += 1;
      break;
    }
  }

  return { synced, failed };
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
    // Network interrupted mid-request: queue offline for automatic sync
    await enqueueOfflineAction(params.offline);
    return { ok: true, queuedOffline: true };
  }
}
