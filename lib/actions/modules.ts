"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  AuthorizationError,
  assertModuleEnabled,
  hasEventPermission,
  requireEventMembership,
  requireEventPermission,
} from "@/lib/permissions";
import {
  createAnnouncementSchema,
  createPollSchema,
  createShoppingItemSchema,
  createTaskSchema,
  updateShoppingItemSchema,
  updateTaskSchema,
  votePollSchema,
} from "@/lib/validators";
import { logActivity } from "@/lib/activity";
import {
  dispatchPendingPushNotifications,
  queueNotifications,
} from "@/lib/notifications";
import { ModuleKey } from "@/generated/prisma/client";
import type { ActionResult } from "@/lib/actions/events";

function formatError(err: unknown): string {
  if (err instanceof AuthorizationError) return err.message;
  if (err instanceof Error) return err.message;
  return "An unexpected error occurred.";
}

// ==========================================
// Tasks Actions
// ==========================================

export async function createTaskAction(
  eventId: string,
  input: unknown,
): Promise<ActionResult> {
  try {
    await assertModuleEnabled(eventId, ModuleKey.TASKS);
    const { session } = await requireEventPermission(eventId, "tasks.manage");
    const parsed = createTaskSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Invalid task details",
      };
    }

    const task = await prisma.task.create({
      data: {
        eventId,
        title: parsed.data.title,
        description: parsed.data.description || null,
        status: parsed.data.status,
        priority: parsed.data.priority,
        dueDate: parsed.data.dueDate ? new Date(parsed.data.dueDate) : null,
        assigneeId: parsed.data.assigneeId || null,
        createdById: session.user.id,
      },
    });

    await logActivity({
      eventId,
      actorId: session.user.id,
      action: "task.created",
      entityType: "Task",
      entityId: task.id,
      summary: `${session.user.name} created task "${task.title}"`,
    });

    if (task.assigneeId && task.assigneeId !== session.user.id) {
      await queueNotifications([
        {
          userId: task.assigneeId,
          eventId,
          type: "TASK_DUE",
          title: `New Task Assigned: ${task.title}`,
          body: `${session.user.name} assigned you a ${task.priority.toLowerCase()} priority task.`,
          url: `/events/${eventId}/tasks`,
        },
      ]);
      after(async () => {
        await dispatchPendingPushNotifications(25).catch(() => undefined);
      });
    }

    revalidatePath(`/events/${eventId}`);
    revalidatePath(`/events/${eventId}/tasks`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatError(err) };
  }
}

export async function updateTaskAction(
  eventId: string,
  input: unknown,
): Promise<ActionResult> {
  try {
    await assertModuleEnabled(eventId, ModuleKey.TASKS);
    const { session, member } = await requireEventMembership(eventId);
    const parsed = updateTaskSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Invalid task update",
      };
    }

    const existing = await prisma.task.findFirst({
      where: { id: parsed.data.taskId, eventId },
    });
    if (!existing) return { ok: false, error: "Task not found" };

    const canManageAll = hasEventPermission(member, "tasks.manage");
    const isAssignee = existing.assigneeId === session.user.id;

    if (!canManageAll && !isAssignee) {
      return {
        ok: false,
        error: "Only Task Managers or the assigned member can update this task.",
      };
    }

    const updated = await prisma.task.update({
      where: { id: existing.id },
      data: canManageAll
        ? {
            ...(parsed.data.title !== undefined && { title: parsed.data.title }),
            ...(parsed.data.description !== undefined && {
              description: parsed.data.description || null,
            }),
            ...(parsed.data.status !== undefined && {
              status: parsed.data.status,
            }),
            ...(parsed.data.priority !== undefined && {
              priority: parsed.data.priority,
            }),
            ...(parsed.data.dueDate !== undefined && {
              dueDate: parsed.data.dueDate
                ? new Date(parsed.data.dueDate)
                : null,
            }),
            ...(parsed.data.assigneeId !== undefined && {
              assigneeId: parsed.data.assigneeId || null,
            }),
          }
        : {
            ...(parsed.data.status !== undefined && {
              status: parsed.data.status,
            }),
          },
    });

    await logActivity({
      eventId,
      actorId: session.user.id,
      action: "task.updated",
      entityType: "Task",
      entityId: updated.id,
      summary: `${session.user.name} updated task "${updated.title}" (${updated.status.replace("_", " ")})`,
    });

    revalidatePath(`/events/${eventId}`);
    revalidatePath(`/events/${eventId}/tasks`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatError(err) };
  }
}

export async function deleteTaskAction(
  eventId: string,
  taskId: string,
): Promise<ActionResult> {
  try {
    await assertModuleEnabled(eventId, ModuleKey.TASKS);
    const { session } = await requireEventPermission(eventId, "tasks.manage");

    const existing = await prisma.task.findFirst({
      where: { id: taskId, eventId },
    });
    if (!existing) return { ok: false, error: "Task not found" };

    await prisma.task.delete({ where: { id: existing.id } });

    await logActivity({
      eventId,
      actorId: session.user.id,
      action: "task.deleted",
      entityType: "Task",
      summary: `${session.user.name} deleted task "${existing.title}"`,
    });

    revalidatePath(`/events/${eventId}`);
    revalidatePath(`/events/${eventId}/tasks`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatError(err) };
  }
}

// ==========================================
// Shopping & Resources Actions
// ==========================================

export async function createShoppingItemAction(
  eventId: string,
  input: unknown,
): Promise<ActionResult> {
  try {
    await assertModuleEnabled(eventId, ModuleKey.SHOPPING);
    const { session } = await requireEventMembership(eventId);
    const parsed = createShoppingItemSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Invalid item details",
      };
    }

    const item = await prisma.shoppingItem.create({
      data: {
        eventId,
        name: parsed.data.name,
        category: parsed.data.category,
        quantity: parsed.data.quantity,
        unit: parsed.data.unit,
        estimatedCost: parsed.data.estimatedCost,
        assignedToId: parsed.data.assignedToId || null,
        notes: parsed.data.notes || null,
        createdById: session.user.id,
      },
    });

    await logActivity({
      eventId,
      actorId: session.user.id,
      action: "shopping.created",
      entityType: "ShoppingItem",
      entityId: item.id,
      summary: `${session.user.name} added "${item.name}" (${item.quantity} ${item.unit}) to shopping list`,
    });

    revalidatePath(`/events/${eventId}`);
    revalidatePath(`/events/${eventId}/shopping`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatError(err) };
  }
}

export async function updateShoppingItemAction(
  eventId: string,
  input: unknown,
): Promise<ActionResult> {
  try {
    await assertModuleEnabled(eventId, ModuleKey.SHOPPING);
    const { session, member } = await requireEventMembership(eventId);
    const parsed = updateShoppingItemSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Invalid shopping update",
      };
    }

    const existing = await prisma.shoppingItem.findFirst({
      where: { id: parsed.data.itemId, eventId },
    });
    if (!existing) return { ok: false, error: "Shopping item not found" };

    const canManage = hasEventPermission(member, "shopping.manage");
    const isAssigneeOrCreator =
      existing.assignedToId === session.user.id ||
      existing.createdById === session.user.id ||
      !existing.assignedToId;

    if (!canManage && !isAssigneeOrCreator) {
      return {
        ok: false,
        error: "You do not have permission to update this shopping item.",
      };
    }

    const nextPurchased =
      parsed.data.purchased !== undefined
        ? parsed.data.purchased
        : existing.purchased;

    const updated = await prisma.shoppingItem.update({
      where: { id: existing.id },
      data: {
        purchased: nextPurchased,
        purchasedAt: nextPurchased ? new Date() : null,
        ...(parsed.data.actualCost !== undefined && {
          actualCost: parsed.data.actualCost,
        }),
        ...(canManage &&
          parsed.data.assignedToId !== undefined && {
            assignedToId: parsed.data.assignedToId || null,
          }),
      },
    });

    await logActivity({
      eventId,
      actorId: session.user.id,
      action: updated.purchased ? "shopping.purchased" : "shopping.updated",
      entityType: "ShoppingItem",
      entityId: updated.id,
      summary: updated.purchased
        ? `${session.user.name} marked "${updated.name}" as purchased`
        : `${session.user.name} updated shopping item "${updated.name}"`,
    });

    revalidatePath(`/events/${eventId}`);
    revalidatePath(`/events/${eventId}/shopping`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatError(err) };
  }
}

export async function deleteShoppingItemAction(
  eventId: string,
  itemId: string,
): Promise<ActionResult> {
  try {
    await assertModuleEnabled(eventId, ModuleKey.SHOPPING);
    const { session, member } = await requireEventMembership(eventId);

    const existing = await prisma.shoppingItem.findFirst({
      where: { id: itemId, eventId },
    });
    if (!existing) return { ok: false, error: "Item not found" };

    if (
      !hasEventPermission(member, "shopping.manage") &&
      existing.createdById !== session.user.id
    ) {
      return {
        ok: false,
        error: "Missing permission to remove this shopping item.",
      };
    }

    await prisma.shoppingItem.delete({ where: { id: existing.id } });

    await logActivity({
      eventId,
      actorId: session.user.id,
      action: "shopping.deleted",
      entityType: "ShoppingItem",
      summary: `${session.user.name} removed "${existing.name}" from shopping list`,
    });

    revalidatePath(`/events/${eventId}/shopping`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatError(err) };
  }
}

// ==========================================
// Polls & Voting Actions
// ==========================================

export async function createPollAction(
  eventId: string,
  input: unknown,
): Promise<ActionResult> {
  try {
    await assertModuleEnabled(eventId, ModuleKey.POLLS);
    const { session } = await requireEventPermission(eventId, "polls.manage");
    const parsed = createPollSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Invalid poll details",
      };
    }

    const poll = await prisma.poll.create({
      data: {
        eventId,
        question: parsed.data.question,
        description: parsed.data.description || null,
        allowMultiple: parsed.data.allowMultiple,
        closesAt: parsed.data.closesAt ? new Date(parsed.data.closesAt) : null,
        createdById: session.user.id,
        options: {
          create: parsed.data.options.map((label, idx) => ({
            label,
            order: idx,
          })),
        },
      },
    });

    await logActivity({
      eventId,
      actorId: session.user.id,
      action: "poll.created",
      entityType: "Poll",
      entityId: poll.id,
      summary: `${session.user.name} created poll "${poll.question}"`,
    });

    const pollMembers = await prisma.eventMember.findMany({
      where: { eventId, userId: { not: session.user.id } },
      select: { userId: true },
    });
    if (pollMembers.length > 0) {
      await queueNotifications(
        pollMembers.map((m) => ({
          userId: m.userId,
          eventId,
          type: "POLL_CLOSING",
          title: `New Poll: ${poll.question}`,
          body: `${session.user.name} started a poll. Cast your vote!`,
          url: `/events/${eventId}/polls`,
        })),
      );
      after(async () => {
        await dispatchPendingPushNotifications(100).catch(() => undefined);
      });
    }

    revalidatePath(`/events/${eventId}`);
    revalidatePath(`/events/${eventId}/polls`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatError(err) };
  }
}

export async function votePollAction(
  eventId: string,
  input: unknown,
): Promise<ActionResult> {
  try {
    await assertModuleEnabled(eventId, ModuleKey.POLLS);
    const { session } = await requireEventMembership(eventId);
    const parsed = votePollSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Select at least one option",
      };
    }

    const poll = await prisma.poll.findFirst({
      where: { id: parsed.data.pollId, eventId },
      include: { options: true },
    });
    if (!poll) return { ok: false, error: "Poll not found" };
    if (poll.isClosed || (poll.closesAt && poll.closesAt < new Date())) {
      return { ok: false, error: "Voting has closed for this poll." };
    }

    const uniqueOptions = Array.from(new Set(parsed.data.optionIds));
    if (!poll.allowMultiple && uniqueOptions.length > 1) {
      return {
        ok: false,
        error: "This poll only allows selecting a single option.",
      };
    }

    const validIds = new Set(poll.options.map((o) => o.id));
    if (uniqueOptions.some((id) => !validIds.has(id))) {
      return { ok: false, error: "Invalid poll option selected." };
    }

    await prisma.$transaction(async (tx) => {
      await tx.pollVote.deleteMany({
        where: {
          pollId: poll.id,
          userId: session.user.id,
        },
      });

      await tx.pollVote.createMany({
        data: uniqueOptions.map((optionId) => ({
          pollId: poll.id,
          optionId,
          userId: session.user.id,
        })),
      });
    });

    revalidatePath(`/events/${eventId}/polls`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatError(err) };
  }
}

export async function toggleClosePollAction(
  eventId: string,
  pollId: string,
  isClosed: boolean,
): Promise<ActionResult> {
  try {
    await assertModuleEnabled(eventId, ModuleKey.POLLS);
    const { session } = await requireEventPermission(eventId, "polls.manage");

    const existing = await prisma.poll.findFirst({
      where: { id: pollId, eventId },
    });
    if (!existing) return { ok: false, error: "Poll not found" };

    await prisma.poll.update({
      where: { id: existing.id },
      data: { isClosed },
    });

    await logActivity({
      eventId,
      actorId: session.user.id,
      action: isClosed ? "poll.closed" : "poll.reopened",
      entityType: "Poll",
      entityId: existing.id,
      summary: `${session.user.name} ${isClosed ? "closed" : "reopened"} poll "${existing.question}"`,
    });

    revalidatePath(`/events/${eventId}/polls`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatError(err) };
  }
}

export async function deletePollAction(
  eventId: string,
  pollId: string,
): Promise<ActionResult> {
  try {
    await assertModuleEnabled(eventId, ModuleKey.POLLS);
    const { session } = await requireEventPermission(eventId, "polls.manage");

    const existing = await prisma.poll.findFirst({
      where: { id: pollId, eventId },
    });
    if (!existing) return { ok: false, error: "Poll not found" };

    await prisma.poll.delete({ where: { id: existing.id } });

    await logActivity({
      eventId,
      actorId: session.user.id,
      action: "poll.deleted",
      entityType: "Poll",
      summary: `${session.user.name} deleted poll "${existing.question}"`,
    });

    revalidatePath(`/events/${eventId}/polls`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatError(err) };
  }
}

// ==========================================
// Announcements Actions
// ==========================================

export async function createAnnouncementAction(
  eventId: string,
  input: unknown,
): Promise<ActionResult> {
  try {
    await assertModuleEnabled(eventId, ModuleKey.ANNOUNCEMENTS);
    const { session } = await requireEventPermission(
      eventId,
      "announcements.manage",
    );
    const parsed = createAnnouncementSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Invalid announcement",
      };
    }

    const announcement = await prisma.announcement.create({
      data: {
        eventId,
        title: parsed.data.title,
        content: parsed.data.content,
        isPinned: parsed.data.isPinned,
        priority: parsed.data.priority,
        authorId: session.user.id,
        reads: {
          create: {
            userId: session.user.id,
          },
        },
      },
    });

    await logActivity({
      eventId,
      actorId: session.user.id,
      action: "announcement.created",
      entityType: "Announcement",
      entityId: announcement.id,
      summary: `${session.user.name} posted announcement "${announcement.title}"`,
    });

    const otherMembers = await prisma.eventMember.findMany({
      where: { eventId, userId: { not: session.user.id } },
      select: { userId: true },
    });
    if (otherMembers.length > 0) {
      await queueNotifications(
        otherMembers.map((m) => ({
          userId: m.userId,
          eventId,
          type: "ANNOUNCEMENT",
          title: `Announcement: ${announcement.title}`,
          body: announcement.content.slice(0, 140),
          url: `/events/${eventId}/announcements`,
        })),
      );
      after(async () => {
        await dispatchPendingPushNotifications(100).catch(() => undefined);
      });
    }

    revalidatePath(`/events/${eventId}`);
    revalidatePath(`/events/${eventId}/announcements`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatError(err) };
  }
}

export async function markAnnouncementReadAction(
  eventId: string,
  announcementId: string,
): Promise<ActionResult> {
  try {
    const { session } = await requireEventMembership(eventId);
    const existing = await prisma.announcement.findFirst({
      where: { id: announcementId, eventId },
    });
    if (!existing) return { ok: false, error: "Announcement not found" };

    await prisma.announcementRead.upsert({
      where: {
        announcementId_userId: {
          announcementId,
          userId: session.user.id,
        },
      },
      update: { readAt: new Date() },
      create: {
        announcementId,
        userId: session.user.id,
      },
    });

    revalidatePath(`/events/${eventId}/announcements`);
    revalidatePath(`/events/${eventId}`, "layout");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatError(err) };
  }
}

export async function togglePinAnnouncementAction(
  eventId: string,
  announcementId: string,
  isPinned: boolean,
): Promise<ActionResult> {
  try {
    await assertModuleEnabled(eventId, ModuleKey.ANNOUNCEMENTS);
    await requireEventPermission(eventId, "announcements.manage");

    const existing = await prisma.announcement.findFirst({
      where: { id: announcementId, eventId },
    });
    if (!existing) return { ok: false, error: "Announcement not found" };

    await prisma.announcement.update({
      where: { id: existing.id },
      data: { isPinned },
    });

    revalidatePath(`/events/${eventId}`);
    revalidatePath(`/events/${eventId}/announcements`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatError(err) };
  }
}

export async function deleteAnnouncementAction(
  eventId: string,
  announcementId: string,
): Promise<ActionResult> {
  try {
    await assertModuleEnabled(eventId, ModuleKey.ANNOUNCEMENTS);
    const { session } = await requireEventPermission(
      eventId,
      "announcements.manage",
    );

    const existing = await prisma.announcement.findFirst({
      where: { id: announcementId, eventId },
    });
    if (!existing) return { ok: false, error: "Announcement not found" };

    await prisma.announcement.delete({ where: { id: existing.id } });

    await logActivity({
      eventId,
      actorId: session.user.id,
      action: "announcement.deleted",
      entityType: "Announcement",
      summary: `${session.user.name} removed announcement "${existing.title}"`,
    });

    revalidatePath(`/events/${eventId}`);
    revalidatePath(`/events/${eventId}/announcements`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatError(err) };
  }
}
