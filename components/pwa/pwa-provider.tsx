"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { CloudOff, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { getQueuedActions, syncOfflineQueue } from "@/lib/offline-queue";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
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

export function PwaProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [deferredPrompt, setDeferredPrompt] =
    React.useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = React.useState(false);
  const [isIos, setIsIos] = React.useState(false);
  const [isOnline, setIsOnline] = React.useState(true);
  const [queuedCount, setQueuedCount] = React.useState(0);
  const [syncing, setSyncing] = React.useState(false);

  const refreshQueueCount = React.useCallback(async () => {
    const items = await getQueuedActions();
    setQueuedCount(items.length);
  }, []);

  const triggerSync = React.useCallback(async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    setSyncing(true);
    try {
      const { synced, failed } = await syncOfflineQueue();
      await refreshQueueCount();
      if (synced > 0) {
        toast.success(
          `Synced ${synced} offline ${synced === 1 ? "change" : "changes"}!`,
        );
        router.refresh();
      } else if (failed > 0) {
        toast.error("Some offline changes could not be synced.");
      }
    } finally {
      setSyncing(false);
    }
  }, [refreshQueueCount, router]);

  React.useEffect(() => {
    // 1. Register Service Worker globally for offline caching & push
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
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
      setQueuedCount(items.length);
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

    // 4. Online / offline transitions & queue updates
    const onOnline = () => {
      setIsOnline(true);
      toast.success("Back online — syncing changes...");
      void triggerSync();
    };
    const onOffline = () => {
      setIsOnline(false);
      toast.info("You are offline. Changes will be queued and synced later.");
    };
    const onQueueChanged = () => {
      void refreshQueueCount();
    };
    const onSwMessage = (event: MessageEvent) => {
      if (event.data?.type === "MEETUP_TRIGGER_SYNC") {
        void triggerSync();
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
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onAppInstalled);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("meetup-queue-changed", onQueueChanged);
      navigator.serviceWorker?.removeEventListener("message", onSwMessage);
    };
  }, [refreshQueueCount, triggerSync]);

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
      {(!isOnline || queuedCount > 0) && (
        <div
          className={`sticky top-0 z-50 flex flex-wrap items-center justify-center gap-2.5 border-b px-4 py-2 text-xs font-medium ${
            !isOnline
              ? "border-amber-500/35 bg-amber-500/15 text-amber-200 backdrop-blur-md"
              : "border-orange-500/35 bg-orange-500/15 text-orange-200 backdrop-blur-md"
          }`}
        >
          {!isOnline ? (
            <>
              <CloudOff className="h-3.5 w-3.5 shrink-0 text-amber-400" />
              <span>
                Offline mode active — cached pages remain usable
                {queuedCount > 0
                  ? ` • ${queuedCount} pending ${queuedCount === 1 ? "change" : "changes"} queued`
                  : ""}
              </span>
            </>
          ) : (
            <>
              {syncing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-orange-400" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5 text-orange-400" />
              )}
              <span>
                {syncing
                  ? `Syncing ${queuedCount} offline ${queuedCount === 1 ? "change" : "changes"}...`
                  : `${queuedCount} offline ${queuedCount === 1 ? "change" : "changes"} ready to sync`}
              </span>
              {!syncing && (
                <button
                  type="button"
                  onClick={() => void triggerSync()}
                  className="rounded-md bg-orange-500 px-2.5 py-0.5 text-[11px] font-semibold text-zinc-950 hover:bg-orange-400 cursor-pointer"
                >
                  Sync Now
                </button>
              )}
            </>
          )}
        </div>
      )}
      {children}
    </PwaContext.Provider>
  );
}
