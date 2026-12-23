import { Suspense } from "react";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { prisma } from "@/lib/prisma";
import {
  getEventMembership,
  hasEventPermission,
  isSuperAdmin,
  requireSession,
} from "@/lib/permissions";
import { MODULE_DEFINITIONS } from "@/lib/constants";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { WorkspaceShell } from "@/components/events/workspace-shell";
import { JoinPublicEventCard } from "@/components/events/join-public-event-card";

async function WorkspaceLayoutInner({
  params,
  children,
}: {
  params: Promise<{ eventId: string }>;
  children: React.ReactNode;
}) {
  const { eventId } = await params;
  const session = await requireSession(`/login?next=/events/${eventId}`);

  const [event, member] = await Promise.all([
    prisma.event.findUnique({
      where: { id: eventId },
      include: {
        category: true,
        owner: { select: { name: true } },
        _count: { select: { members: true } },
        modules: {
          orderBy: { order: "asc" },
        },
      },
    }),
    getEventMembership(eventId, session.user.id, isSuperAdmin(session.user)),
  ]);

  if (event && !member && event.visibility === "PUBLIC") {
    const existingRequest = await prisma.eventJoinRequest.findUnique({
      where: {
        eventId_userId: {
          eventId: event.id,
          userId: session.user.id,
        },
      },
      select: { status: true },
    });

    return (
      <JoinPublicEventCard
        eventId={event.id}
        title={event.title}
        description={event.description}
        coverImage={event.coverImage}
        categoryName={
          event.customCategoryName || event.category?.name || "Custom Event"
        }
        startDate={event.startDate.toISOString()}
        location={event.location}
        ownerName={event.owner.name}
        memberCount={event._count.members}
        initialRequestStatus={existingRequest?.status ?? null}
      />
    );
  }

  if (!event || !member) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0b0c0f] px-4">
        <Card className="w-full max-w-md bg-[#13151b]">
          <CardContent className="flex flex-col items-center p-8 text-center">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-red-500/15 text-red-400">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <h1 className="text-lg font-semibold text-white">
              Workspace Access Denied
            </h1>
            <p className="mt-2 text-sm text-zinc-400">
              This event does not exist or your account is not a member of this
              workspace. Ask an event organizer for an invitation link.
            </p>
            <Button className="mt-6" asChild>
              <Link href="/dashboard">Return to Dashboard</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const hasChatConfig = event.modules.some((m) => m.moduleKey === "CHAT");
  const hasLocationConfig = event.modules.some(
    (m) => m.moduleKey === "LOCATION",
  );
  const enabledModules =
    event.modules.length > 0
      ? [
          ...event.modules.filter((m) => m.enabled).map((m) => m.moduleKey),
          ...(!hasChatConfig ? (["CHAT"] as const) : []),
          ...(!hasLocationConfig ? (["LOCATION"] as const) : []),
        ]
      : MODULE_DEFINITIONS.map((m) => m.key);

  const [unreadAnnouncements, unreadChatMessages] = await Promise.all([
    enabledModules.includes("ANNOUNCEMENTS")
      ? prisma.announcement.count({
          where: {
            eventId,
            reads: {
              none: {
                userId: session.user.id,
              },
            },
          },
        })
      : Promise.resolve(0),
    enabledModules.includes("CHAT")
      ? (async () => {
          const membershipRow = await prisma.eventMember.findUnique({
            where: {
              eventId_userId: { eventId, userId: session.user.id },
            },
            select: { lastChatReadAt: true, joinedAt: true },
          });
          const since = membershipRow?.lastChatReadAt ?? membershipRow?.joinedAt;
          return prisma.eventMessage.count({
            where: {
              eventId,
              senderId: { not: session.user.id },
              deletedAt: null,
              ...(since ? { createdAt: { gt: since } } : {}),
            },
          });
        })()
      : Promise.resolve(0),
  ]);

  const canAccessSettings =
    hasEventPermission(member, "event.update") ||
    hasEventPermission(member, "modules.manage") ||
    hasEventPermission(member, "event.delete");

  return (
    <WorkspaceShell
      event={{
        id: event.id,
        title: event.title,
        categoryName:
          event.customCategoryName || event.category?.name || "Custom Event",
        categoryIcon: event.category?.icon || "Sparkles",
        status: event.status,
      }}
      user={session.user}
      role={member.role}
      enabledModules={enabledModules}
      canAccessSettings={canAccessSettings}
      unreadAnnouncements={unreadAnnouncements}
      unreadChatMessages={unreadChatMessages}
    >
      {children}
    </WorkspaceShell>
  );
}

export default function EventWorkspaceLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ eventId: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#0b0c0f] text-sm text-zinc-400">
          Loading event workspace...
        </div>
      }
    >
      <WorkspaceLayoutInner params={params}>{children}</WorkspaceLayoutInner>
    </Suspense>
  );
}
