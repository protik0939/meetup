"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  createClient,
  type PubSubClient,
  type RealtimeChannel,
} from "@ably/pubsub-device";
import { MapPin, Radio, Square } from "lucide-react";
import { toast } from "sonner";
import { notifyLiveLocationStartedAction } from "@/lib/actions/location";

export interface LiveLocationPayload {
  userId: string;
  name: string;
  image: string | null;
  lat: number;
  lng: number;
  accuracy: number | null;
  updatedAt: number;
  expiresAt: number | null;
}

export interface ActiveLocationShare {
  eventId: string;
  eventTitle: string;
  userId: string;
  expiresAt: number | null;
  myLocation: LiveLocationPayload | null;
}

interface StartSharingParams {
  eventId: string;
  eventTitle: string;
  user: { id: string; name: string; image: string | null };
  durationMinutes: number;
}

interface LiveLocationContextValue {
  activeShare: ActiveLocationShare | null;
  acquiringGps: boolean;
  startSharing: (params: StartSharingParams) => Promise<void>;
  stopSharing: (reason?: string) => void;
}

const LiveLocationContext = React.createContext<LiveLocationContextValue>({
  activeShare: null,
  acquiringGps: false,
  startSharing: async () => undefined,
  stopSharing: () => undefined,
});

export function useLiveLocation() {
  return React.useContext(LiveLocationContext);
}

function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatRemainingShort(expiresAt: number | null, now: number): string | null {
  if (!expiresAt || now === 0) return null;
  const diffMs = expiresAt - now;
  if (diffMs <= 0) return "expiring";
  const mins = Math.ceil(diffMs / 60000);
  if (mins < 60) return `${mins}m left`;
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
}

function LiveLocationBanner({
  activeShare,
  now,
  onStop,
}: {
  activeShare: ActiveLocationShare;
  now: number;
  onStop: (reason?: string) => void;
}) {
  const pathname = usePathname();
  if (pathname === `/events/${activeShare.eventId}/map`) return null;
  const remainingText = formatRemainingShort(activeShare.expiresAt, now);

  return (
    <div className="fixed left-1/2 top-3 z-[60] flex max-w-[94vw] -translate-x-1/2 items-center gap-2 rounded-full border border-emerald-500/40 bg-[#0f1116]/95 px-3 py-1.5 text-xs text-emerald-200 shadow-2xl backdrop-blur-md">
      <Radio className="h-3.5 w-3.5 shrink-0 animate-pulse text-emerald-400" />
      <span className="truncate font-medium">
        Live in {activeShare.eventTitle}
        {remainingText ? ` • ${remainingText}` : ""}
      </span>
      <Link
        href={`/events/${activeShare.eventId}/map`}
        className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/30"
      >
        <MapPin className="h-3 w-3" />
        Map
      </Link>
      <button
        type="button"
        onClick={() => onStop("Stopped sharing your live location.")}
        className="inline-flex shrink-0 items-center gap-1 rounded-full bg-red-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-red-300 transition-colors hover:bg-red-500/30 cursor-pointer"
      >
        <Square className="h-2.5 w-2.5 fill-current" />
        Stop
      </button>
    </div>
  );
}

export function LiveLocationProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [activeShare, setActiveShare] =
    React.useState<ActiveLocationShare | null>(null);
  const [acquiringGps, setAcquiringGps] = React.useState(false);
  const [now, setNow] = React.useState(0);

  const clientRef = React.useRef<PubSubClient | null>(null);
  const channelRef = React.useRef<RealtimeChannel | null>(null);
  const watchIdRef = React.useRef<number | null>(null);
  const expiryTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const wakeLockRef = React.useRef<{ release: () => Promise<void> } | null>(
    null,
  );
  const enteredPresenceRef = React.useRef(false);
  const notifiedRef = React.useRef(false);
  const latestPayloadRef = React.useRef<LiveLocationPayload | null>(null);
  const lastPublishRef = React.useRef<{
    time: number;
    lat: number;
    lng: number;
  } | null>(null);

  // Tick timer only while actively sharing with an expiry
  React.useEffect(() => {
    if (!activeShare?.expiresAt) return;
    const init = setTimeout(() => setNow(Date.now()), 0);
    const id = setInterval(() => setNow(Date.now()), 15000);
    return () => {
      clearTimeout(init);
      clearInterval(id);
    };
  }, [activeShare?.expiresAt]);

  const stopSharing = React.useCallback((reason?: string) => {
    if (watchIdRef.current !== null && typeof navigator !== "undefined") {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (expiryTimerRef.current) {
      clearTimeout(expiryTimerRef.current);
      expiryTimerRef.current = null;
    }
    if (wakeLockRef.current) {
      void wakeLockRef.current.release().catch(() => undefined);
      wakeLockRef.current = null;
    }

    lastPublishRef.current = null;
    latestPayloadRef.current = null;
    notifiedRef.current = false;
    setAcquiringGps(false);
    setActiveShare(null);

    const ch = channelRef.current;
    const client = clientRef.current;
    channelRef.current = null;
    clientRef.current = null;

    const closeClient = () => {
      if (!client) return;
      try {
        if (
          client.connection.state !== "closed" &&
          client.connection.state !== "closing"
        ) {
          client.close();
        }
      } catch {
        // ignore close errors
      }
    };

    if (ch && ch.state === "attached" && enteredPresenceRef.current) {
      enteredPresenceRef.current = false;
      void ch.presence
        .leave()
        .catch(() => undefined)
        .finally(closeClient);
    } else {
      enteredPresenceRef.current = false;
      closeClient();
    }

    if (reason) {
      toast.info(reason);
    }
  }, []);

  // Cleanup only if the entire app unmounts
  React.useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && typeof navigator !== "undefined") {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
      if (expiryTimerRef.current) {
        clearTimeout(expiryTimerRef.current);
      }
      if (wakeLockRef.current) {
        void wakeLockRef.current.release().catch(() => undefined);
      }
    };
  }, []);

  const startSharing = React.useCallback(
    async ({
      eventId,
      eventTitle,
      user,
      durationMinutes,
    }: StartSharingParams) => {
      if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
        toast.error("Your browser does not support GPS geolocation.");
        return;
      }

      // Stop any previous sharing session cleanly before starting a new one
      if (clientRef.current || watchIdRef.current !== null) {
        stopSharing();
      }

      setAcquiringGps(true);
      const expiresAt =
        durationMinutes > 0 ? Date.now() + durationMinutes * 60 * 1000 : null;

      // Best-effort Screen Wake Lock
      try {
        const navWithWake = navigator as Navigator & {
          wakeLock?: {
            request: (
              type: "screen",
            ) => Promise<{ release: () => Promise<void> }>;
          };
        };
        if (navWithWake.wakeLock) {
          wakeLockRef.current = await navWithWake.wakeLock.request("screen");
        }
      } catch {
        // wake lock is optional
      }

      const realtime = createClient({
        clientId: user.id,
        authUrl: `/api/events/${eventId}/location/auth`,
        authMethod: "GET",
        autoConnect: true,
      });
      clientRef.current = realtime;

      const ch = realtime.channels.get(`event:${eventId}:location`);
      channelRef.current = ch;

      const publishIfAttached = (payload: LiveLocationPayload) => {
        if (channelRef.current !== ch) return;
        if (ch.state !== "attached") return;

        if (!enteredPresenceRef.current) {
          enteredPresenceRef.current = true;
          void ch.presence.enter(payload).catch(() => undefined);
          if (!notifiedRef.current) {
            notifiedRef.current = true;
            void notifyLiveLocationStartedAction(
              eventId,
              durationMinutes,
            ).catch(() => undefined);
            toast.success("Sharing your live location");
          }
        } else {
          void ch.presence.update(payload).catch(() => undefined);
        }
      };

      realtime.connection.on("connected", () => {
        if (clientRef.current !== realtime) return;
        void ch
          .attach()
          .then(() => {
            if (latestPayloadRef.current) {
              publishIfAttached(latestPayloadRef.current);
            }
          })
          .catch(() => undefined);
      });

      if (expiresAt) {
        expiryTimerRef.current = setTimeout(() => {
          stopSharing("Live location sharing ended (timer reached).");
        }, durationMinutes * 60 * 1000);
      }

      watchIdRef.current = navigator.geolocation.watchPosition(
        (pos) => {
          if (clientRef.current !== realtime) return;
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          const accuracy = Number.isFinite(pos.coords.accuracy)
            ? Math.round(pos.coords.accuracy)
            : null;
          const nowMs = Date.now();

          const last = lastPublishRef.current;
          const shouldPublish =
            !last ||
            nowMs - last.time >= 5000 ||
            haversineMeters(last.lat, last.lng, lat, lng) >= 15;

          if (!shouldPublish) return;
          lastPublishRef.current = { time: nowMs, lat, lng };

          const payload: LiveLocationPayload = {
            userId: user.id,
            name: user.name,
            image: user.image,
            lat,
            lng,
            accuracy,
            updatedAt: nowMs,
            expiresAt,
          };

          latestPayloadRef.current = payload;
          publishIfAttached(payload);

          setAcquiringGps(false);
          setNow(nowMs);
          setActiveShare({
            eventId,
            eventTitle,
            userId: user.id,
            expiresAt,
            myLocation: payload,
          });
        },
        (err) => {
          setAcquiringGps(false);
          if (err.code === err.PERMISSION_DENIED) {
            stopSharing();
            toast.error(
              "Location permission denied. Please allow location access in your browser settings.",
            );
          } else if (err.code === err.POSITION_UNAVAILABLE) {
            toast.error("GPS signal unavailable. Move to an open area and retry.");
          } else {
            toast.error("Timed out getting GPS location. Retrying...");
          }
        },
        {
          enableHighAccuracy: true,
          maximumAge: 5000,
          timeout: 15000,
        },
      );
    },
    [stopSharing],
  );

  return (
    <LiveLocationContext.Provider
      value={{
        activeShare,
        acquiringGps,
        startSharing,
        stopSharing,
      }}
    >
      {children}

      {/* Floating Banner when sharing live location while browsing other pages */}
      {activeShare && (
        <React.Suspense fallback={null}>
          <LiveLocationBanner
            activeShare={activeShare}
            now={now}
            onStop={stopSharing}
          />
        </React.Suspense>
      )}
    </LiveLocationContext.Provider>
  );
}
