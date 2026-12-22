"use server";

import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import {
  AuthorizationError,
  ROLE_RANK,
  requireApiSession,
  requireEventMembership,
  requireEventPermission,
} from "@/lib/permissions";
import {
  createInvitationSchema,
  updateMemberRoleSchema,
  updateRsvpSchema,
} from "@/lib/validators";
import { logActivity } from "@/lib/activity";
import { EventRoleType } from "@/generated/prisma/client";
import type { ActionResult } from "@/lib/actions/events";

function formatError(err: unknown): string {
  if (err instanceof AuthorizationError) return err.message;
  if (err instanceof Error) return err.message;
  return "An unexpected error occurred.";
}

export async function createInvitationAction(
  eventId: string,
  input: unknown,
): Promise<ActionResult<{ token: string }>> {
  try {
    const { session, member } = await requireEventPermission(
      eventId,
      "members.invite",
    );
    const parsed = createInvitationSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Invalid invitation settings",
      };
    }

    const data = parsed.data;
    if (
      data.role === EventRoleType.ADMIN &&
      member.role !== EventRoleType.OWNER
    ) {
      return {
        ok: false,
        error: "Only the Event Owner can invite users directly as Admins.",
      };
    }

    const token = crypto.randomBytes(24).toString("base64url");
    const expiresAt = data.expiresInDays
      ? new Date(Date.now() + data.expiresInDays * 24 * 60 * 60 * 1000)
      : null;

    const invitation = await prisma.invitation.create({
      data: {
        eventId,
        token,
        email: data.email ? data.email.toLowerCase() : null,
        role: data.role,
        permissions:
          data.role === EventRoleType.MANAGER ? data.permissions : [],
        maxUses: data.maxUses ?? null,
        expiresAt,
        note: data.note || null,
        createdById: session.user.id,
      },
    });

    await logActivity({
      eventId,
      actorId: session.user.id,
      action: "invitation.created",
      entityType: "Invitation",
      entityId: invitation.id,
      summary: `${session.user.name} created a ${data.role.toLowerCase()} invitation link${data.email ? ` for ${data.email}` : ""}`,
    });

    revalidatePath(`/events/${eventId}/members`);
    return { ok: true, data: { token } };
  } catch (err) {
    return { ok: false, error: formatError(err) };
  }
}

export async function revokeInvitationAction(
  eventId: string,
  invitationId: string,
): Promise<ActionResult> {
  try {
    const { session } = await requireEventPermission(eventId, "members.invite");
    const inv = await prisma.invitation.findFirst({
      where: { id: invitationId, eventId },
    });
    if (!inv) return { ok: false, error: "Invitation not found" };

    await prisma.invitation.update({
      where: { id: inv.id },
      data: { revokedAt: new Date() },
    });

    await logActivity({
      eventId,
      actorId: session.user.id,
      action: "invitation.revoked",
      entityType: "Invitation",
      entityId: inv.id,
      summary: `${session.user.name} revoked an invitation link`,
    });

    revalidatePath(`/events/${eventId}/members`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatError(err) };
  }
}

export async function acceptInvitationAction(
  token: string,
): Promise<ActionResult<{ eventId: string }>> {
  try {
    const session = await requireApiSession();
    const invitation = await prisma.invitation.findUnique({
      where: { token },
      include: { event: true },
    });

    if (!invitation) {
      return { ok: false, error: "Invitation link is invalid." };
    }
    if (invitation.revokedAt) {
      return { ok: false, error: "This invitation link has been revoked." };
    }
    if (invitation.expiresAt && invitation.expiresAt < new Date()) {
      return { ok: false, error: "This invitation link has expired." };
    }
    if (
      invitation.maxUses !== null &&
      invitation.usesCount >= invitation.maxUses
    ) {
      return {
        ok: false,
        error: "This invitation link has reached its usage limit.",
      };
    }
    if (
      invitation.email &&
      invitation.email.toLowerCase() !== session.user.email.toLowerCase()
    ) {
      return {
        ok: false,
        error: `This invitation is restricted to ${invitation.email}.`,
      };
    }

    const existing = await prisma.eventMember.findUnique({
      where: {
        eventId_userId: {
          eventId: invitation.eventId,
          userId: session.user.id,
        },
      },
    });

    if (existing) {
      return { ok: true, data: { eventId: invitation.eventId } };
    }

    await prisma.$transaction(async (tx) => {
      const fresh = await tx.invitation.findUnique({
        where: { id: invitation.id },
      });
      if (
        !fresh ||
        fresh.revokedAt ||
        (fresh.expiresAt && fresh.expiresAt < new Date()) ||
        (fresh.maxUses !== null && fresh.usesCount >= fresh.maxUses)
      ) {
        throw new Error("Invitation is no longer active.");
      }

      await tx.invitation.update({
        where: { id: invitation.id },
        data: { usesCount: { increment: 1 } },
      });

      await tx.eventMember.create({
        data: {
          eventId: invitation.eventId,
          userId: session.user.id,
          role: invitation.role,
          permissions: invitation.permissions,
          rsvpStatus: "GOING",
          invitedById: invitation.createdById,
          invitationId: invitation.id,
        },
      });

      await tx.activityLog.create({
        data: {
          eventId: invitation.eventId,
          actorId: session.user.id,
          action: "member.joined",
          entityType: "EventMember",
          summary: `${session.user.name} joined the event via invitation`,
        },
      });
    });

    revalidatePath(`/events/${invitation.eventId}`);
    revalidatePath("/dashboard");
    return { ok: true, data: { eventId: invitation.eventId } };
  } catch (err) {
    return { ok: false, error: formatError(err) };
  }
}

export async function updateMemberRoleAction(
  eventId: string,
  input: unknown,
): Promise<ActionResult> {
  try {
    const { session, member: actor } = await requireEventPermission(
      eventId,
      "members.manage",
    );
    const parsed = updateMemberRoleSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Invalid role update",
      };
    }

    const target = await prisma.eventMember.findFirst({
      where: { id: parsed.data.memberId, eventId },
      include: { user: true },
    });

    if (!target) return { ok: false, error: "Member not found" };
    if (target.role === EventRoleType.OWNER) {
      return { ok: false, error: "The Event Owner's role cannot be changed." };
    }

    if (
      actor.role !== EventRoleType.OWNER &&
      (ROLE_RANK[target.role] >= ROLE_RANK[actor.role] ||
        ROLE_RANK[parsed.data.role] >= ROLE_RANK[actor.role])
    ) {
      return {
        ok: false,
        error: "Only the Event Owner can promote or modify Admins.",
      };
    }

    const nextPermissions =
      parsed.data.role === EventRoleType.MANAGER
        ? parsed.data.permissions
        : [];

    await prisma.eventMember.update({
      where: { id: target.id },
      data: {
        role: parsed.data.role,
        permissions: nextPermissions,
      },
    });

    await logActivity({
      eventId,
      actorId: session.user.id,
      action: "member.role_updated",
      entityType: "EventMember",
      entityId: target.id,
      summary: `${session.user.name} updated ${target.user.name}'s role to ${parsed.data.role}`,
      metadata: { role: parsed.data.role, permissions: nextPermissions },
    });

    revalidatePath(`/events/${eventId}/members`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatError(err) };
  }
}

export async function removeMemberAction(
  eventId: string,
  memberId: string,
): Promise<ActionResult> {
  try {
    const { session, member: actor } = await requireEventMembership(eventId);
    const target = await prisma.eventMember.findFirst({
      where: { id: memberId, eventId },
      include: { user: true },
    });

    if (!target) return { ok: false, error: "Member not found" };
    if (target.role === EventRoleType.OWNER) {
      return {
        ok: false,
        error: "The Event Owner cannot be removed from the event.",
      };
    }

    const isSelf = target.userId === session.user.id;
    if (!isSelf) {
      await requireEventPermission(eventId, "members.manage");
      if (
        actor.role !== EventRoleType.OWNER &&
        ROLE_RANK[target.role] >= ROLE_RANK[actor.role]
      ) {
        return {
          ok: false,
          error: "You cannot remove a member with an equal or higher role.",
        };
      }
    }

    await prisma.eventMember.delete({
      where: { id: target.id },
    });

    await logActivity({
      eventId,
      actorId: session.user.id,
      action: isSelf ? "member.left" : "member.removed",
      entityType: "EventMember",
      summary: isSelf
        ? `${session.user.name} left the event`
        : `${session.user.name} removed ${target.user.name} from the event`,
    });

    revalidatePath(`/events/${eventId}/members`);
    revalidatePath("/dashboard");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatError(err) };
  }
}

export async function updateMyRsvpAction(
  eventId: string,
  input: unknown,
): Promise<ActionResult> {
  try {
    const { session, member } = await requireEventMembership(eventId);
    const parsed = updateRsvpSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Invalid RSVP data",
      };
    }

    const realMember = member.id.startsWith("virtual-superadmin-")
      ? await prisma.eventMember.upsert({
          where: {
            eventId_userId: { eventId, userId: session.user.id },
          },
          update: {
            rsvpStatus: parsed.data.rsvpStatus,
            nickname: parsed.data.nickname || null,
            notes: parsed.data.notes || null,
          },
          create: {
            eventId,
            userId: session.user.id,
            role: EventRoleType.ADMIN,
            rsvpStatus: parsed.data.rsvpStatus,
            nickname: parsed.data.nickname || null,
            notes: parsed.data.notes || null,
          },
        })
      : await prisma.eventMember.update({
          where: { id: member.id },
          data: {
            rsvpStatus: parsed.data.rsvpStatus,
            nickname: parsed.data.nickname || null,
            notes: parsed.data.notes || null,
          },
        });

    await logActivity({
      eventId,
      actorId: session.user.id,
      action: "member.rsvp_updated",
      entityType: "EventMember",
      entityId: realMember.id,
      summary: `${session.user.name} updated RSVP status to ${parsed.data.rsvpStatus.replace("_", " ")}`,
    });

    revalidatePath(`/events/${eventId}`);
    revalidatePath(`/events/${eventId}/members`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatError(err) };
  }
}

export async function joinPublicEventAction(
  eventId: string,
): Promise<ActionResult<{ eventId: string }>> {
  try {
    const session = await requireApiSession();
    const event = await prisma.event.findUnique({
      where: { id: eventId },
      select: { id: true, title: true, visibility: true },
    });

    if (!event) {
      return { ok: false, error: "Event not found." };
    }
    if (event.visibility !== "PUBLIC") {
      return {
        ok: false,
        error: "This is a private event and can only be joined via an invitation link.",
      };
    }

    const existing = await prisma.eventMember.findUnique({
      where: {
        eventId_userId: {
          eventId: event.id,
          userId: session.user.id,
        },
      },
    });

    if (existing) {
      return { ok: true, data: { eventId: event.id } };
    }

    await prisma.$transaction(async (tx) => {
      await tx.eventMember.create({
        data: {
          eventId: event.id,
          userId: session.user.id,
          role: EventRoleType.MEMBER,
          rsvpStatus: "GOING",
        },
      });

      await tx.activityLog.create({
        data: {
          eventId: event.id,
          actorId: session.user.id,
          action: "member.joined_public",
          entityType: "EventMember",
          summary: `${session.user.name} joined public event "${event.title}"`,
        },
      });
    });

    revalidatePath(`/events/${event.id}`);
    revalidatePath("/dashboard");
    return { ok: true, data: { eventId: event.id } };
  } catch (err) {
    return { ok: false, error: formatError(err) };
  }
}
