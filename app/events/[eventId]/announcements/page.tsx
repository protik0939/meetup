import { Suspense } from "react";
import { prisma } from "@/lib/prisma";
import { hasEventPermission, requireEventMembership } from "@/lib/permissions";
import { ModuleDisabledCard } from "@/components/events/module-disabled-card";
import {
  AnnouncementsClient,
  type AnnouncementItem,
} from "@/components/events/announcements-client";

async function EventAnnouncementsContent({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  const { eventId } = await params;
  const { session, member } = await requireEventMembership(eventId);

  const mod = await prisma.eventModule.findUnique({
    where: {
      eventId_moduleKey: { eventId, moduleKey: "ANNOUNCEMENTS" },
    },
  });

  if (mod && !mod.enabled) {
    return (
      <ModuleDisabledCard
        moduleName="Announcements"
        eventId={eventId}
        canManageModules={hasEventPermission(member, "modules.manage")}
      />
    );
  }

  const announcements = await prisma.announcement.findMany({
    where: { eventId },
    include: {
      author: { select: { name: true } },
      reads: { select: { userId: true } },
    },
    orderBy: [{ isPinned: "desc" }, { createdAt: "desc" }],
  });

  const items: AnnouncementItem[] = announcements.map((a) => ({
    id: a.id,
    title: a.title,
    content: a.content,
    isPinned: a.isPinned,
    priority: a.priority,
    authorName: a.author.name,
    isRead: a.reads.some((r) => r.userId === session.user.id),
    readCount: a.reads.length,
    createdAt: a.createdAt.toISOString(),
  }));

  return (
    <AnnouncementsClient
      eventId={eventId}
      canManageAnnouncements={hasEventPermission(
        member,
        "announcements.manage",
      )}
      announcements={items}
    />
  );
}

export default function EventAnnouncementsPage({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[50vh] items-center justify-center rounded-3xl border border-border bg-[#13151b] text-sm text-zinc-400">
          Loading announcements...
        </div>
      }
    >
      <EventAnnouncementsContent params={params} />
    </Suspense>
  );
}
