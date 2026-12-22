import { prisma } from "@/lib/prisma";
import { hasEventPermission, requireEventMembership } from "@/lib/permissions";
import {
  MembersClient,
  type InvitationItem,
  type MemberItem,
} from "@/components/events/members-client";

export default async function EventMembersPage({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  const { eventId } = await params;
  const { session, member } = await requireEventMembership(eventId);

  const canInvite = hasEventPermission(member, "members.invite");
  const canManageMembers = hasEventPermission(member, "members.manage");

  const [members, invitations] = await Promise.all([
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

  return (
    <MembersClient
      eventId={eventId}
      currentUserId={session.user.id}
      currentRole={member.role}
      canInvite={canInvite}
      canManageMembers={canManageMembers}
      members={memberItems}
      invitations={invitationItems}
    />
  );
}
