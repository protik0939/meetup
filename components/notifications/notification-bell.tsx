"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { formatDistanceToNow } from "date-fns";
import {
  Bell,
  BellOff,
  BellRing,
  CheckCheck,
  Loader2,
  Send,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface NotificationRecord {
  id: string;
  type: string;
  title: string;
  body: string;
  imageUrl?: string | null;
  url: string;
  readAt: string | null;
  createdAt: string;
}

interface NotificationsApiResponse {
  notifications: NotificationRecord[];
  unreadCount: number;
  hasActiveSubscription: boolean;
  vapidPublicKey: string | null;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function NotificationBell({
  align = "right",
}: {
  align?: "left" | "right";
}) {
  const router = useRouter();
  const buttonRef = React.useRef<HTMLButtonElement>(null);
  const panelRef = React.useRef<HTMLDivElement>(null);
  const [open, setOpen] = React.useState(false);
  const [panelPos, setPanelPos] = React.useState<{
    top: number;
    left: number;
  } | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [subscribing, setSubscribing] = React.useState(false);
  const [testing, setTesting] = React.useState(false);

  const [notifications, setNotifications] = React.useState<NotificationRecord[]>(
    [],
  );
  const [unreadCount, setUnreadCount] = React.useState(0);
  const [vapidPublicKey, setVapidPublicKey] = React.useState<string | null>(
    null,
  );
  const [pushSubscribed, setPushSubscribed] = React.useState(false);
  const [permission, setPermission] = React.useState<
    NotificationPermission | "unsupported"
  >("default");

  const fetchNotifications = React.useCallback(async () => {
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as NotificationsApiResponse;
      setNotifications(data.notifications);
      setUnreadCount(data.unreadCount);
      setVapidPublicKey(data.vapidPublicKey);
    } catch {
      // ignore silent background poll errors
    }
  }, []);

  const syncBrowserPushState = React.useCallback(async () => {
    if (
      typeof window === "undefined" ||
      !("Notification" in window) ||
      !("serviceWorker" in navigator) ||
      !("PushManager" in window)
    ) {
      setPermission("unsupported");
      return;
    }

    setPermission(window.Notification.permission);
    try {
      const reg = await navigator.serviceWorker.getRegistration("/sw.js");
      if (reg) {
        const sub = await reg.pushManager.getSubscription();
        setPushSubscribed(Boolean(sub));
      } else {
        setPushSubscribed(false);
      }
    } catch {
      setPushSubscribed(false);
    }
  }, []);

  React.useEffect(() => {
    let active = true;

    async function init() {
      try {
        const res = await fetch("/api/notifications", { cache: "no-store" });
        if (res.ok && active) {
          const data = (await res.json()) as NotificationsApiResponse;
          setNotifications(data.notifications);
          setUnreadCount(data.unreadCount);
          setVapidPublicKey(data.vapidPublicKey);
        }
      } catch {
        // ignore silent background poll errors
      }

      if (!active) return;

      if (
        typeof window === "undefined" ||
        !("Notification" in window) ||
        !("serviceWorker" in navigator) ||
        !("PushManager" in window)
      ) {
        setPermission("unsupported");
        return;
      }

      setPermission(window.Notification.permission);
      try {
        const reg = await navigator.serviceWorker.getRegistration("/sw.js");
        if (reg && active) {
          const sub = await reg.pushManager.getSubscription();
          if (active) setPushSubscribed(Boolean(sub));
        }
      } catch {
        if (active) setPushSubscribed(false);
      }
    }

    void init();

    const interval = setInterval(() => {
      void fetchNotifications();
    }, 60_000);

    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [fetchNotifications]);

  const computePanelPos = React.useCallback(() => {
    if (typeof window === "undefined" || !buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    const panelWidth = 384;
    const margin = 12;
    const rawLeft = align === "left" ? rect.left : rect.right - panelWidth;
    const clampedLeft = Math.max(
      margin,
      Math.min(rawLeft, window.innerWidth - panelWidth - margin),
    );
    const top = Math.min(rect.bottom + 8, window.innerHeight - 240);
    setPanelPos({ top, left: clampedLeft });
  }, [align]);

  React.useEffect(() => {
    if (!open) return;
    computePanelPos();

    function handleOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (
        buttonRef.current?.contains(target) ||
        panelRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    window.addEventListener("resize", computePanelPos);
    window.addEventListener("scroll", computePanelPos, true);
    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleKey);
    return () => {
      window.removeEventListener("resize", computePanelPos);
      window.removeEventListener("scroll", computePanelPos, true);
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleKey);
    };
  }, [open, computePanelPos]);

  async function handleToggleOpen() {
    const next = !open;
    if (next) computePanelPos();
    setOpen(next);
    if (next) {
      setLoading(true);
      await Promise.all([fetchNotifications(), syncBrowserPushState()]);
      setLoading(false);
    }
  }

  async function handleEnablePush() {
    if (permission === "unsupported") {
      toast.error("Push notifications are not supported in this browser.");
      return;
    }

    setSubscribing(true);
    try {
      const result = await window.Notification.requestPermission();
      setPermission(result);

      if (result !== "granted") {
        toast.error(
          result === "denied"
            ? "Notifications were blocked. Enable them in your browser site settings."
            : "Notification permission was dismissed.",
        );
        return;
      }

      if (!vapidPublicKey) {
        toast.error(
          "Server VAPID keys are not configured yet. Run pnpm run push:vapid and add them to .env.",
        );
        return;
      }

      const registration = await navigator.serviceWorker.register("/sw.js", {
        scope: "/",
      });
      await navigator.serviceWorker.ready;

      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
        });
      }

      const json = subscription.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
        toast.error("Browser returned an incomplete push subscription.");
        return;
      }

      const res = await fetch("/api/notifications/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint: json.endpoint,
          keys: {
            p256dh: json.keys.p256dh,
            auth: json.keys.auth,
          },
        }),
      });

      if (!res.ok) {
        toast.error("Failed to save push subscription on server.");
        return;
      }

      setPushSubscribed(true);
      toast.success("Push notifications enabled for this device!");
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Could not enable push notifications.",
      );
    } finally {
      setSubscribing(false);
    }
  }

  async function handleDisablePush() {
    setSubscribing(true);
    try {
      const reg = await navigator.serviceWorker.getRegistration("/sw.js");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await fetch("/api/notifications/subscribe", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        });
        await sub.unsubscribe();
      }
      setPushSubscribed(false);
      toast.success("Push notifications disabled on this device.");
    } catch {
      toast.error("Failed to disable push notifications.");
    } finally {
      setSubscribing(false);
    }
  }

  async function handleTestPush() {
    setTesting(true);
    try {
      const res = await fetch("/api/notifications/test", { method: "POST" });
      if (!res.ok) {
        toast.error("Could not send test notification.");
        return;
      }
      toast.success("Test notification sent!");
      await fetchNotifications();
    } catch {
      toast.error("Network error sending test notification.");
    } finally {
      setTesting(false);
    }
  }

  async function handleMarkAllRead() {
    const res = await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAll: true }),
    });
    if (res.ok) {
      setNotifications((prev) =>
        prev.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })),
      );
      setUnreadCount(0);
    }
  }

  async function handleOpenNotification(n: NotificationRecord) {
    if (!n.readAt) {
      void fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: n.id }),
      });
      setNotifications((prev) =>
        prev.map((item) =>
          item.id === n.id
            ? { ...item, readAt: new Date().toISOString() }
            : item,
        ),
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    }
    setOpen(false);
    router.push(n.url || "/dashboard");
  }

  const needsPermission =
    permission === "default" || (permission === "granted" && !pushSubscribed);

  return (
    <div className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={handleToggleOpen}
        aria-label="Notifications"
        title="Notifications"
        className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-[#13151b] text-zinc-300 transition-colors hover:border-orange-500/45 hover:text-white cursor-pointer"
      >
        {needsPermission ? (
          <BellRing className="h-4 w-4 text-orange-400" />
        ) : (
          <Bell className="h-4 w-4" />
        )}

        {unreadCount > 0 ? (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-orange-500 px-1 text-[10px] font-bold text-zinc-950 shadow-sm">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        ) : needsPermission ? (
          <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-orange-400 ring-2 ring-[#13151b]" />
        ) : null}
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <>
            {/* Mobile backdrop */}
            <div
              className="fixed inset-0 z-[60] bg-black/50 backdrop-blur-[1px] sm:hidden"
              onClick={() => setOpen(false)}
            />

            <div
              ref={panelRef}
              style={
                panelPos && typeof window !== "undefined" && window.innerWidth >= 640
                  ? { top: panelPos.top, left: panelPos.left }
                  : undefined
              }
              className={cn(
                "fixed inset-x-3 top-16 z-[70] flex max-h-[82vh] flex-col overflow-hidden rounded-2xl border border-border bg-[#13151b] shadow-2xl sm:inset-x-auto sm:w-96 sm:max-h-[540px]",
              )}
            >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <div className="flex items-center gap-2">
                <Bell className="h-4 w-4 text-orange-400" />
                <span className="text-sm font-semibold text-white">
                  Notifications
                </span>
                {unreadCount > 0 && (
                  <span className="rounded-full bg-orange-500/20 px-2 py-0.5 text-[11px] font-semibold text-orange-300">
                    {unreadCount} new
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-zinc-400 transition-colors hover:bg-secondary hover:text-white cursor-pointer"
                  >
                    <CheckCheck className="h-3.5 w-3.5 text-emerald-400" />
                    Mark all
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-lg p-1 text-zinc-400 hover:bg-secondary hover:text-white sm:hidden cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Browser Push Permission Section */}
            <div className="border-b border-border bg-[#0f1116] px-4 py-3">
              {permission === "unsupported" ? (
                <p className="text-xs text-zinc-500">
                  Browser push notifications are not supported on this device.
                </p>
              ) : permission === "denied" ? (
                <div className="flex items-start gap-2.5 text-xs text-red-300">
                  <BellOff className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                  <p>
                    Browser notifications are blocked. Allow notifications for
                    this site in your browser settings to receive push alerts.
                  </p>
                </div>
              ) : !pushSubscribed ? (
                <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-0.5">
                    <p className="text-xs font-semibold text-white">
                      Enable Push Notifications
                    </p>
                    <p className="text-[11px] text-zinc-400">
                      Get live reminders for events, tasks, polls & updates.
                    </p>
                  </div>
                  <Button
                    size="sm"
                    onClick={handleEnablePush}
                    disabled={subscribing}
                    className="shrink-0"
                  >
                    {subscribing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <BellRing className="h-3.5 w-3.5" />
                    )}
                    Allow Push
                  </Button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
                    <span className="h-2 w-2 rounded-full bg-emerald-400" />
                    Push active on this device
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={testing}
                      onClick={handleTestPush}
                      className="inline-flex items-center gap-1 rounded-lg border border-border bg-[#13151b] px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:border-orange-500/40 hover:text-orange-300 cursor-pointer"
                    >
                      {testing ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Send className="h-3 w-3 text-orange-400" />
                      )}
                      Test
                    </button>
                    <button
                      type="button"
                      disabled={subscribing}
                      onClick={handleDisablePush}
                      className="rounded-lg px-2 py-1 text-[11px] text-zinc-400 hover:bg-secondary hover:text-red-400 cursor-pointer"
                    >
                      Disable
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Notification Feed */}
            <div className="flex-1 overflow-y-auto">
              {loading && notifications.length === 0 ? (
                <div className="flex items-center justify-center py-10 text-xs text-zinc-500">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin text-orange-400" />
                  Loading notifications...
                </div>
              ) : notifications.length === 0 ? (
                <div className="px-6 py-12 text-center">
                  <Bell className="mx-auto mb-2.5 h-7 w-7 text-zinc-600" />
                  <p className="text-xs font-medium text-zinc-300">
                    You&apos;re all caught up
                  </p>
                  <p className="mt-1 text-[11px] text-zinc-500">
                    Event reminders, announcements, and task alerts will appear
                    here.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-border/60">
                  {notifications.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => handleOpenNotification(n)}
                      className={cn(
                        "flex w-full items-start gap-3 px-4 py-3.5 text-left transition-colors hover:bg-secondary/50 cursor-pointer",
                        !n.readAt && "bg-orange-500/[0.05]",
                      )}
                    >
                      <span
                        className={cn(
                          "mt-1.5 h-2 w-2 shrink-0 rounded-full",
                          n.readAt ? "bg-zinc-700" : "bg-orange-400",
                        )}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-xs font-semibold text-white">
                            {n.title}
                          </p>
                          <span className="shrink-0 text-[10px] text-zinc-500">
                            {formatDistanceToNow(new Date(n.createdAt), {
                              addSuffix: true,
                            })}
                          </span>
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-zinc-400">
                          {n.body}
                        </p>
                        {n.imageUrl && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={n.imageUrl}
                            alt={n.title}
                            className="mt-2 h-24 w-full rounded-lg border border-border object-cover"
                          />
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
            </div>
          </>,
          document.body,
        )}
    </div>
  );
}
