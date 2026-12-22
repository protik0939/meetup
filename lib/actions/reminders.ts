"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  AuthorizationError,
  requireEventPermission,
} from "@/lib/permissions";
import { logActivity } from "@/lib/activity";
import type { ActionResult } from "@/lib/actions/events";

const createReminderSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, "Reminder title must be at least 2 characters")
    .max(120),
  description: z
    .string()
    .trim()
    .min(2, "Reminder description is required")
    .max(500),
  scheduledAt: z.string().min(1, "Select a reminder date and hour"),
  imageUrl: z.string().trim().url().optional().or(z.literal("")),
  imagePublicId: z.string().trim().optional().or(z.literal("")),
});

function formatError(err: unknown): string {
  if (err instanceof AuthorizationError) return err.message;
  if (err instanceof Error) return err.message;
  return "An unexpected error occurred.";
}

export async function createEventReminderAction(
  eventId: string,
  input: unknown,
): Promise<ActionResult> {
  try {
    const { session } = await requireEventPermission(eventId, "event.update");
    const parsed = createReminderSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Invalid reminder details",
      };
    }

    const event = await prisma.event.findUnique({
      where: { id: eventId },
      select: { id: true, title: true, startDate: true },
    });
    if (!event) {
      return { ok: false, error: "Event not found." };
    }

    const scheduledDate = new Date(parsed.data.scheduledAt);
    if (Number.isNaN(scheduledDate.getTime())) {
      return { ok: false, error: "Invalid reminder date/hour." };
    }
    scheduledDate.setSeconds(0, 0);

    if (scheduledDate <= new Date()) {
      return {
        ok: false,
        error: "Reminder time must be in the future.",
      };
    }

    if (scheduledDate >= event.startDate) {
      return {
        ok: false,
        error: "Reminder time must be before the event start time.",
      };
    }

    const reminder = await prisma.eventReminder.create({
      data: {
        eventId,
        title: parsed.data.title,
        description: parsed.data.description,
        imageUrl: parsed.data.imageUrl || null,
        imagePublicId: parsed.data.imagePublicId || null,
        scheduledAt: scheduledDate,
        createdById: session.user.id,
      },
    });

    await logActivity({
      eventId,
      actorId: session.user.id,
      action: "reminder.scheduled",
      entityType: "EventReminder",
      entityId: reminder.id,
      summary: `${session.user.name} scheduled push reminder "${reminder.title}"`,
    });

    revalidatePath(`/events/${eventId}/settings`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatError(err) };
  }
}

export async function deleteEventReminderAction(
  eventId: string,
  reminderId: string,
): Promise<ActionResult> {
  try {
    const { session } = await requireEventPermission(eventId, "event.update");
    const existing = await prisma.eventReminder.findFirst({
      where: { id: reminderId, eventId },
    });
    if (!existing) {
      return { ok: false, error: "Reminder not found." };
    }

    await prisma.eventReminder.delete({
      where: { id: existing.id },
    });

    await logActivity({
      eventId,
      actorId: session.user.id,
      action: "reminder.deleted",
      entityType: "EventReminder",
      summary: `${session.user.name} deleted reminder "${existing.title}"`,
    });

    revalidatePath(`/events/${eventId}/settings`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatError(err) };
  }
}
