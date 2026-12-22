"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { formatDistanceToNow } from "date-fns";
import {
  AlertCircle,
  CheckCircle2,
  CloudDownload,
  CloudOff,
  ListChecks,
  Loader2,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import {
  forceSyncQueuedItem,
  getQueuedActions,
  removeQueuedAction,
  syncOfflineQueue,
  type QueuedOfflineMutation,
  type SyncProgressUpdate,
} from "@/lib/offline-queue";
import { Modal } from "@/components/ui/modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

interface CacheProgressState {
  active: boolean;
  completed: number;
  total: number;
  done: boolean;
}

interface PwaContextValue {
  isInstalled: boolean;
  isIos: boolean;
  canPromptInstall: boolean;
  isOnline: boolean;
  queuedCount: number;
  syncing: boolean;
  promptInstall: () => Promise<"accepted" | "dismissed" | "ios" | "unavailable">;
  triggerSync: () => Promise<void>;
}

const PwaContext = React.createContext<PwaContextValue>({
  isInstalled: false,
  isIos: false,
  canPromptInstall: false,
  isOnline: true,
  queuedCount: 0,
  syncing: false,
  promptInstall: async () => "unavailable",
  triggerSync: async () => undefined,
});

export function usePwa() {
  return React.useContext(PwaContext);
}

async function prefetchAppRoutesForOffline() {
  if (
    typeof window === "undefined" ||
    !navigator.onLine ||
    !("serviceWorker" in navigator)
  ) {
    return;
  }

  try {
    const reg = await navigator.serviceWorker.ready;
    const worker = reg.active ?? navigator.serviceWorker.controller;
    if (!worker) return;

    const res = await fetch("/api/offline/routes", {
      credentials: "include",
      cache: "no-store",
    });
    if (!res.ok) return;
    const data = (await res.json()) as { urls?: string[] };
    if (Array.isArray(data.urls) && data.urls.length > 0) {
      worker.postMessage({
        type: "MEETUP_PREFETCH_ROUTES",
        urls: data.urls,
      });
    }
  } catch {
    // Non-critical background prefetch
  }
}

export function PwaProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [deferredPrompt, setDeferredPrompt] =
    React.useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = React.useState(false);
  const [isIos, setIsIos] = React.useState(false);
  const [isOnline, setIsOnline] = React.useState(true);
  const [queuedItems, setQueuedItems] = React.useState<QueuedOfflineMutation[]>(
    [],
  );
  const [syncing, setSyncing] = React.useState(false);
  const [syncProgress, setSyncProgress] =
    React.useState<SyncProgressUpdate | null>(null);
  const [syncCompleteFlash, setSyncCompleteFlash] = React.useState(false);
  const [cacheProgress, setCacheProgress] = React.useState<CacheProgressState>({
    active: false,
    completed: 0,
    total: 0,
    done: false,
  });
  const [queueModalOpen, setQueueModalOpen] = React.useState(false);
  const [resolvingId, setResolvingId] = React.useState<string | null>(null);

  const cacheHideTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const syncHideTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );

  const queuedCount = queuedItems.length;

  const refreshQueue = React.useCallback(async () => {
    const items = await getQueuedActions();
    setQueuedItems(items);
  }, []);

  const triggerSync = React.useCallback(async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    setSyncing(true);
    setSyncCompleteFlash(false);
    try {
      const { synced, failed, conflicts } = await syncOfflineQueue((progress) => {
        setSyncProgress(progress);
      });
      await refreshQueue();
      if (synced > 0) {
        setSyncCompleteFlash(true);
        if (syncHideTimerRef.current) clearTimeout(syncHideTimerRef.current);
        syncHideTimerRef.current = setTimeout(() => {
          setSyncCompleteFlash(false);
          setSyncProgress(null);
        }, 3500);
        toast.success(
          `Synced ${synced} offline ${synced === 1 ? "change" : "changes"} and cleared local queue!`,
        );
        router.refresh();
        void prefetchAppRoutesForOffline();
      }
      if (conflicts > 0) {
        setSyncProgress(null);
        toast.warning(
          `${conflicts} sync ${conflicts === 1 ? "conflict" : "conflicts"} detected. Open Queue to choose whether to keep server version or overwrite.`,
        );
      } else if (failed > 0 && synced === 0) {
        setSyncProgress(null);
        toast.error(
          "Some offline changes could not sync yet. Your data is safely kept in the queue.",
        );
      } else if (synced === 0) {
        setSyncProgress(null);
      }
    } finally {
      setSyncing(false);
    }
  }, [refreshQueue, router]);

  React.useEffect(() => {
    // 1. Register Service Worker globally for offline caching & push
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
        .then(() => {
          if (navigator.onLine) {
            void prefetchAppRoutesForOffline();
          }
        })
        .catch(() => undefined);
    }

    // 2. Detect installed PWA & iOS Safari
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone ===
        true;
    const ua = window.navigator.userAgent;
    const ios = /iPad|iPhone|iPod/.test(ua);

    let active = true;
    async function initState() {
      const items = await getQueuedActions();
      if (!active) return;
      setIsInstalled(standalone);
      setIsIos(ios);
      setIsOnline(navigator.onLine);
      setQueuedItems(items);
      if (navigator.onLine && items.length > 0) {
        void triggerSync();
      }
    }
    void initState();

    // 3. Capture install prompt
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      toast.success("Meetuplex installed on your device!");
    };

    // 4. Online / offline transitions & Service Worker progress messages
    const onOnline = () => {
      setIsOnline(true);
      toast.success("Back online — syncing saved offline changes...");
      void triggerSync();
      void prefetchAppRoutesForOffline();
    };
    const onOffline = () => {
      setIsOnline(false);
      toast.info(
        "You are offline. Changes are saved safely in your browser until you reconnect.",
      );
    };
    const onQueueChanged = () => {
      void refreshQueue();
    };
    const onSwMessage = (event: MessageEvent) => {
      if (event.data?.type === "MEETUP_TRIGGER_SYNC") {
        void triggerSync();
      } else if (event.data?.type === "MEETUP_PREFETCH_PROGRESS") {
        const completed = Number(event.data.completed ?? 0);
        const total = Number(event.data.total ?? 0);
        const done = Boolean(event.data.done);
        if (total > 0) {
          setCacheProgress({ active: true, completed, total, done });
          if (done) {
            if (cacheHideTimerRef.current) {
              clearTimeout(cacheHideTimerRef.current);
            }
            cacheHideTimerRef.current = setTimeout(() => {
              setCacheProgress((prev) => ({ ...prev, active: false }));
            }, 3500);
          }
        }
      }
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onAppInstalled);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    window.addEventListener("meetup-queue-changed", onQueueChanged);
    navigator.serviceWorker?.addEventListener("message", onSwMessage);

    return () => {
      active = false;
      if (cacheHideTimerRef.current) clearTimeout(cacheHideTimerRef.current);
      if (syncHideTimerRef.current) clearTimeout(syncHideTimerRef.current);
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onAppInstalled);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("meetup-queue-changed", onQueueChanged);
      navigator.serviceWorker?.removeEventListener("message", onSwMessage);
    };
  }, [refreshQueue, triggerSync]);

  const promptInstall = React.useCallback(async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setDeferredPrompt(null);
      }
      return choice.outcome;
    }
    if (isIos) return "ios";
    return "unavailable";
  }, [deferredPrompt, isIos]);

  async function handleDiscardItem(id: string) {
    await removeQueuedAction(id);
    toast.info("Kept server version and removed local item.");
  }

  async function handleForceOverwrite(id: string) {
    if (resolvingId) return;
    setResolvingId(id);
    const res = await forceSyncQueuedItem(id);
    setResolvingId(null);
    await refreshQueue();
    if (!res.ok) {
      toast.error(res.error ?? "Could not overwrite server record.");
      return;
    }
    toast.success("Overwrote server with your offline version!");
    router.refresh();
  }

  const showCornerWidget =
    isOnline &&
    (syncing ||
      syncCompleteFlash ||
      cacheProgress.active ||
      queuedCount > 0);

  const syncPct =
    syncProgress && syncProgress.total > 0
      ? Math.round((syncProgress.completed / syncProgress.total) * 100)
      : syncCompleteFlash
        ? 100
        : 0;

  const cachePct =
    cacheProgress.total > 0
      ? Math.round((cacheProgress.completed / cacheProgress.total) * 100)
      : 0;

  return (
    <PwaContext.Provider
      value={{
        isInstalled,
        isIos,
        canPromptInstall: Boolean(deferredPrompt),
        isOnline,
        queuedCount,
        syncing,
        promptInstall,
        triggerSync,
      }}
    >
      {/* Top Offline Banner (only when offline) */}
      {!isOnline && (
        <div className="sticky top-0 z-50 flex flex-wrap items-center justify-center gap-2.5 border-b border-amber-500/35 bg-amber-500/15 px-4 py-2 text-xs font-medium text-amber-200 backdrop-blur-md">
          <CloudOff className="h-3.5 w-3.5 shrink-0 text-amber-400" />
          <span>
            Offline mode active — cached pages remain usable
            {queuedCount > 0
              ? ` • ${queuedCount} ${queuedCount === 1 ? "change" : "changes"} stored locally`
              : ""}
          </span>
          {queuedCount > 0 && (
            <button
              type="button"
              onClick={() => setQueueModalOpen(true)}
              className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-black/30 px-2.5 py-0.5 text-[11px] text-zinc-200 hover:bg-black/50 cursor-pointer"
            >
              <ListChecks className="h-3 w-3" />
              View Queue
            </button>
          )}
        </div>
      )}

      {children}

      {/* Bottom-Center Floating Progress Widget (Online Sync & Offline Saving) */}
      {showCornerWidget && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 left-1/2 z-40 w-[calc(100vw-2rem)] max-w-xs -translate-x-1/2 space-y-2.5 rounded-2xl border border-border bg-[#13151b]/95 p-3.5 shadow-2xl backdrop-blur-md"
        >
          {/* Data Sync Progress */}
          {(syncing || syncCompleteFlash || queuedCount > 0) && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-1.5 font-semibold text-white">
                  {syncing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-orange-400" />
                  ) : syncCompleteFlash && queuedCount === 0 ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5 text-orange-400" />
                  )}
                  {syncing
                    ? "Syncing offline data..."
                    : syncCompleteFlash && queuedCount === 0
                      ? "All changes synced"
                      : `${queuedCount} pending ${queuedCount === 1 ? "change" : "changes"}`}
                </span>
                {syncProgress && syncing && (
                  <span className="font-mono text-[11px] text-orange-300">
                    {syncProgress.completed}/{syncProgress.total} ({syncPct}%)
                  </span>
                )}
              </div>

              {(syncing || syncCompleteFlash) && (
                <Progress value={syncPct} className="h-1.5" />
              )}

              {syncing && syncProgress?.currentLabel && (
                <p className="truncate text-[11px] text-zinc-400">
                  {syncProgress.currentLabel}
                </p>
              )}

              {!syncing && queuedCount > 0 && (
                <div className="flex items-center gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => void triggerSync()}
                    className="rounded-md bg-orange-500 px-2.5 py-1 text-[11px] font-semibold text-zinc-950 hover:bg-orange-400 cursor-pointer"
                  >
                    Sync Now
                  </button>
                  <button
                    type="button"
                    onClick={() => setQueueModalOpen(true)}
                    className="inline-flex items-center gap-1 rounded-md border border-border bg-[#0f1116] px-2 py-1 text-[11px] text-zinc-300 hover:text-white cursor-pointer"
                  >
                    <ListChecks className="h-3 w-3" />
                    Queue
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Offline App Saving Progress */}
          {cacheProgress.active && (
            <div
              className={`space-y-1.5 ${
                syncing || syncCompleteFlash || queuedCount > 0
                  ? "border-t border-border/70 pt-2.5"
                  : ""
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-1.5 font-medium text-zinc-200">
                  {cacheProgress.done ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <CloudDownload className="h-3.5 w-3.5 animate-pulse text-orange-400" />
                  )}
                  {cacheProgress.done
                    ? "Saved for offline use"
                    : "Saving app for offline..."}
                </span>
                <span className="font-mono text-[11px] text-zinc-400">
                  {cacheProgress.completed}/{cacheProgress.total} ({cachePct}%)
                </span>
              </div>
              <Progress value={cachePct} className="h-1.5" />
            </div>
          )}
        </div>
      )}

      <Modal
        open={queueModalOpen}
        onClose={() => setQueueModalOpen(false)}
        title={`Offline Sync Queue (${queuedCount})`}
        description="Your offline changes are stored safely in your browser and are only cleared after the server confirms sync."
      >
        <div className="space-y-3">
          {queuedItems.length === 0 ? (
            <p className="py-6 text-center text-xs text-zinc-400">
              All offline changes have been synced and cleared!
            </p>
          ) : (
            <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
              {queuedItems.map((item) => (
                <div
                  key={item.id}
                  className={`space-y-2 rounded-xl border bg-[#0f1116] p-3 ${
                    item.conflict ? "border-amber-500/45" : "border-border"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-xs font-semibold text-white">
                          {item.label}
                        </p>
                        {item.conflict && (
                          <Badge variant="warning" className="text-[10px]">
                            Conflict
                          </Badge>
                        )}
                      </div>
                      <p className="text-[11px] text-zinc-500">
                        {item.type} • Queued{" "}
                        {formatDistanceToNow(new Date(item.createdAt), {
                          addSuffix: true,
                        })}
                      </p>
                      {item.lastError && (
                        <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-amber-300">
                          <AlertCircle className="h-3 w-3 shrink-0" />
                          {item.lastError}
                        </p>
                      )}
                    </div>
                    {!item.conflict && (
                      <button
                        type="button"
                        onClick={() => void handleDiscardItem(item.id)}
                        title="Discard queued item"
                        className="rounded-lg p-1.5 text-zinc-500 hover:bg-red-500/15 hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  {item.conflict && isOnline && (
                    <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-2">
                      <Button
                        type="button"
                        size="sm"
                        disabled={resolvingId === item.id}
                        onClick={() => void handleForceOverwrite(item.id)}
                      >
                        {resolvingId === item.id && (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        )}
                        Overwrite Server
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={resolvingId === item.id}
                        onClick={() => void handleDiscardItem(item.id)}
                      >
                        Keep Server Version
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setQueueModalOpen(false)}
            >
              Close
            </Button>
            {isOnline && queuedItems.length > 0 && (
              <Button
                type="button"
                size="sm"
                disabled={syncing}
                onClick={() => void triggerSync()}
              >
                {syncing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                Sync All Now
              </Button>
            )}
          </div>
        </div>
      </Modal>
    </PwaContext.Provider>
  );
}
