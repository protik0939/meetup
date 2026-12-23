import { Suspense } from "react";
import { prisma } from "@/lib/prisma";
import { hasEventPermission, requireEventMembership } from "@/lib/permissions";
import {
  MembersClient,
  type InvitationItem,
  type JoinRequestItem,
  type MemberItem,
} from "@/components/events/members-client";

async function EventMembersContent({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  const { eventId } = await params;
  const { session, member } = await requireEventMembership(eventId);

  const canInvite = hasEventPermission(member, "members.invite");
  const canManageMembers = hasEventPermission(member, "members.manage");
  const canApproveJoinRequests =
    member.role === "OWNER" || member.role === "ADMIN";

  const [members, invitations, joinRequests] = await Promise.all([
    prisma.eventMember.findMany({
      where: { eventId },
      include: {
        user: {
          select: {
            name: true,
            email: true,
            image: true,
            phone: true,
            bloodGroup: true,
          },
        },
        invitedBy: { select: { name: true } },
      },
      orderBy: [{ joinedAt: "asc" }],
    }),
    canInvite
      ? prisma.invitation.findMany({
          where: { eventId },
          include: {
            createdBy: { select: { name: true } },
          },
          orderBy: { createdAt: "desc" },
        })
      : Promise.resolve([]),
    canApproveJoinRequests
      ? prisma.eventJoinRequest.findMany({
          where: { eventId, status: "PENDING" },
          include: {
            user: {
              select: {
                name: true,
                email: true,
                image: true,
                phone: true,
              },
            },
          },
          orderBy: { createdAt: "asc" },
        })
      : Promise.resolve([]),
  ]);

  const memberItems: MemberItem[] = members.map((m) => ({
    id: m.id,
    userId: m.userId,
    name: m.user.name,
    email: m.user.email,
    image: m.user.image,
    phone: m.user.phone,
    bloodGroup: m.user.bloodGroup,
    role: m.role,
    permissions: m.permissions,
    rsvpStatus: m.rsvpStatus,
    nickname: m.nickname,
    notes: m.notes,
    invitedByName: m.invitedBy?.name ?? null,
    joinedAt: m.joinedAt.toISOString(),
  }));

  const invitationItems: InvitationItem[] = invitations.map((inv) => ({
    id: inv.id,
    token: inv.token,
    email: inv.email,
    role: inv.role,
    permissions: inv.permissions,
    maxUses: inv.maxUses,
    usesCount: inv.usesCount,
    expiresAt: inv.expiresAt ? inv.expiresAt.toISOString() : null,
    revokedAt: inv.revokedAt ? inv.revokedAt.toISOString() : null,
    note: inv.note,
    createdByName: inv.createdBy.name,
    createdAt: inv.createdAt.toISOString(),
  }));

  const joinRequestItems: JoinRequestItem[] = joinRequests.map((req) => ({
    id: req.id,
    userId: req.userId,
    name: req.user.name,
    email: req.user.email,
    image: req.user.image,
    phone: req.user.phone,
    message: req.message,
    createdAt: req.createdAt.toISOString(),
  }));

  return (
    <MembersClient
      eventId={eventId}
      currentUserId={session.user.id}
      currentRole={member.role}
      canInvite={canInvite}
      canManageMembers={canManageMembers}
      canApproveJoinRequests={canApproveJoinRequests}
      members={memberItems}
      invitations={invitationItems}
      joinRequests={joinRequestItems}
    />
  );
}

export default function EventMembersPage({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[50vh] items-center justify-center rounded-3xl border border-border bg-[#13151b] text-sm text-zinc-400">
          Loading members...
        </div>
      }
    >
      <EventMembersContent params={params} />
    </Suspense>
  );
}
