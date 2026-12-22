"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { formatDistanceToNow } from "date-fns";
import {
  CheckCheck,
  Loader2,
  Megaphone,
  Pin,
  Plus,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import {
  createAnnouncementAction,
  deleteAnnouncementAction,
  markAnnouncementReadAction,
  togglePinAnnouncementAction,
} from "@/lib/actions/modules";
import { runOfflineCapableAction } from "@/lib/offline-queue";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Modal } from "@/components/ui/modal";
import type { AnnouncementPriority } from "@/generated/prisma/client";

export interface AnnouncementItem {
  id: string;
  title: string;
  content: string;
  isPinned: boolean;
  priority: AnnouncementPriority;
  authorName: string;
  isRead: boolean;
  readCount: number;
  createdAt: string;
}

export function AnnouncementsClient({
  eventId,
  canManageAnnouncements,
  announcements,
}: {
  eventId: string;
  canManageAnnouncements: boolean;
  announcements: AnnouncementItem[];
}) {
  const router = useRouter();
  const [modalOpen, setModalOpen] = React.useState(false);
  const [title, setTitle] = React.useState("");
  const [content, setContent] = React.useState("");
  const [priority, setPriority] =
    React.useState<AnnouncementPriority>("NORMAL");
  const [isPinned, setIsPinned] = React.useState(false);
  const [creating, setCreating] = React.useState(false);

  // Optimistic overlays + per-item busy guard
  const [readOverrides, setReadOverrides] = React.useState<
    Record<string, boolean>
  >({});
  const [pinOverrides, setPinOverrides] = React.useState<
    Record<string, boolean>
  >({});
  const [deletedIds, setDeletedIds] = React.useState<Record<string, boolean>>(
    {},
  );
  const [busyIds, setBusyIds] = React.useState<Record<string, boolean>>({});

  const visibleAnnouncements = React.useMemo(
    () =>
      announcements
        .filter((a) => !deletedIds[a.id])
        .map((a) => {
          const isRead = readOverrides[a.id] ?? a.isRead;
          const pinned = pinOverrides[a.id] ?? a.isPinned;
          return {
            ...a,
            isRead,
            isPinned: pinned,
            readCount: !a.isRead && isRead ? a.readCount + 1 : a.readCount,
          };
        }),
    [announcements, deletedIds, readOverrides, pinOverrides],
  );

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (creating) return;
    setCreating(true);
    const payload = { title, content, priority, isPinned };
    const res = await runOfflineCapableAction({
      onlineAction: () => createAnnouncementAction(eventId, payload),
      offline: {
        type: "announcement.create",
        eventId,
        payload,
        label: `Post "${title}"`,
      },
    });
    setCreating(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(
      res.queuedOffline
        ? "Announcement queued offline — will post when online."
        : "Announcement posted",
    );
    setModalOpen(false);
    setTitle("");
    setContent("");
    setIsPinned(false);
    setPriority("NORMAL");
    if (!res.queuedOffline) router.refresh();
  }

  async function handleMarkRead(id: string) {
    if (busyIds[id]) return;
    setReadOverrides((prev) => ({ ...prev, [id]: true }));
    setBusyIds((prev) => ({ ...prev, [id]: true }));

    const res = await runOfflineCapableAction({
      onlineAction: () => markAnnouncementReadAction(eventId, id),
      offline: {
        type: "announcement.read",
        eventId,
        payload: { announcementId: id },
        label: "Mark announcement read",
      },
    });

    setBusyIds((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });

    if (!res.ok) {
      setReadOverrides((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      toast.error(res.error);
      return;
    }
    if (!res.queuedOffline) router.refresh();
  }

  async function handleTogglePin(item: AnnouncementItem) {
    if (busyIds[item.id]) return;
    const nextPinned = !item.isPinned;
    const prevOverride = pinOverrides[item.id];

    setPinOverrides((prev) => ({ ...prev, [item.id]: nextPinned }));
    setBusyIds((prev) => ({ ...prev, [item.id]: true }));

    const res = await togglePinAnnouncementAction(eventId, item.id, nextPinned);

    setBusyIds((prev) => {
      const next = { ...prev };
      delete next[item.id];
      return next;
    });

    if (!res.ok) {
      setPinOverrides((prev) => {
        const next = { ...prev };
        if (prevOverride !== undefined) next[item.id] = prevOverride;
        else delete next[item.id];
        return next;
      });
      toast.error(res.error);
      return;
    }
    toast.success(nextPinned ? "Pinned to top" : "Unpinned");
    router.refresh();
  }

  async function handleDelete(id: string) {
    if (busyIds[id]) return;
    setDeletedIds((prev) => ({ ...prev, [id]: true }));
    setBusyIds((prev) => ({ ...prev, [id]: true }));

    const res = await runOfflineCapableAction({
      onlineAction: () => deleteAnnouncementAction(eventId, id),
      offline: {
        type: "announcement.delete",
        eventId,
        payload: { announcementId: id },
        label: "Delete announcement",
      },
    });

    setBusyIds((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });

    if (!res.ok) {
      setDeletedIds((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      toast.error(res.error);
      return;
    }
    toast.success(
      res.queuedOffline
        ? "Deletion saved offline — will sync when online."
        : "Announcement deleted",
    );
    if (!res.queuedOffline) router.refresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-white">Announcements</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Official event updates, pinned notices, and member read tracking.
          </p>
        </div>
        {canManageAnnouncements && (
          <Button onClick={() => setModalOpen(true)}>
            <Plus className="h-4 w-4" />
            Post Announcement
          </Button>
        )}
      </div>

      {visibleAnnouncements.length === 0 ? (
        <Card className="border-dashed bg-[#13151b]">
          <CardContent className="flex flex-col items-center justify-center py-14 text-center">
            <Megaphone className="mb-3 h-8 w-8 text-orange-400" />
            <p className="text-sm font-semibold text-white">
              No announcements posted yet
            </p>
            <p className="mt-1 text-xs text-zinc-400">
              Keep attendees informed about schedule changes, reminders, or
              important updates.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {visibleAnnouncements.map((item) => {
            const isBusy = Boolean(busyIds[item.id]);
            return (
              <Card
                key={item.id}
                className={`bg-[#13151b] transition-all ${
                  !item.isRead ? "border-orange-500/45" : ""
                } ${isBusy ? "opacity-75" : ""}`}
              >
                <CardContent className="space-y-3 p-5 sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {!item.isRead && <Badge>Unread</Badge>}
                        {item.isPinned && (
                          <Badge variant="warning">
                            <Pin className="h-3 w-3" />
                            Pinned
                          </Badge>
                        )}
                        {item.priority !== "NORMAL" && (
                          <Badge
                            variant={
                              item.priority === "URGENT"
                                ? "destructive"
                                : "warning"
                            }
                          >
                            {item.priority}
                          </Badge>
                        )}
                      </div>
                      <h3 className="pt-1 text-lg font-semibold text-white">
                        {item.title}
                      </h3>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {!item.isRead && (
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={isBusy}
                          onClick={() => handleMarkRead(item.id)}
                        >
                          {isBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <CheckCheck className="h-3.5 w-3.5 text-emerald-400" />
                          )}
                          Mark Read
                        </Button>
                      )}

                      {canManageAnnouncements && (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleTogglePin(item)}
                            title={item.isPinned ? "Unpin" : "Pin"}
                            className={`rounded-lg p-1.5 transition-colors disabled:pointer-events-none disabled:opacity-40 cursor-pointer ${
                              item.isPinned
                                ? "bg-orange-500/15 text-orange-400"
                                : "text-zinc-400 hover:bg-secondary hover:text-white"
                            }`}
                          >
                            <Pin className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDelete(item.id)}
                            title="Delete"
                            className="rounded-lg p-1.5 text-zinc-500 hover:bg-red-500/15 hover:text-red-400 disabled:pointer-events-none disabled:opacity-40 cursor-pointer"
                          >
                            {isBusy ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Trash2 className="h-4 w-4" />
                            )}
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-zinc-300">
                    {item.content}
                  </p>

                  <div className="flex items-center justify-between border-t border-border/60 pt-3 text-xs text-zinc-500">
                    <span>
                      Posted by {item.authorName} •{" "}
                      {formatDistanceToNow(new Date(item.createdAt), {
                        addSuffix: true,
                      })}
                    </span>
                    <span>Seen by {item.readCount} members</span>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Post Announcement Modal */}
      <Modal
        open={modalOpen}
        onClose={() => !creating && setModalOpen(false)}
        title="Publish Announcement"
        description="Broadcast an update to all workspace members."
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="space-y-1.5">
            <Label>Title *</Label>
            <Input
              required
              placeholder="Updated Arrival Time & Parking Instructions"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label>Message *</Label>
            <Textarea
              required
              className="min-h-[120px]"
              placeholder="Write your announcement..."
              value={content}
              onChange={(e) => setContent(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label>Priority Level</Label>
            <select
              value={priority}
              onChange={(e) =>
                setPriority(e.target.value as AnnouncementPriority)
              }
              className="flex h-10 w-full rounded-lg border border-input bg-[#0f1116] px-3 text-sm text-white"
            >
              <option value="NORMAL">Normal Update</option>
              <option value="IMPORTANT">Important Notice</option>
              <option value="URGENT">Urgent Alert</option>
            </select>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-border bg-[#0f1116] p-3.5">
            <div>
              <p className="text-sm font-medium text-white">Pin Announcement</p>
              <p className="text-xs text-zinc-400">
                Keep this notice at the top of the workspace
              </p>
            </div>
            <Switch checked={isPinned} onCheckedChange={setIsPinned} />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={creating}
              onClick={() => setModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={creating}>
              {creating && <Loader2 className="h-4 w-4 animate-spin" />}
              {creating ? "Publishing..." : "Publish"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
