import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { updateMyRsvpAction } from "@/lib/actions/members";
import { updateProfileAction } from "@/lib/actions/profile";
import { updateEventAction } from "@/lib/actions/events";
import {
  createAnnouncementAction,
  createPollAction,
  createShoppingItemAction,
  createTaskAction,
  deleteAnnouncementAction,
  deleteShoppingItemAction,
  deleteTaskAction,
  markAnnouncementReadAction,
  updateShoppingItemAction,
  updateTaskAction,
  votePollAction,
} from "@/lib/actions/modules";
import {
  createExpenseAction,
  deleteExpenseAction,
  submitPaymentAction,
} from "@/lib/actions/finance";
import { sendChatMessageAction } from "@/lib/actions/chat";
import { getSession } from "@/lib/permissions";

const syncPayloadSchema = z.object({
  type: z.enum([
    "rsvp.update",
    "profile.update",
    "event.update",
    "task.create",
    "task.update",
    "task.delete",
    "shopping.create",
    "shopping.update",
    "shopping.delete",
    "poll.create",
    "poll.vote",
    "announcement.create",
    "announcement.read",
    "announcement.delete",
    "payment.submit",
    "expense.create",
    "expense.delete",
    "chat.send",
  ]),
  eventId: z.string().optional(),
  payload: z.unknown(),
  baseUpdatedAt: z.string().optional(),
  force: z.boolean().optional(),
});

function isNewerThanBase(serverDate: Date, baseIso?: string): boolean {
  if (!baseIso) return false;
  const baseMs = new Date(baseIso).getTime();
  if (Number.isNaN(baseMs)) return false;
  // 1-second grace window for timestamp rounding
  return serverDate.getTime() > baseMs + 1000;
}

function extractStringField(payload: unknown, key: string): string {
  if (typeof payload === "object" && payload !== null && key in payload) {
    return String((payload as Record<string, unknown>)[key] ?? "");
  }
  return "";
}

export async function POST(request: Request) {
  const session = await getSession();
  if (!session?.user || !session.user.emailVerified) {
    return NextResponse.json(
      { ok: false, error: "Verified session required" },
      { status: 401 },
    );
  }

  const raw = await request.json().catch(() => null);
  const parsed = syncPayloadSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Invalid sync payload" },
      { status: 400 },
    );
  }

  const { type, eventId, payload, baseUpdatedAt, force } = parsed.data;

  // Optimistic Concurrency / Conflict Resolution check (unless user explicitly chose Force Overwrite)
  if (baseUpdatedAt && !force) {
    if (type === "task.update" && eventId) {
      const taskId = extractStringField(payload, "taskId");
      const current = await prisma.task.findFirst({
        where: { id: taskId, eventId },
        select: { updatedAt: true },
      });
      if (!current) {
        return NextResponse.json(
          {
            ok: false,
            conflict: true,
            error: "This task was deleted by another member while you were offline.",
          },
          { status: 409 },
        );
      }
      if (isNewerThanBase(current.updatedAt, baseUpdatedAt)) {
        return NextResponse.json(
          {
            ok: false,
            conflict: true,
            error:
              "This task was modified by another member while you were offline.",
          },
          { status: 409 },
        );
      }
    } else if (type === "shopping.update" && eventId) {
      const itemId = extractStringField(payload, "itemId");
      const current = await prisma.shoppingItem.findFirst({
        where: { id: itemId, eventId },
        select: { updatedAt: true },
      });
      if (!current) {
        return NextResponse.json(
          {
            ok: false,
            conflict: true,
            error:
              "This shopping item was deleted by another member while you were offline.",
          },
          { status: 409 },
        );
      }
      if (isNewerThanBase(current.updatedAt, baseUpdatedAt)) {
        return NextResponse.json(
          {
            ok: false,
            conflict: true,
            error:
              "This shopping item was updated by another member while you were offline.",
          },
          { status: 409 },
        );
      }
    } else if (type === "event.update" && eventId) {
      const current = await prisma.event.findUnique({
        where: { id: eventId },
        select: { updatedAt: true },
      });
      if (!current) {
        return NextResponse.json(
          {
            ok: false,
            conflict: true,
            error: "This event was deleted while you were offline.",
          },
          { status: 409 },
        );
      }
      if (isNewerThanBase(current.updatedAt, baseUpdatedAt)) {
        return NextResponse.json(
          {
            ok: false,
            conflict: true,
            error:
              "Event settings were updated by another organizer while you were offline.",
          },
          { status: 409 },
        );
      }
    } else if (type === "profile.update") {
      const current = await prisma.user.findUnique({
        where: { id: session.user.id },
        select: { updatedAt: true },
      });
      if (current && isNewerThanBase(current.updatedAt, baseUpdatedAt)) {
        return NextResponse.json(
          {
            ok: false,
            conflict: true,
            error:
              "Your profile was updated on another device while you were offline.",
          },
          { status: 409 },
        );
      }
    }
  }

  let result: { ok: boolean; error?: string };

  switch (type) {
    case "profile.update":
      result = await updateProfileAction(payload);
      break;
    case "event.update":
      if (!eventId) return NextResponse.json({ ok: false, error: "Missing eventId" }, { status: 400 });
      result = await updateEventAction(eventId, payload);
      break;
    case "rsvp.update":
      if (!eventId) return NextResponse.json({ ok: false, error: "Missing eventId" }, { status: 400 });
      result = await updateMyRsvpAction(eventId, payload);
      break;
    case "task.create":
      if (!eventId) return NextResponse.json({ ok: false, error: "Missing eventId" }, { status: 400 });
      result = await createTaskAction(eventId, payload);
      break;
    case "task.update":
      if (!eventId) return NextResponse.json({ ok: false, error: "Missing eventId" }, { status: 400 });
      result = await updateTaskAction(eventId, payload);
      break;
    case "task.delete":
      if (!eventId) return NextResponse.json({ ok: false, error: "Missing eventId" }, { status: 400 });
      result = await deleteTaskAction(eventId, extractStringField(payload, "taskId"));
      break;
    case "shopping.create":
      if (!eventId) return NextResponse.json({ ok: false, error: "Missing eventId" }, { status: 400 });
      result = await createShoppingItemAction(eventId, payload);
      break;
    case "shopping.update":
      if (!eventId) return NextResponse.json({ ok: false, error: "Missing eventId" }, { status: 400 });
      result = await updateShoppingItemAction(eventId, payload);
      break;
    case "shopping.delete":
      if (!eventId) return NextResponse.json({ ok: false, error: "Missing eventId" }, { status: 400 });
      result = await deleteShoppingItemAction(eventId, extractStringField(payload, "itemId"));
      break;
    case "poll.create":
      if (!eventId) return NextResponse.json({ ok: false, error: "Missing eventId" }, { status: 400 });
      result = await createPollAction(eventId, payload);
      break;
    case "poll.vote":
      if (!eventId) return NextResponse.json({ ok: false, error: "Missing eventId" }, { status: 400 });
      result = await votePollAction(eventId, payload);
      break;
    case "announcement.create":
      if (!eventId) return NextResponse.json({ ok: false, error: "Missing eventId" }, { status: 400 });
      result = await createAnnouncementAction(eventId, payload);
      break;
    case "announcement.read":
      if (!eventId) return NextResponse.json({ ok: false, error: "Missing eventId" }, { status: 400 });
      result = await markAnnouncementReadAction(
        eventId,
        extractStringField(payload, "announcementId"),
      );
      break;
    case "announcement.delete":
      if (!eventId) return NextResponse.json({ ok: false, error: "Missing eventId" }, { status: 400 });
      result = await deleteAnnouncementAction(
        eventId,
        extractStringField(payload, "announcementId"),
      );
      break;
    case "payment.submit":
      if (!eventId) return NextResponse.json({ ok: false, error: "Missing eventId" }, { status: 400 });
      result = await submitPaymentAction(eventId, payload);
      break;
    case "expense.create":
      if (!eventId) return NextResponse.json({ ok: false, error: "Missing eventId" }, { status: 400 });
      result = await createExpenseAction(eventId, payload);
      break;
    case "expense.delete":
      if (!eventId) return NextResponse.json({ ok: false, error: "Missing eventId" }, { status: 400 });
      result = await deleteExpenseAction(eventId, extractStringField(payload, "expenseId"));
      break;
    case "chat.send":
      if (!eventId) return NextResponse.json({ ok: false, error: "Missing eventId" }, { status: 400 });
      result = await sendChatMessageAction(eventId, payload);
      break;
  }

  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: result.error ?? "Sync failed" },
      { status: 400 },
    );
  }

  return NextResponse.json({ ok: true });
}
