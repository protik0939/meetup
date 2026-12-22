import { Suspense } from "react";
import { prisma } from "@/lib/prisma";
import {
  canManageAnyModule,
  isSuperAdmin,
  requireSession,
} from "@/lib/permissions";
import { isFutureDate } from "@/lib/utils";
import { TopNavbar } from "@/components/shared/top-navbar";
import {
  PersonalDashboardClient,
  type DashboardEventSummary,
  type PendingInviteItem,
  type RecentActivityItem,
} from "@/components/dashboard/personal-dashboard-client";

async function DashboardData() {
  const session = await requireSession("/login?next=/dashboard");
  const userId = session.user.id;
  const userEmail = session.user.email.toLowerCase();

  const [memberships, pendingInvitations, allPublicEvents, myJoinRequests] =
    await Promise.all([
    prisma.eventMember.findMany({
      where: { userId },
      include: {
        event: {
          include: {
            category: true,
            _count: {
              select: { members: true },
            },
          },
        },
      },
      orderBy: {
        event: {
          startDate: "asc",
        },
      },
    }),
    prisma.invitation.findMany({
      where: {
        email: userEmail,
        revokedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
      include: {
        event: { select: { id: true, title: true } },
        createdBy: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 10,
    }),
    prisma.event.findMany({
      where: {
        visibility: "PUBLIC",
        status: { not: "CANCELLED" },
      },
      include: {
        category: true,
        _count: { select: { members: true } },
      },
      orderBy: { startDate: "asc" },
      take: 50,
    }),
    prisma.eventJoinRequest.findMany({
      where: { userId },
      select: { eventId: true, status: true },
    }),
  ]);

  const joinReqByEvent = new Map(
    myJoinRequests.map((r) => [r.eventId, r.status]),
  );

  const memberEventIds = new Set(memberships.map((m) => m.eventId));

  const recentLogs =
    memberEventIds.size > 0
      ? await prisma.activityLog.findMany({
          where: {
            eventId: { in: Array.from(memberEventIds) },
          },
          include: {
            event: { select: { title: true } },
            actor: { select: { name: true } },
          },
          orderBy: { createdAt: "desc" },
          take: 12,
        })
      : [];

  const events: DashboardEventSummary[] = memberships.map((m) => ({
    id: m.event.id,
    slug: m.event.slug,
    title: m.event.title,
    description: m.event.description,
    coverImage: m.event.coverImage,
    startDate: m.event.startDate.toISOString(),
    location: m.event.location,
    budget: m.event.budget,
    currency: m.event.currency,
    status: m.event.status,
    visibility: m.event.visibility,
    categoryName:
      m.event.customCategoryName ||
      m.event.category?.name ||
      "Custom Event",
    categoryIcon: m.event.category?.icon || "Sparkles",
    role: m.role,
    canManage: canManageAnyModule(m),
    memberCount: m.event._count.members,
    isUpcoming:
      isFutureDate(m.event.startDate) &&
      m.event.status !== "CANCELLED" &&
      m.event.status !== "COMPLETED",
  }));

  const pendingInvites: PendingInviteItem[] = pendingInvitations
    .filter(
      (inv) =>
        !memberEventIds.has(inv.eventId) &&
        (inv.maxUses === null || inv.usesCount < inv.maxUses),
    )
    .map((inv) => ({
      id: inv.id,
      token: inv.token,
      role: inv.role,
      eventTitle: inv.event.title,
      inviterName: inv.createdBy.name,
      expiresAt: inv.expiresAt ? inv.expiresAt.toISOString() : null,
    }));

  const recentActivities: RecentActivityItem[] = recentLogs.map((log) => ({
    id: log.id,
    eventId: log.eventId,
    eventTitle: log.event.title,
    summary: log.summary,
    actorName: log.actor?.name ?? "System",
    createdAt: log.createdAt.toISOString(),
  }));

  const superAdmin = isSuperAdmin(session.user);
  const [platformAllEvents, totalPlatformUsers] = superAdmin
    ? await Promise.all([
        prisma.event.findMany({
          include: {
            category: true,
            _count: { select: { members: true } },
          },
          orderBy: { startDate: "asc" },
          take: 50,
        }),
        prisma.user.count(),
      ])
    : [[], 0];

  const platformEvents: DashboardEventSummary[] = platformAllEvents.map(
    (ev) => ({
      id: ev.id,
      slug: ev.slug,
      title: ev.title,
      description: ev.description,
      coverImage: ev.coverImage,
      startDate: ev.startDate.toISOString(),
      location: ev.location,
      budget: ev.budget,
      currency: ev.currency,
      status: ev.status,
      visibility: ev.visibility,
      categoryName:
        ev.customCategoryName || ev.category?.name || "Custom Event",
      categoryIcon: ev.category?.icon || "Sparkles",
      role: ev.ownerId === userId ? "OWNER" : "ADMIN",
      canManage: true,
      memberCount: ev._count.members,
      isUpcoming:
        isFutureDate(ev.startDate) &&
        ev.status !== "CANCELLED" &&
        ev.status !== "COMPLETED",
    }),
  );

  const publicDiscoverEvents: DashboardEventSummary[] = allPublicEvents
    .filter((ev) => !memberEventIds.has(ev.id))
    .map((ev) => ({
      id: ev.id,
      slug: ev.slug,
      title: ev.title,
      description: ev.description,
      coverImage: ev.coverImage,
      startDate: ev.startDate.toISOString(),
      location: ev.location,
      budget: ev.budget,
      currency: ev.currency,
      status: ev.status,
      visibility: ev.visibility,
      categoryName:
        ev.customCategoryName || ev.category?.name || "Custom Event",
      categoryIcon: ev.category?.icon || "Sparkles",
      role: "MEMBER",
      canManage: false,
      memberCount: ev._count.members,
      isUpcoming:
        isFutureDate(ev.startDate) &&
        ev.status !== "CANCELLED" &&
        ev.status !== "COMPLETED",
      joinRequestStatus: joinReqByEvent.get(ev.id) ?? null,
    }));

  return (
    <div className="flex min-h-screen flex-col bg-[#0b0c0f]">
      <TopNavbar user={session.user} />
      <main className="flex-1">
        <PersonalDashboardClient
          userName={session.user.name}
          isSuperAdmin={superAdmin}
          totalPlatformUsers={totalPlatformUsers}
          platformEvents={platformEvents}
          publicEvents={publicDiscoverEvents}
          events={events}
          pendingInvites={pendingInvites}
          recentActivities={recentActivities}
        />
      </main>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#0b0c0f] text-sm text-zinc-400">
          Loading personal dashboard...
        </div>
      }
    >
      <DashboardData />
    </Suspense>
  );
}
