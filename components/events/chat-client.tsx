"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  createClient,
  type PubSubClient,
  type RealtimeChannel,
} from "@ably/pubsub-device";
import { format } from "date-fns";
import {
  ArrowDown,
  Ban,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  ImagePlus,
  Loader2,
  MapPin,
  MessageSquare,
  Navigation,
  Radio,
  Reply,
  Send,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  deleteChatMessageAction,
  markChatReadAction,
  sendChatMessageAction,
  type SerializedChatMessage,
} from "@/lib/actions/chat";
import {
  compressImageClientSide,
  formatFileSize,
} from "@/lib/image-compression";
import { runOfflineCapableAction } from "@/lib/offline-queue";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/ui/avatar";
import type { EventRoleType } from "@/generated/prisma/enums";

interface ChatMessageItem extends SerializedChatMessage {
  pendingOffline?: boolean;
}

interface PresenceMember {
  clientId: string;
  name: string;
}

interface AttachedImage {
  url: string;
  publicId: string;
}

const MAX_CHAT_IMAGES = 10;

export function ChatClient({
  eventId,
  eventTitle,
  currentUser,
  currentRole,
  initialMessages,
  initialFirstUnreadId,
  initialUnreadCount,
  ablyEnabled,
}: {
  eventId: string;
  eventTitle: string;
  currentUser: { id: string; name: string; image: string | null };
  currentRole: EventRoleType;
  initialMessages: SerializedChatMessage[];
  initialFirstUnreadId: string | null;
  initialUnreadCount: number;
  ablyEnabled: boolean;
}) {
  const router = useRouter();
  const [messages, setMessages] =
    React.useState<ChatMessageItem[]>(initialMessages);
  const [inputText, setInputText] = React.useState("");
  const [replyTo, setReplyTo] = React.useState<ChatMessageItem | null>(null);
  const [attachedImages, setAttachedImages] = React.useState<AttachedImage[]>(
    [],
  );
  const [uploadingImage, setUploadingImage] = React.useState(false);
  const [uploadProgress, setUploadProgress] = React.useState<{
    done: number;
    total: number;
  } | null>(null);
  const [sending, setSending] = React.useState(false);
  const [locationModalOpen, setLocationModalOpen] = React.useState(false);
  const [sharingLocationPin, setSharingLocationPin] = React.useState(false);
  const [deletingIds, setDeletingIds] = React.useState<Record<string, boolean>>(
    {},
  );
  const [confirmDeleteMsg, setConfirmDeleteMsg] =
    React.useState<ChatMessageItem | null>(null);
  const [lightbox, setLightbox] = React.useState<{
    urls: string[];
    index: number;
  } | null>(null);
  const [showUnreadBanner, setShowUnreadBanner] = React.useState(
    initialUnreadCount > 0,
  );
  const [newWhileScrolledUp, setNewWhileScrolledUp] = React.useState(0);

  // Realtime presence, connection & typing
  const [connected, setConnected] = React.useState(false);
  const [onlineMembers, setOnlineMembers] = React.useState<PresenceMember[]>(
    [],
  );
  const [typingUsers, setTypingUsers] = React.useState<Record<string, string>>(
    {},
  );

  const channelRef = React.useRef<RealtimeChannel | null>(null);
  const scrollContainerRef = React.useRef<HTMLDivElement>(null);
  const unreadDividerRef = React.useRef<HTMLDivElement>(null);
  const bottomRef = React.useRef<HTMLDivElement>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const lastTypingEmitRef = React.useRef<number>(0);
  const lastReadMarkRef = React.useRef<number>(0);
  const isNearBottomRef = React.useRef<boolean>(!initialFirstUnreadId);
  const didInitialScrollRef = React.useRef<boolean>(false);
  const typingTimersRef = React.useRef<
    Record<string, ReturnType<typeof setTimeout>>
  >({});

  const canModerate = currentRole === "OWNER" || currentRole === "ADMIN";

  const markAsRead = React.useCallback(
    (force = false) => {
      const now = Date.now();
      if (!force && now - lastReadMarkRef.current < 3000) return;
      lastReadMarkRef.current = now;
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("meetuplex:chat-read", { detail: { eventId } }),
        );
      }
      void markChatReadAction(eventId).catch(() => undefined);
    },
    [eventId],
  );

  // Initial scroll: jump directly to first unread message if returning with unread messages, otherwise bottom
  React.useEffect(() => {
    if (didInitialScrollRef.current) return;
    didInitialScrollRef.current = true;

    if (initialFirstUnreadId && unreadDividerRef.current) {
      unreadDividerRef.current.scrollIntoView({
        behavior: "auto",
        block: "center",
      });
    } else {
      bottomRef.current?.scrollIntoView({ behavior: "auto" });
    }

    // Mark chat read on visit & clear sidebar badge immediately
    markAsRead(true);
  }, [initialFirstUnreadId, markAsRead]);

  // Handle scroll tracking to detect whether user is near bottom
  function handleMessagesScroll() {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom <= 140;
    isNearBottomRef.current = nearBottom;
    if (nearBottom) {
      if (newWhileScrolledUp > 0) setNewWhileScrolledUp(0);
      if (showUnreadBanner) setShowUnreadBanner(false);
      markAsRead();
    }
  }

  function scrollToLatest() {
    setNewWhileScrolledUp(0);
    setShowUnreadBanner(false);
    isNearBottomRef.current = true;
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    markAsRead(true);
  }

  // Connect Ably Realtime with scoped server token (deferred 50ms to survive React 19 StrictMode double-mount cleanly)
  React.useEffect(() => {
    if (!ablyEnabled) return;

    let disposed = false;
    let client: PubSubClient | null = null;
    let channel: RealtimeChannel | null = null;

    const connectTimer = setTimeout(() => {
      if (disposed) return;

      const realtime = createClient({
        clientId: currentUser.id,
        authUrl: `/api/events/${eventId}/chat/auth`,
        authMethod: "GET",
        autoConnect: true,
      });
      client = realtime;

      const ch = realtime.channels.get(`event:${eventId}`);
      channel = ch;
      channelRef.current = ch;

      const syncPresence = async () => {
        if (disposed || ch.state !== "attached") return;
        try {
          const members = await ch.presence.get();
          if (disposed) return;
          const unique = new Map<string, PresenceMember>();
          for (const m of members) {
            if (m.clientId) {
              const name =
                typeof m.data === "object" && m.data !== null && "name" in m.data
                  ? String((m.data as { name: string }).name)
                  : "Member";
              unique.set(m.clientId, { clientId: m.clientId, name });
            }
          }
          setOnlineMembers(Array.from(unique.values()));
        } catch {
          // ignore presence fetch errors during disconnect/unmount
        }
      };

      const onConnected = () => {
        if (disposed) return;
        setConnected(true);
        void ch
          .attach()
          .then(async () => {
            if (disposed) return;
            await ch.presence
              .enter({ name: currentUser.name })
              .catch(() => undefined);
            if (!disposed) void syncPresence();
          })
          .catch(() => undefined);
      };

      realtime.connection.on("connected", onConnected);
      realtime.connection.on(
        ["disconnected", "suspended", "failed", "closed"],
        () => {
          if (!disposed) setConnected(false);
        },
      );

      void ch.presence
        .subscribe(["enter", "leave", "update"], () => {
          if (!disposed) void syncPresence();
        })
        .catch(() => undefined);

      void ch
        .subscribe("message.new", (msg) => {
          if (disposed) return;
          const incoming = msg.data as SerializedChatMessage | undefined;
          if (!incoming?.id) return;
          let added = false;
          setMessages((prev) => {
            if (prev.some((m) => m.id === incoming.id)) return prev;
            added = true;
            return [...prev, incoming];
          });
          if (added) {
            if (
              incoming.senderId === currentUser.id ||
              isNearBottomRef.current
            ) {
              requestAnimationFrame(() => {
                bottomRef.current?.scrollIntoView({ behavior: "smooth" });
              });
              markAsRead();
            } else {
              setNewWhileScrolledUp((c) => c + 1);
            }
          }
        })
        .catch(() => undefined);

      void ch
        .subscribe("message.delete", (msg) => {
          if (disposed) return;
          const payload = msg.data as
            | { id?: string; deletedAt?: string; deletedByName?: string }
            | undefined;
          if (!payload?.id) return;
          const deletedAt = payload.deletedAt ?? new Date().toISOString();
          setMessages((prev) =>
            prev.map((m) =>
              m.id === payload.id
                ? {
                    ...m,
                    content: "",
                    imageUrl: null,
                    imageUrls: [],
                    deletedAt,
                    deletedByName: payload.deletedByName ?? m.senderName,
                  }
                : m,
            ),
          );
        })
        .catch(() => undefined);

      void ch
        .subscribe("typing", (msg) => {
          if (disposed) return;
          const data = msg.data as { userId?: string; name?: string } | undefined;
          if (!data?.userId || data.userId === currentUser.id) return;
          const uid = data.userId;
          const uname = data.name || "Someone";
          setTypingUsers((prev) => ({ ...prev, [uid]: uname }));

          if (typingTimersRef.current[uid]) {
            clearTimeout(typingTimersRef.current[uid]);
          }
          typingTimersRef.current[uid] = setTimeout(() => {
            if (disposed) return;
            setTypingUsers((prev) => {
              const next = { ...prev };
              delete next[uid];
              return next;
            });
          }, 3500);
        })
        .catch(() => undefined);

      void ch
        .subscribe("typing.stop", (msg) => {
          if (disposed) return;
          const data = msg.data as { userId?: string } | undefined;
          if (!data?.userId || data.userId === currentUser.id) return;
          const uid = data.userId;
          if (typingTimersRef.current[uid]) {
            clearTimeout(typingTimersRef.current[uid]);
            delete typingTimersRef.current[uid];
          }
          setTypingUsers((prev) => {
            if (!(uid in prev)) return prev;
            const next = { ...prev };
            delete next[uid];
            return next;
          });
        })
        .catch(() => undefined);
    }, 50);

    return () => {
      disposed = true;
      clearTimeout(connectTimer);

      for (const timer of Object.values(typingTimersRef.current)) {
        clearTimeout(timer);
      }
      typingTimersRef.current = {};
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
          // ignore close errors on unmount
        }
      };

      try {
        ch?.unsubscribe();
        ch?.presence.unsubscribe();
        if (ch && ch.state === "attached") {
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
  }, [ablyEnabled, eventId, currentUser.id, currentUser.name, markAsRead]);

  function emitTyping() {
    const now = Date.now();
    if (now - lastTypingEmitRef.current < 1500) return;
    lastTypingEmitRef.current = now;
    if (channelRef.current && connected) {
      void channelRef.current
        .publish("typing", {
          userId: currentUser.id,
          name: currentUser.name,
        })
        .catch(() => undefined);
    }
  }

  function emitTypingStop() {
    lastTypingEmitRef.current = 0;
    if (channelRef.current && connected) {
      void channelRef.current
        .publish("typing.stop", {
          userId: currentUser.id,
        })
        .catch(() => undefined);
    }
  }

  async function handleImagePick(e: React.ChangeEvent<HTMLInputElement>) {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    if (!navigator.onLine) {
      toast.error("Image uploads require an internet connection.");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    const remainingSlots = MAX_CHAT_IMAGES - attachedImages.length;
    if (remainingSlots <= 0) {
      toast.error(`You can attach up to ${MAX_CHAT_IMAGES} images per message.`);
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    const selectedFiles = Array.from(fileList);
    if (selectedFiles.length > remainingSlots) {
      toast.info(
        `Maximum ${MAX_CHAT_IMAGES} images per message — uploading first ${remainingSlots}.`,
      );
    }
    const filesToUpload = selectedFiles.slice(0, remainingSlots);

    setUploadingImage(true);
    setUploadProgress({ done: 0, total: filesToUpload.length });

    let totalOrig = 0;
    let totalComp = 0;
    let succeeded = 0;
    let failed = 0;
    const uploaded: AttachedImage[] = [];

    try {
      // Process in batches of 3 for speed without overwhelming mobile memory
      const BATCH_SIZE = 3;
      for (let i = 0; i < filesToUpload.length; i += BATCH_SIZE) {
        const batch = filesToUpload.slice(i, i + BATCH_SIZE);
        await Promise.all(
          batch.map(async (rawFile) => {
            try {
              const { file, originalBytes, compressedBytes } =
                await compressImageClientSide(rawFile, "cover");

              const fd = new FormData();
              fd.append("file", file);
              fd.append("purpose", "chat");
              fd.append("eventId", eventId);

              const res = await fetch("/api/upload", {
                method: "POST",
                body: fd,
              });
              const data = (await res.json()) as {
                url?: string;
                publicId?: string;
                error?: string;
              };
              if (!res.ok || !data.url) {
                failed += 1;
                return;
              }
              totalOrig += originalBytes;
              totalComp += compressedBytes;
              succeeded += 1;
              uploaded.push({
                url: data.url,
                publicId: data.publicId ?? "",
              });
            } catch {
              failed += 1;
            } finally {
              setUploadProgress((prev) =>
                prev ? { ...prev, done: prev.done + 1 } : null,
              );
            }
          }),
        );
      }

      if (uploaded.length > 0) {
        setAttachedImages((prev) =>
          [...prev, ...uploaded].slice(0, MAX_CHAT_IMAGES),
        );
        toast.success(
          succeeded === 1
            ? `Attached 1 image (${formatFileSize(totalOrig)} → ${formatFileSize(totalComp)})`
            : `Attached ${succeeded} images (${formatFileSize(totalOrig)} → ${formatFileSize(totalComp)})`,
        );
      }
      if (failed > 0) {
        toast.error(
          `${failed} image${failed === 1 ? "" : "s"} failed to upload.`,
        );
      }
    } finally {
      setUploadingImage(false);
      setUploadProgress(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (sending || uploadingImage) return;

    const cleanText = inputText.trim();
    if (!cleanText && attachedImages.length === 0) return;

    setSending(true);
    emitTypingStop();
    const imageUrls = attachedImages.map((img) => img.url);
    const imagePublicIds = attachedImages.map((img) => img.publicId);

    const payload = {
      content: cleanText,
      imageUrl: imageUrls[0] || "",
      imagePublicId: imagePublicIds[0] || "",
      imageUrls,
      imagePublicIds,
      replyToId: replyTo?.id || "",
    };

    const tempId = `temp-${Date.now()}`;
    const optimisticMsg: ChatMessageItem = {
      id: tempId,
      eventId,
      senderId: currentUser.id,
      senderName: currentUser.name,
      senderImage: currentUser.image,
      senderRole: currentRole,
      content: cleanText,
      imageUrl: imageUrls[0] || null,
      imageUrls,
      deletedAt: null,
      deletedByName: null,
      replyTo: replyTo
        ? {
            id: replyTo.id,
            senderName: replyTo.senderName,
            content: replyTo.content,
            imageUrl: replyTo.imageUrl,
            imageCount:
              replyTo.imageUrls?.length > 0
                ? replyTo.imageUrls.length
                : replyTo.imageUrl
                  ? 1
                  : 0,
            deletedAt: replyTo.deletedAt,
          }
        : null,
      createdAt: new Date().toISOString(),
      pendingOffline: !navigator.onLine,
    };

    // Instant optimistic append & scroll to bottom
    setMessages((prev) => [...prev, optimisticMsg]);
    setInputText("");
    setAttachedImages([]);
    setReplyTo(null);
    setNewWhileScrolledUp(0);
    setShowUnreadBanner(false);
    isNearBottomRef.current = true;
    requestAnimationFrame(() => {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    });

    const savedRef: { current: SerializedChatMessage | null } = { current: null };
    const res = await runOfflineCapableAction({
      onlineAction: async () => {
        const actionRes = await sendChatMessageAction(eventId, payload);
        if (actionRes.ok && actionRes.data) {
          savedRef.current = actionRes.data;
        }
        return actionRes;
      },
      offline: {
        type: "chat.send",
        eventId,
        payload,
        label: cleanText
          ? `Send chat: "${cleanText.slice(0, 40)}"`
          : "Send chat message",
      },
    });

    setSending(false);

    if (!res.ok) {
      // Roll back optimistic bubble
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setInputText(cleanText);
      toast.error(res.error);
      return;
    }

    if (res.queuedOffline) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === tempId ? { ...m, pendingOffline: true } : m,
        ),
      );
      toast.info("Message saved offline — will send automatically when online.");
    } else if (savedRef.current) {
      const confirmed = savedRef.current;
      setMessages((prev) => {
        // Replace temp bubble or drop if Ably already delivered the confirmed ID
        const alreadyExists = prev.some((m) => m.id === confirmed.id);
        if (alreadyExists) {
          return prev.filter((m) => m.id !== tempId);
        }
        return prev.map((m) => (m.id === tempId ? confirmed : m));
      });
    }
  }

  async function sendQuickTextMessage(cleanText: string): Promise<boolean> {
    if (sending) return false;
    setSending(true);
    emitTypingStop();
    const payload = {
      content: cleanText,
      imageUrl: "",
      imagePublicId: "",
      replyToId: "",
    };

    const tempId = `temp-${Date.now()}`;
    const optimisticMsg: ChatMessageItem = {
      id: tempId,
      eventId,
      senderId: currentUser.id,
      senderName: currentUser.name,
      senderImage: currentUser.image,
      senderRole: currentRole,
      content: cleanText,
      imageUrl: null,
      imageUrls: [],
      deletedAt: null,
      deletedByName: null,
      replyTo: null,
      createdAt: new Date().toISOString(),
      pendingOffline: !navigator.onLine,
    };

    setMessages((prev) => [...prev, optimisticMsg]);
    isNearBottomRef.current = true;
    requestAnimationFrame(() => {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    });

    const savedRef: { current: SerializedChatMessage | null } = { current: null };
    const res = await runOfflineCapableAction({
      onlineAction: async () => {
        const actionRes = await sendChatMessageAction(eventId, payload);
        if (actionRes.ok && actionRes.data) {
          savedRef.current = actionRes.data;
        }
        return actionRes;
      },
      offline: {
        type: "chat.send",
        eventId,
        payload,
        label: "Share location in chat",
      },
    });

    setSending(false);

    if (!res.ok) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      toast.error(res.error);
      return false;
    }

    if (res.queuedOffline) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === tempId ? { ...m, pendingOffline: true } : m,
        ),
      );
      toast.info("Location saved offline — will send when online.");
    } else if (savedRef.current) {
      const confirmed = savedRef.current;
      setMessages((prev) => {
        const alreadyExists = prev.some((m) => m.id === confirmed.id);
        if (alreadyExists) return prev.filter((m) => m.id !== tempId);
        return prev.map((m) => (m.id === tempId ? confirmed : m));
      });
    }
    return true;
  }

  async function handleStartLiveLocation() {
    setLocationModalOpen(false);
    await sendQuickTextMessage(
      `📍 Live Location: Started sharing live location on the Live Map`,
    );
    router.push(`/events/${eventId}/map?autostart=1`);
  }

  function handleSendCurrentPin() {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      toast.error("Your browser does not support GPS geolocation.");
      return;
    }
    setSharingLocationPin(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude.toFixed(6);
        const lng = pos.coords.longitude.toFixed(6);
        setSharingLocationPin(false);
        setLocationModalOpen(false);
        await sendQuickTextMessage(
          `📍 Location Pin: https://www.google.com/maps?q=${lat},${lng}`,
        );
      },
      (err) => {
        setSharingLocationPin(false);
        if (err.code === err.PERMISSION_DENIED) {
          toast.error("Location permission denied.");
        } else {
          toast.error("Could not get your current GPS location.");
        }
      },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }

  async function handleConfirmDelete() {
    if (!confirmDeleteMsg) return;
    const msgId = confirmDeleteMsg.id;
    if (deletingIds[msgId] || msgId.startsWith("temp-")) return;

    const previous = messages.find((m) => m.id === msgId);
    const optimisticDeletedAt = new Date().toISOString();

    setDeletingIds((prev) => ({ ...prev, [msgId]: true }));
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId
          ? {
              ...m,
              content: "",
              imageUrl: null,
              imageUrls: [],
              deletedAt: optimisticDeletedAt,
              deletedByName: currentUser.name,
            }
          : m,
      ),
    );
    setConfirmDeleteMsg(null);

    const res = await deleteChatMessageAction(eventId, msgId);

    setDeletingIds((prev) => {
      const next = { ...prev };
      delete next[msgId];
      return next;
    });

    if (!res.ok) {
      if (previous) {
        setMessages((prev) =>
          prev.map((m) => (m.id === msgId ? previous : m)),
        );
      }
      toast.error(res.error);
      return;
    }

    if (res.data) {
      const { deletedAt, deletedByName } = res.data;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                content: "",
                imageUrl: null,
                imageUrls: [],
                deletedAt,
                deletedByName,
              }
            : m,
        ),
      );
    }
    toast.success("Message deleted");
  }

  const typingNames = Object.values(typingUsers);

  return (
    <div className="flex h-[calc(100vh-8rem)] flex-col overflow-hidden rounded-3xl border border-border bg-[#13151b] lg:h-[calc(100vh-4.5rem)]">
      {/* Chat Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-[#0f1116] px-4 py-3.5 sm:px-6">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-500/15 text-orange-400">
            <MessageSquare className="h-4 w-4" />
          </div>
          <div>
            <h1 className="text-sm font-bold text-white sm:text-base">
              {eventTitle} Chat
            </h1>
            <p className="text-[11px] text-zinc-400">
              Private room for joined event members
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link href={`/events/${eventId}/map`}>
              <MapPin className="h-3.5 w-3.5 text-orange-400" />
              <span className="hidden sm:inline">Live Map</span>
            </Link>
          </Button>
          {connected ? (
            <Badge variant="success" className="gap-1.5">
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
              <Wifi className="h-3 w-3" />
              {Math.max(1, onlineMembers.length)} online
            </Badge>
          ) : (
            <Badge variant="secondary" className="gap-1.5">
              <WifiOff className="h-3 w-3 text-zinc-400" />
              {ablyEnabled ? "Connecting..." : "Offline / Polling"}
            </Badge>
          )}
        </div>
      </div>

      {/* Unread Return Banner */}
      {showUnreadBanner && initialUnreadCount > 0 && (
        <div className="flex items-center justify-between gap-2 border-b border-orange-500/25 bg-orange-500/10 px-4 py-2 text-xs text-orange-200 sm:px-6">
          <span className="font-medium">
            {initialUnreadCount} unread message
            {initialUnreadCount === 1 ? "" : "s"} since your last visit
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={scrollToLatest}
              className="inline-flex items-center gap-1 rounded-lg bg-orange-500 px-2.5 py-1 text-[11px] font-semibold text-zinc-950 transition-colors hover:bg-orange-400 cursor-pointer"
            >
              Jump to latest
              <ArrowDown className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => setShowUnreadBanner(false)}
              className="rounded p-0.5 text-orange-300/80 hover:bg-orange-500/20 hover:text-orange-100 cursor-pointer"
              aria-label="Dismiss unread banner"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Messages Stream */}
      <div className="relative flex-1 overflow-hidden">
        <div
          ref={scrollContainerRef}
          onScroll={handleMessagesScroll}
          className="h-full space-y-3.5 overflow-y-auto px-4 py-5 sm:px-6"
        >
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-500/12 text-orange-400">
              <MessageSquare className="h-6 w-6" />
            </div>
            <p className="text-sm font-semibold text-white">
              Start the conversation
            </p>
            <p className="mt-1 max-w-xs text-xs text-zinc-400">
              Coordinate plans, share photos, or drop quick updates with
              everyone in {eventTitle}.
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isMine = msg.senderId === currentUser.id;
            const isDeleted = Boolean(msg.deletedAt);
            const isFirstUnread =
              initialFirstUnreadId !== null && msg.id === initialFirstUnreadId;
            const canDelete =
              !isDeleted && !msg.id.startsWith("temp-") && (isMine || canModerate);

            const unreadDivider = isFirstUnread ? (
              <div
                ref={unreadDividerRef}
                className="my-3 flex items-center gap-3 py-1"
              >
                <div className="h-px flex-1 bg-orange-500/45" />
                <span className="rounded-full border border-orange-500/40 bg-orange-500/15 px-3 py-0.5 text-[11px] font-semibold text-orange-300">
                  {initialUnreadCount > 0
                    ? `${initialUnreadCount} unread message${initialUnreadCount === 1 ? "" : "s"}`
                    : "New messages"}
                </span>
                <div className="h-px flex-1 bg-orange-500/45" />
              </div>
            ) : null;

            if (isDeleted) {
              const deleterName = msg.deletedByName || msg.senderName;
              return (
                <React.Fragment key={msg.id}>
                  {unreadDivider}
                  <div
                    className={`flex items-end gap-2.5 ${
                      isMine ? "flex-row-reverse" : "flex-row"
                    }`}
                  >
                    {!isMine && (
                      <UserAvatar
                        name={msg.senderName}
                        image={msg.senderImage}
                        size="sm"
                      />
                    )}
                    <div
                      className={`flex max-w-[82%] flex-col sm:max-w-[70%] ${
                        isMine ? "items-end" : "items-start"
                      }`}
                    >
                      <div className="inline-flex items-center gap-1.5 rounded-2xl border border-dashed border-zinc-700/80 bg-[#14171f] px-3.5 py-2 text-xs italic text-zinc-400">
                        <Ban className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                        <span>{deleterName} has deleted a message</span>
                      </div>
                      <div
                        className={`mt-1 px-1 text-[10px] text-zinc-500 ${
                          isMine ? "text-right" : "text-left"
                        }`}
                      >
                        {format(new Date(msg.createdAt), "h:mm a")}
                      </div>
                    </div>
                  </div>
                </React.Fragment>
              );
            }

            return (
              <React.Fragment key={msg.id}>
                {unreadDivider}
                <div
                  className={`group flex items-end gap-2.5 ${
                    isMine ? "flex-row-reverse" : "flex-row"
                  }`}
                >
                {!isMine && (
                  <UserAvatar
                    name={msg.senderName}
                    image={msg.senderImage}
                    size="sm"
                  />
                )}

                <div
                  className={`flex max-w-[82%] flex-col sm:max-w-[70%] ${
                    isMine ? "items-end" : "items-start"
                  }`}
                >
                  {!isMine && (
                    <div className="mb-1 flex items-center gap-1.5 px-1">
                      <span className="text-[11px] font-semibold text-zinc-300">
                        {msg.senderName}
                      </span>
                      {msg.senderRole !== "MEMBER" && (
                        <span className="rounded bg-orange-500/15 px-1.5 py-0.2 text-[9px] font-semibold text-orange-300">
                          {msg.senderRole}
                        </span>
                      )}
                    </div>
                  )}

                  <div
                    className={`rounded-2xl px-3.5 py-2.5 text-sm shadow-sm ${
                      isMine
                        ? "rounded-br-sm bg-orange-500 text-zinc-950"
                        : "rounded-bl-sm border border-border bg-[#191c24] text-zinc-100"
                    }`}
                  >
                    {msg.replyTo && (
                      <div
                        className={`mb-2 rounded-lg border-l-2 px-2.5 py-1 text-xs ${
                          isMine
                            ? "border-zinc-950/50 bg-black/15 text-zinc-900"
                            : "border-orange-400 bg-black/30 text-zinc-300"
                        }`}
                      >
                        <p className="font-semibold">{msg.replyTo.senderName}</p>
                        <p className="line-clamp-1 opacity-85">
                          {msg.replyTo.deletedAt
                            ? "Message was deleted"
                            : msg.replyTo.content ||
                              (msg.replyTo.imageCount > 1
                                ? `📷 ${msg.replyTo.imageCount} images`
                                : "📷 Image")}
                        </p>
                      </div>
                    )}

                    {(() => {
                      const msgImages =
                        msg.imageUrls && msg.imageUrls.length > 0
                          ? msg.imageUrls
                          : msg.imageUrl
                            ? [msg.imageUrl]
                            : [];
                      if (msgImages.length === 0) return null;

                      if (msgImages.length === 1) {
                        return (
                          <button
                            type="button"
                            onClick={() =>
                              setLightbox({ urls: msgImages, index: 0 })
                            }
                            className="mb-1.5 block overflow-hidden rounded-xl border border-black/15 cursor-pointer"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={msgImages[0]}
                              alt="Chat attachment"
                              className="max-h-64 w-auto max-w-full object-cover transition-transform hover:scale-[1.02]"
                            />
                          </button>
                        );
                      }

                      return (
                        <div
                          className={`mb-1.5 grid gap-1.5 ${
                            msgImages.length === 2
                              ? "grid-cols-2"
                              : "grid-cols-2 sm:grid-cols-3"
                          }`}
                        >
                          {msgImages.map((url, idx) => (
                            <button
                              key={`${msg.id}-img-${idx}`}
                              type="button"
                              onClick={() =>
                                setLightbox({ urls: msgImages, index: idx })
                              }
                              className="group/img relative aspect-square overflow-hidden rounded-xl border border-black/15 bg-black/20 cursor-pointer"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={url}
                                alt={`Chat attachment ${idx + 1}`}
                                className="h-full w-full object-cover transition-transform group-hover/img:scale-105"
                              />
                            </button>
                          ))}
                        </div>
                      );
                    })()}

                    {msg.content &&
                      (() => {
                        const isLiveLocation = msg.content.startsWith(
                          "📍 Live Location:",
                        );
                        const pinMatch = msg.content.match(
                          /^📍 Location Pin:\s*(https:\/\/www\.google\.com\/maps\?q=([-\d.]+),([-\d.]+))/,
                        );

                        if (isLiveLocation) {
                          return (
                            <div
                              className={`flex flex-col gap-2 rounded-xl border p-2.5 ${
                                isMine
                                  ? "border-zinc-950/20 bg-black/15 text-zinc-950"
                                  : "border-orange-500/30 bg-[#13151b] text-zinc-100"
                              }`}
                            >
                              <div className="flex items-center gap-2">
                                <div
                                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                                    isMine
                                      ? "bg-zinc-950/15 text-zinc-950"
                                      : "bg-emerald-500/15 text-emerald-400"
                                  }`}
                                >
                                  <Radio className="h-4 w-4 animate-pulse" />
                                </div>
                                <div className="min-w-0">
                                  <p className="text-xs font-bold">
                                    Live Location Sharing
                                  </p>
                                  <p className="text-[11px] opacity-80">
                                    Track live movement on the event map
                                  </p>
                                </div>
                              </div>
                              <Link
                                href={`/events/${eventId}/map`}
                                className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                                  isMine
                                    ? "bg-zinc-950 text-orange-300 hover:bg-zinc-900"
                                    : "bg-orange-500 text-zinc-950 hover:bg-orange-400"
                                }`}
                              >
                                <MapPin className="h-3.5 w-3.5" />
                                Open Live Map
                              </Link>
                            </div>
                          );
                        }

                        if (pinMatch) {
                          const mapsUrl = pinMatch[1];
                          const coords = `${Number(pinMatch[2]).toFixed(4)}, ${Number(pinMatch[3]).toFixed(4)}`;
                          return (
                            <div
                              className={`flex flex-col gap-2 rounded-xl border p-2.5 ${
                                isMine
                                  ? "border-zinc-950/20 bg-black/15 text-zinc-950"
                                  : "border-border bg-[#13151b] text-zinc-100"
                              }`}
                            >
                              <div className="flex items-center gap-2">
                                <div
                                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                                    isMine
                                      ? "bg-zinc-950/15 text-zinc-950"
                                      : "bg-orange-500/15 text-orange-400"
                                  }`}
                                >
                                  <MapPin className="h-4 w-4" />
                                </div>
                                <div className="min-w-0">
                                  <p className="text-xs font-bold">
                                    Shared Location Pin
                                  </p>
                                  <p className="font-mono text-[10px] opacity-80">
                                    {coords}
                                  </p>
                                </div>
                              </div>
                              <a
                                href={mapsUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                                  isMine
                                    ? "bg-zinc-950 text-orange-300 hover:bg-zinc-900"
                                    : "bg-orange-500 text-zinc-950 hover:bg-orange-400"
                                }`}
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                                Open in Google Maps
                              </a>
                            </div>
                          );
                        }

                        return (
                          <p className="whitespace-pre-wrap break-words leading-relaxed">
                            {msg.content}
                          </p>
                        );
                      })()}
                  </div>

                  <div
                    className={`mt-1 flex items-center gap-2 px-1 text-[10px] text-zinc-500 ${
                      isMine ? "flex-row-reverse" : "flex-row"
                    }`}
                  >
                    <span>{format(new Date(msg.createdAt), "h:mm a")}</span>
                    {msg.pendingOffline && (
                      <span className="inline-flex items-center gap-0.5 text-amber-400">
                        <Clock className="h-2.5 w-2.5" />
                        Pending sync
                      </span>
                    )}

                    <div className="flex items-center gap-1 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100">
                      <button
                        type="button"
                        onClick={() => setReplyTo(msg)}
                        title="Reply"
                        className="rounded p-0.5 text-zinc-400 hover:bg-secondary hover:text-white cursor-pointer"
                      >
                        <Reply className="h-3 w-3" />
                      </button>
                      {canDelete && (
                        <button
                          type="button"
                          disabled={Boolean(deletingIds[msg.id])}
                          onClick={() => setConfirmDeleteMsg(msg)}
                          title="Delete message"
                          className="rounded p-0.5 text-zinc-400 hover:bg-red-500/15 hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
              </React.Fragment>
            );
          })
        )}
        <div ref={bottomRef} />
        </div>

        {/* Floating Jump to Latest button when scrolled up */}
        {newWhileScrolledUp > 0 && (
          <button
            type="button"
            onClick={scrollToLatest}
            className="absolute bottom-3 left-1/2 z-10 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-orange-400/50 bg-orange-500 px-3.5 py-1.5 text-xs font-semibold text-zinc-950 shadow-lg transition-transform hover:scale-105 hover:bg-orange-400 cursor-pointer"
          >
            <ArrowDown className="h-3.5 w-3.5" />
            {newWhileScrolledUp} new message
            {newWhileScrolledUp === 1 ? "" : "s"}
          </button>
        )}
      </div>

      {/* Animated Typing Indicator */}
      {typingNames.length > 0 && (
        <div className="flex items-center gap-2 border-t border-border/50 bg-[#111319] px-4 py-1.5 text-xs text-orange-300 sm:px-5">
          <span className="inline-flex items-center gap-1" aria-hidden="true">
            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-orange-400 [animation-delay:0ms]" />
            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-orange-400 [animation-delay:150ms]" />
            <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-orange-400 [animation-delay:300ms]" />
          </span>
          <span className="truncate font-medium">
            {typingNames.length === 1
              ? `${typingNames[0]} is typing...`
              : typingNames.length === 2
                ? `${typingNames[0]} and ${typingNames[1]} are typing...`
                : `${typingNames[0]}, ${typingNames[1]} and ${typingNames.length - 2} other${typingNames.length - 2 === 1 ? "" : "s"} are typing...`}
          </span>
        </div>
      )}

      {/* Reply / Multi-Image Preview Strip */}
      {(replyTo || attachedImages.length > 0 || uploadProgress) && (
        <div className="space-y-2 border-t border-border bg-[#0f1116] px-4 py-2.5">
          {replyTo && (
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 border-l-2 border-orange-400 pl-2.5 text-xs">
                <p className="font-semibold text-orange-300">
                  Replying to {replyTo.senderName}
                </p>
                <p className="truncate text-zinc-400">
                  {replyTo.content ||
                    (replyTo.imageUrls?.length > 1
                      ? `📷 ${replyTo.imageUrls.length} images`
                      : "📷 Image")}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReplyTo(null)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-secondary hover:text-white cursor-pointer"
                aria-label="Cancel reply"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {(attachedImages.length > 0 || uploadProgress) && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-zinc-400">
                <span>
                  {uploadProgress
                    ? `Compressing & uploading ${uploadProgress.done}/${uploadProgress.total}...`
                    : `${attachedImages.length}/${MAX_CHAT_IMAGES} image${attachedImages.length === 1 ? "" : "s"} attached`}
                </span>
                {attachedImages.length > 0 && !uploadingImage && (
                  <button
                    type="button"
                    onClick={() => setAttachedImages([])}
                    className="text-zinc-400 hover:text-red-400 cursor-pointer"
                  >
                    Clear all
                  </button>
                )}
              </div>

              {attachedImages.length > 0 && (
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {attachedImages.map((img, idx) => (
                    <div
                      key={`${img.url}-${idx}`}
                      className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-border bg-[#13151b]"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={img.url}
                        alt={`Attachment ${idx + 1}`}
                        className="h-full w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setAttachedImages((prev) =>
                            prev.filter((_, i) => i !== idx),
                          )
                        }
                        aria-label={`Remove image ${idx + 1}`}
                        className="absolute right-0.5 top-0.5 rounded-full bg-black/75 p-0.5 text-zinc-200 hover:bg-red-500 hover:text-white cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Composer Bar */}
      <form
        onSubmit={handleSend}
        className="flex items-center gap-2 border-t border-border bg-[#0f1116] px-3 py-3 sm:px-4"
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/avif,image/webp,image/jpeg,image/png,image/gif"
          onChange={handleImagePick}
          className="hidden"
        />

        <Button
          type="button"
          size="icon"
          variant="outline"
          disabled={
            uploadingImage ||
            sending ||
            attachedImages.length >= MAX_CHAT_IMAGES
          }
          onClick={() => fileInputRef.current?.click()}
          title={`Attach up to ${MAX_CHAT_IMAGES} images (auto-compressed to AVIF < 100KB)`}
        >
          {uploadingImage ? (
            <Loader2 className="h-4 w-4 animate-spin text-orange-400" />
          ) : (
            <ImagePlus className="h-4 w-4 text-orange-400" />
          )}
        </Button>

        <Button
          type="button"
          size="icon"
          variant="outline"
          disabled={sending || sharingLocationPin}
          onClick={() => setLocationModalOpen(true)}
          title="Share live location or GPS pin"
        >
          <MapPin className="h-4 w-4 text-orange-400" />
        </Button>

        <input
          type="text"
          value={inputText}
          onChange={(e) => {
            const val = e.target.value;
            setInputText(val);
            if (val.trim()) {
              emitTyping();
            } else {
              emitTypingStop();
            }
          }}
          onBlur={emitTypingStop}
          placeholder="Write a message..."
          maxLength={2000}
          className="flex h-10 flex-1 rounded-xl border border-input bg-[#13151b] px-3.5 text-sm text-white placeholder:text-zinc-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
        />

        <Button
          type="submit"
          size="icon"
          disabled={
            sending ||
            uploadingImage ||
            (!inputText.trim() && attachedImages.length === 0)
          }
          title="Send message"
        >
          {sending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Send className="h-4 w-4" />
          )}
        </Button>
      </form>

      {/* Share Location Modal */}
      {locationModalOpen && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
          onClick={() => !sharingLocationPin && setLocationModalOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-border bg-[#14171f] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-500/15 text-orange-400">
                  <MapPin className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-white">
                    Share Location
                  </h2>
                  <p className="text-[11px] text-zinc-400">
                    Visible only to members of {eventTitle}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={sharingLocationPin}
                onClick={() => setLocationModalOpen(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-secondary hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-2.5">
              <button
                type="button"
                disabled={sending || sharingLocationPin}
                onClick={handleStartLiveLocation}
                className="flex w-full items-center gap-3 rounded-xl border border-orange-500/35 bg-orange-500/10 p-3 text-left transition-colors hover:bg-orange-500/15 cursor-pointer"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-500/20 text-orange-400">
                  <Navigation className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-white">
                    Share Live Location
                  </p>
                  <p className="text-xs text-zinc-400">
                    Announces in chat & opens real-time tracking on Live Map
                  </p>
                </div>
              </button>

              <button
                type="button"
                disabled={sending || sharingLocationPin}
                onClick={handleSendCurrentPin}
                className="flex w-full items-center gap-3 rounded-xl border border-border bg-[#191c24] p-3 text-left transition-colors hover:border-zinc-600 cursor-pointer"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-secondary text-zinc-200">
                  {sharingLocationPin ? (
                    <Loader2 className="h-5 w-5 animate-spin text-orange-400" />
                  ) : (
                    <MapPin className="h-5 w-5 text-orange-400" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-white">
                    {sharingLocationPin
                      ? "Getting GPS coordinates..."
                      : "Send Current Location Pin"}
                  </p>
                  <p className="text-xs text-zinc-400">
                    Drops a one-time Google Maps pin right in chat
                  </p>
                </div>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDeleteMsg && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
          onClick={() => setConfirmDeleteMsg(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-border bg-[#14171f] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-500/15 text-red-400">
                <Trash2 className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="text-base font-bold text-white">
                  Delete message?
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                  This will remove the message content for everyone and show{" "}
                  <span className="font-medium text-zinc-200">
                    &ldquo;{currentUser.name} has deleted a message&rdquo;
                  </span>{" "}
                  in its place.
                </p>
              </div>
            </div>

            {confirmDeleteMsg.content && (
              <div className="mt-3.5 rounded-xl border border-border bg-[#0f1116] px-3 py-2 text-xs text-zinc-300">
                <p className="line-clamp-3 whitespace-pre-wrap break-words">
                  {confirmDeleteMsg.content}
                </p>
              </div>
            )}

            <div className="mt-5 flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setConfirmDeleteMsg(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={handleConfirmDelete}
              >
                Delete message
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Full-Size Image Lightbox with Multi-Image Carousel */}
      {lightbox && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/85 p-4 backdrop-blur-xs"
          onClick={() => setLightbox(null)}
        >
          <button
            type="button"
            onClick={() => setLightbox(null)}
            className="absolute right-4 top-4 rounded-xl bg-zinc-900/90 p-2 text-zinc-200 hover:bg-zinc-800 cursor-pointer"
            aria-label="Close image preview"
          >
            <X className="h-5 w-5" />
          </button>

          {lightbox.urls.length > 1 && (
            <>
              <div className="absolute left-1/2 top-4 -translate-x-1/2 rounded-full bg-zinc-900/90 px-3 py-1 text-xs font-medium text-zinc-200">
                {lightbox.index + 1} / {lightbox.urls.length}
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightbox((prev) =>
                    prev
                      ? {
                          ...prev,
                          index:
                            (prev.index - 1 + prev.urls.length) %
                            prev.urls.length,
                        }
                      : null,
                  );
                }}
                aria-label="Previous image"
                className="absolute left-4 top-1/2 -translate-y-1/2 rounded-full bg-zinc-900/90 p-2.5 text-zinc-100 hover:bg-zinc-800 cursor-pointer"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightbox((prev) =>
                    prev
                      ? {
                          ...prev,
                          index: (prev.index + 1) % prev.urls.length,
                        }
                      : null,
                  );
                }}
                aria-label="Next image"
                className="absolute right-4 top-1/2 -translate-y-1/2 rounded-full bg-zinc-900/90 p-2.5 text-zinc-100 hover:bg-zinc-800 cursor-pointer"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </>
          )}

          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={lightbox.urls[lightbox.index]}
            alt="Full size preview"
            className="max-h-[88vh] max-w-[92vw] rounded-2xl border border-border object-contain shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}
