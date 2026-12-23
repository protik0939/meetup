"use client";

import * as React from "react";
import Link from "next/link";
import "leaflet/dist/leaflet.css";
import type * as LeafletNS from "leaflet";
import {
  createClient,
  type PubSubClient,
  type RealtimeChannel,
} from "@ably/pubsub-device";
import {
  Compass,
  ExternalLink,
  Loader2,
  LocateFixed,
  MapPin,
  MessageSquare,
  Navigation,
  Radio,
  Square,
  Users,
  Wifi,
  WifiOff,
} from "lucide-react";
import { toast } from "sonner";
import { notifyLiveLocationStartedAction } from "@/lib/actions/location";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/ui/avatar";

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

const DURATION_OPTIONS = [
  { label: "15 min", minutes: 15 },
  { label: "30 min", minutes: 30 },
  { label: "1 hour", minutes: 60 },
  { label: "Until I stop", minutes: 0 },
] as const;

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

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatAgo(timestamp: number, now: number): string {
  const diffSec = Math.max(0, Math.floor((now - timestamp) / 1000));
  if (diffSec < 5) return "just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  return `${Math.floor(diffMin / 60)}h ago`;
}

function formatRemaining(expiresAt: number | null, now: number): string | null {
  if (!expiresAt) return null;
  const diffMs = expiresAt - now;
  if (diffMs <= 0) return "expiring...";
  const mins = Math.ceil(diffMs / 60000);
  if (mins < 60) return `${mins}m left`;
  return `${Math.floor(mins / 60)}h ${mins % 60}m left`;
}

export function LiveMapClient({
  eventId,
  eventTitle,
  eventLocation,
  eventLocationUrl,
  currentUser,
  ablyEnabled,
  autoStart,
}: {
  eventId: string;
  eventTitle: string;
  eventLocation: string | null;
  eventLocationUrl: string | null;
  currentUser: { id: string; name: string; image: string | null };
  ablyEnabled: boolean;
  autoStart: boolean;
}) {
  const [connected, setConnected] = React.useState(false);
  const [sharing, setSharing] = React.useState(false);
  const [acquiringGps, setAcquiringGps] = React.useState(false);
  const [durationMinutes, setDurationMinutes] = React.useState<number>(60);
  const [sharers, setSharers] = React.useState<
    Record<string, LiveLocationPayload>
  >({});
  const [now, setNow] = React.useState(() => Date.now());
  const [mapReady, setMapReady] = React.useState(false);

  const mapContainerRef = React.useRef<HTMLDivElement>(null);
  const leafletRef = React.useRef<typeof LeafletNS | null>(null);
  const mapRef = React.useRef<LeafletNS.Map | null>(null);
  const markersRef = React.useRef<
    Map<
      string,
      { marker: LeafletNS.Marker; circle: LeafletNS.Circle | null }
    >
  >(new Map());
  const hasAutoFittedRef = React.useRef(false);

  const channelRef = React.useRef<RealtimeChannel | null>(null);
  const watchIdRef = React.useRef<number | null>(null);
  const expiryTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const wakeLockRef = React.useRef<{ release: () => Promise<void> } | null>(
    null,
  );
  const enteredPresenceRef = React.useRef(false);
  const lastPublishRef = React.useRef<{
    time: number;
    lat: number;
    lng: number;
  } | null>(null);
  const autoStartTriggeredRef = React.useRef(false);

  // Tick every 5s so "Updated Xs ago" and remaining timer stay fresh
  React.useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(id);
  }, []);

  // Initialize Leaflet map client-side
  React.useEffect(() => {
    let cancelled = false;
    let mapInstance: LeafletNS.Map | null = null;
    const markerStore = markersRef.current;

    void import("leaflet").then((mod) => {
      if (cancelled || !mapContainerRef.current) return;
      const L = mod.default ?? mod;
      leafletRef.current = L;

      mapInstance = L.map(mapContainerRef.current, {
        center: [23.8103, 90.4125], // default center before first GPS fix
        zoom: 12,
        zoomControl: true,
        attributionControl: true,
      });

      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        maxZoom: 19,
      }).addTo(mapInstance);

      mapRef.current = mapInstance;
      setMapReady(true);
    });

    return () => {
      cancelled = true;
      markerStore.clear();
      if (mapInstance) {
        mapInstance.remove();
      }
      mapRef.current = null;
    };
  }, []);

  // Connect Ably Presence channel for live locations
  React.useEffect(() => {
    if (!ablyEnabled) return;

    let disposed = false;
    let client: PubSubClient | null = null;
    let channel: RealtimeChannel | null = null;

    const connectTimer = setTimeout(() => {
      if (disposed) return;

      const realtime = createClient({
        clientId: currentUser.id,
        authUrl: `/api/events/${eventId}/location/auth`,
        authMethod: "GET",
        autoConnect: true,
      });
      client = realtime;

      const ch = realtime.channels.get(`event:${eventId}:location`);
      channel = ch;
      channelRef.current = ch;

      const syncPresence = async () => {
        if (disposed || ch.state !== "attached") return;
        try {
          const members = await ch.presence.get();
          if (disposed) return;
          const next: Record<string, LiveLocationPayload> = {};
          for (const m of members) {
            const d = m.data as Partial<LiveLocationPayload> | null | undefined;
            if (
              m.clientId &&
              d &&
              typeof d.lat === "number" &&
              typeof d.lng === "number"
            ) {
              next[m.clientId] = {
                userId: m.clientId,
                name: d.name || "Member",
                image: d.image ?? null,
                lat: d.lat,
                lng: d.lng,
                accuracy: typeof d.accuracy === "number" ? d.accuracy : null,
                updatedAt:
                  typeof d.updatedAt === "number" ? d.updatedAt : Date.now(),
                expiresAt:
                  typeof d.expiresAt === "number" ? d.expiresAt : null,
              };
            }
          }
          setSharers(next);
        } catch {
          // ignore presence sync errors during disconnect
        }
      };

      realtime.connection.on("connected", () => {
        if (disposed) return;
        setConnected(true);
        void ch
          .attach()
          .then(() => {
            if (!disposed) void syncPresence();
          })
          .catch(() => undefined);
      });

      realtime.connection.on(
        ["disconnected", "suspended", "failed", "closed"],
        () => {
          if (!disposed) setConnected(false);
        },
      );

      void ch.presence
        .subscribe(["enter", "update", "leave"], () => {
          if (!disposed) void syncPresence();
        })
        .catch(() => undefined);
    }, 50);

    return () => {
      disposed = true;
      clearTimeout(connectTimer);
      channelRef.current = null;

      if (!client) return;
      const realtime = client;
      const ch = channel;

      const closeClient = () => {
        try {
          if (
            realtime.connection.state !== "closed" &&
            realtime.connection.state !== "closing"
          ) {
            realtime.close();
          }
        } catch {
          // ignore close errors
        }
      };

      try {
        ch?.presence.unsubscribe();
        if (ch && ch.state === "attached" && enteredPresenceRef.current) {
          enteredPresenceRef.current = false;
          void ch.presence
            .leave()
            .catch(() => undefined)
            .finally(closeClient);
        } else {
          closeClient();
        }
      } catch {
        closeClient();
      }
    };
  }, [ablyEnabled, eventId, currentUser.id]);

  // Stop sharing helper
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
    setAcquiringGps(false);
    setSharing(false);

    if (channelRef.current && enteredPresenceRef.current) {
      enteredPresenceRef.current = false;
      void channelRef.current.presence.leave().catch(() => undefined);
    }

    setSharers((prev) => {
      if (!(currentUser.id in prev)) return prev;
      const next = { ...prev };
      delete next[currentUser.id];
      return next;
    });

    if (reason) {
      toast.info(reason);
    }
  }, [currentUser.id]);

  // Cleanup GPS watch & wake lock on unmount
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

  // Start sharing GPS
  const startSharing = React.useCallback(async () => {
    if (!ablyEnabled) {
      toast.error("Live location requires Ably realtime configuration.");
      return;
    }
    if (!connected || !channelRef.current) {
      toast.error("Still connecting to live map. Please try again in a moment.");
      return;
    }
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      toast.error("Your browser does not support GPS geolocation.");
      return;
    }

    setAcquiringGps(true);
    const expiresAt =
      durationMinutes > 0 ? Date.now() + durationMinutes * 60 * 1000 : null;

    // Best-effort Screen Wake Lock so mobile browsers keep streaming GPS
    try {
      const navWithWake = navigator as Navigator & {
        wakeLock?: {
          request: (type: "screen") => Promise<{ release: () => Promise<void> }>;
        };
      };
      if (navWithWake.wakeLock) {
        wakeLockRef.current = await navWithWake.wakeLock.request("screen");
      }
    } catch {
      // wake lock optional
    }

    if (expiryTimerRef.current) clearTimeout(expiryTimerRef.current);
    if (expiresAt) {
      expiryTimerRef.current = setTimeout(() => {
        stopSharing("Live location sharing ended (timer reached).");
      }, durationMinutes * 60 * 1000);
    }

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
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
          userId: currentUser.id,
          name: currentUser.name,
          image: currentUser.image,
          lat,
          lng,
          accuracy,
          updatedAt: nowMs,
          expiresAt,
        };

        const ch = channelRef.current;
        if (ch && ch.state === "attached") {
          if (!enteredPresenceRef.current) {
            enteredPresenceRef.current = true;
            void ch.presence.enter(payload).catch(() => undefined);
            void notifyLiveLocationStartedAction(eventId, durationMinutes).catch(
              () => undefined,
            );
            toast.success("Sharing your live location");
          } else {
            void ch.presence.update(payload).catch(() => undefined);
          }
        }

        setAcquiringGps(false);
        setSharing(true);
        setSharers((prev) => ({ ...prev, [currentUser.id]: payload }));

        // Center map on user's first fix
        if (!last && mapRef.current) {
          mapRef.current.flyTo([lat, lng], 16, { duration: 0.8 });
        }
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
          toast.error("Timed out getting GPS location. Trying again...");
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 5000,
        timeout: 15000,
      },
    );
  }, [
    ablyEnabled,
    connected,
    eventId,
    durationMinutes,
    currentUser.id,
    currentUser.name,
    currentUser.image,
    stopSharing,
  ]);

  // Auto-start if navigated from Chat with ?autostart=1
  React.useEffect(() => {
    if (
      autoStart &&
      connected &&
      !sharing &&
      !acquiringGps &&
      !autoStartTriggeredRef.current
    ) {
      autoStartTriggeredRef.current = true;
      void startSharing();
    }
  }, [autoStart, connected, sharing, acquiringGps, startSharing]);

  // Sync Leaflet markers & accuracy circles whenever sharers update
  React.useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    if (!mapReady || !L || !map) return;

    const currentIds = new Set(Object.keys(sharers));

    // Remove markers for users who stopped sharing
    for (const [uid, entry] of markersRef.current.entries()) {
      if (!currentIds.has(uid)) {
        entry.marker.remove();
        entry.circle?.remove();
        markersRef.current.delete(uid);
      }
    }

    // Add or update active markers
    const points: [number, number][] = [];
    for (const sharer of Object.values(sharers)) {
      points.push([sharer.lat, sharer.lng]);
      const isMe = sharer.userId === currentUser.id;
      const accent = isMe ? "#f97316" : "#10b981";
      const initials = sharer.name
        .split(" ")
        .map((p) => p[0])
        .join("")
        .slice(0, 2)
        .toUpperCase();

      const avatarHtml = sharer.image
        ? `<img src="${escapeHtml(sharer.image)}" alt="" style="width:34px;height:34px;border-radius:9999px;object-fit:cover;display:block;" />`
        : `<div style="width:34px;height:34px;border-radius:9999px;background:#181b23;color:#fff;font-weight:700;font-size:12px;display:flex;align-items:center;justify-content:center;">${escapeHtml(initials)}</div>`;

      const icon = L.divIcon({
        className: "meetuplex-live-pin",
        html: `
          <div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-50%);">
            <div style="position:relative;padding:3px;border-radius:9999px;background:${accent};box-shadow:0 0 0 6px ${isMe ? "rgba(249,115,22,0.28)" : "rgba(16,185,129,0.28)"};">
              ${avatarHtml}
            </div>
            <div style="margin-top:4px;padding:2px 8px;border-radius:9999px;background:rgba(15,17,22,0.92);border:1px solid ${accent};color:#fff;font-size:11px;font-weight:600;white-space:nowrap;box-shadow:0 2px 8px rgba(0,0,0,0.45);">
              ${escapeHtml(isMe ? `${sharer.name} (You)` : sharer.name)}
            </div>
          </div>
        `,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });

      const existing = markersRef.current.get(sharer.userId);
      if (existing) {
        existing.marker.setLatLng([sharer.lat, sharer.lng]);
        existing.marker.setIcon(icon);
        if (sharer.accuracy && sharer.accuracy < 500) {
          if (existing.circle) {
            existing.circle.setLatLng([sharer.lat, sharer.lng]);
            existing.circle.setRadius(sharer.accuracy);
          } else {
            existing.circle = L.circle([sharer.lat, sharer.lng], {
              radius: sharer.accuracy,
              color: accent,
              weight: 1,
              fillColor: accent,
              fillOpacity: 0.12,
            }).addTo(map);
          }
        }
      } else {
        const marker = L.marker([sharer.lat, sharer.lng], { icon }).addTo(map);
        const circle =
          sharer.accuracy && sharer.accuracy < 500
            ? L.circle([sharer.lat, sharer.lng], {
                radius: sharer.accuracy,
                color: accent,
                weight: 1,
                fillColor: accent,
                fillOpacity: 0.12,
              }).addTo(map)
            : null;
        markersRef.current.set(sharer.userId, { marker, circle });
      }
    }

    // Auto-fit once when first sharers appear
    if (points.length > 0 && !hasAutoFittedRef.current) {
      hasAutoFittedRef.current = true;
      if (points.length === 1) {
        map.setView(points[0], 15);
      } else {
        map.fitBounds(L.latLngBounds(points), { padding: [60, 60], maxZoom: 16 });
      }
    }
  }, [sharers, mapReady, currentUser.id]);

  function fitAllSharers() {
    const L = leafletRef.current;
    const map = mapRef.current;
    const list = Object.values(sharers);
    if (!L || !map || list.length === 0) return;
    if (list.length === 1) {
      map.flyTo([list[0].lat, list[0].lng], 16, { duration: 0.6 });
    } else {
      const bounds = L.latLngBounds(list.map((s) => [s.lat, s.lng]));
      map.flyToBounds(bounds, { padding: [60, 60], maxZoom: 16, duration: 0.6 });
    }
  }

  function focusMember(sharer: LiveLocationPayload) {
    mapRef.current?.flyTo([sharer.lat, sharer.lng], 16, { duration: 0.6 });
  }

  const sharerList = Object.values(sharers).sort((a, b) => {
    if (a.userId === currentUser.id) return -1;
    if (b.userId === currentUser.id) return 1;
    return b.updatedAt - a.updatedAt;
  });

  const myShare = sharers[currentUser.id];

  return (
    <div className="flex h-[calc(100vh-8rem)] flex-col overflow-hidden rounded-3xl border border-border bg-[#13151b] lg:h-[calc(100vh-4.5rem)]">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-[#0f1116] px-4 py-3.5 sm:px-6">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-500/15 text-orange-400">
            <MapPin className="h-4 w-4" />
          </div>
          <div>
            <h1 className="text-sm font-bold text-white sm:text-base">
              {eventTitle} Live Map
            </h1>
            <p className="text-[11px] text-zinc-400">
              {eventLocation
                ? `Venue: ${eventLocation}`
                : "Opt-in real-time GPS sharing for event members"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {eventLocationUrl && (
            <Button variant="outline" size="sm" asChild>
              <a
                href={eventLocationUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Compass className="h-3.5 w-3.5 text-orange-400" />
                Venue Map
              </a>
            </Button>
          )}
          <Button variant="outline" size="sm" asChild>
            <Link href={`/events/${eventId}/chat`}>
              <MessageSquare className="h-3.5 w-3.5 text-orange-400" />
              Chat
            </Link>
          </Button>
          {connected ? (
            <Badge variant="success" className="gap-1.5">
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
              <Wifi className="h-3 w-3" />
              {sharerList.length} sharing
            </Badge>
          ) : (
            <Badge variant="secondary" className="gap-1.5">
              <WifiOff className="h-3 w-3 text-zinc-400" />
              {ablyEnabled ? "Connecting..." : "Offline"}
            </Badge>
          )}
        </div>
      </div>

      {/* Active Sharing Controls Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-[#12141b] px-4 py-2.5 sm:px-6">
        {sharing ? (
          <>
            <div className="flex items-center gap-2 text-xs text-emerald-300">
              <Radio className="h-4 w-4 animate-pulse text-emerald-400" />
              <span className="font-semibold">
                You are sharing your live location
              </span>
              {myShare?.expiresAt && (
                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] text-emerald-200">
                  {formatRemaining(myShare.expiresAt, now)}
                </span>
              )}
              <span className="hidden text-zinc-400 sm:inline">
                • Keep tab open for continuous GPS updates
              </span>
            </div>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              onClick={() => stopSharing("Stopped sharing your live location.")}
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              Stop Sharing
            </Button>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-xs font-medium text-zinc-400">
                Share for:
              </span>
              {DURATION_OPTIONS.map((opt) => (
                <button
                  key={opt.minutes}
                  type="button"
                  onClick={() => setDurationMinutes(opt.minutes)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    durationMinutes === opt.minutes
                      ? "bg-orange-500/20 text-orange-300 border border-orange-500/40"
                      : "bg-[#191c24] text-zinc-400 border border-border hover:text-white"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <Button
              type="button"
              size="sm"
              disabled={acquiringGps || !connected}
              onClick={startSharing}
            >
              {acquiringGps ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Getting GPS...
                </>
              ) : (
                <>
                  <Navigation className="h-3.5 w-3.5" />
                  Share Live Location
                </>
              )}
            </Button>
          </>
        )}
      </div>

      {/* Main Split: Interactive Map + Active Sharers Panel */}
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Map Canvas */}
        <div className="relative min-h-[280px] flex-1 bg-[#0b0c0f]">
          <div
            ref={mapContainerRef}
            className="meetuplex-dark-map h-full w-full z-0"
          />

          {sharerList.length > 0 && (
            <button
              type="button"
              onClick={fitAllSharers}
              title="Fit all sharing members on map"
              className="absolute right-3 top-3 z-[400] inline-flex items-center gap-1.5 rounded-xl border border-border bg-[#0f1116]/90 px-3 py-1.5 text-xs font-medium text-zinc-100 shadow-lg backdrop-blur-xs transition-colors hover:border-orange-500/40 hover:text-orange-300 cursor-pointer"
            >
              <LocateFixed className="h-3.5 w-3.5 text-orange-400" />
              Fit All ({sharerList.length})
            </button>
          )}

          {sharerList.length === 0 && (
            <div className="pointer-events-none absolute inset-x-4 bottom-4 z-[400] flex justify-center">
              <div className="rounded-2xl border border-border bg-[#0f1116]/92 px-4 py-2.5 text-center text-xs text-zinc-300 shadow-xl backdrop-blur-xs">
                No one is sharing their live location yet. Tap{" "}
                <span className="font-semibold text-orange-300">
                  Share Live Location
                </span>{" "}
                above to drop your live pin.
              </div>
            </div>
          )}
        </div>

        {/* Active Sharers List */}
        <div className="flex max-h-56 w-full flex-col border-t border-border bg-[#0f1116] lg:max-h-none lg:w-72 lg:border-l lg:border-t-0">
          <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
            <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
              <Users className="h-3.5 w-3.5 text-orange-400" />
              Live Sharers ({sharerList.length})
            </span>
          </div>

          <div className="flex-1 space-y-2 overflow-y-auto p-3">
            {sharerList.length === 0 ? (
              <p className="py-6 text-center text-xs text-zinc-500">
                Active members will appear here in real time.
              </p>
            ) : (
              sharerList.map((s) => {
                const isMe = s.userId === currentUser.id;
                const remaining = formatRemaining(s.expiresAt, now);
                return (
                  <div
                    key={s.userId}
                    className="rounded-xl border border-border bg-[#151821] p-2.5 transition-colors hover:border-orange-500/35"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => focusMember(s)}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
                      >
                        <UserAvatar name={s.name} image={s.image} size="sm" />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-white">
                            {s.name}{" "}
                            {isMe && (
                              <span className="text-orange-400">(You)</span>
                            )}
                          </p>
                          <p className="text-[10px] text-zinc-400">
                            Updated {formatAgo(s.updatedAt, now)}
                            {s.accuracy ? ` • ±${s.accuracy}m` : ""}
                          </p>
                        </div>
                      </button>

                      <a
                        href={`https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lng}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Open directions in Google Maps"
                        className="rounded-lg border border-border bg-[#0f1116] p-1.5 text-zinc-300 transition-colors hover:border-orange-500/40 hover:text-orange-300"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </div>
                    {remaining && (
                      <p className="mt-1.5 text-[10px] text-emerald-400">
                        Live • {remaining}
                      </p>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
