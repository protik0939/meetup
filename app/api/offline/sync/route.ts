import { NextResponse } from "next/server";
import { z } from "zod";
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
  ]),
  eventId: z.string().optional(),
  payload: z.unknown(),
});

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

  const { type, eventId, payload } = parsed.data;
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
  }

  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: result.error ?? "Sync failed" },
      { status: 400 },
    );
  }

  return NextResponse.json({ ok: true });
}
