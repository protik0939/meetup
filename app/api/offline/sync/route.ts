import { NextResponse } from "next/server";
import { z } from "zod";
import { updateMyRsvpAction } from "@/lib/actions/members";
import { updateProfileAction } from "@/lib/actions/profile";
import {
  createAnnouncementAction,
  createShoppingItemAction,
  createTaskAction,
  markAnnouncementReadAction,
  updateShoppingItemAction,
  updateTaskAction,
  votePollAction,
} from "@/lib/actions/modules";
import {
  createExpenseAction,
  submitPaymentAction,
} from "@/lib/actions/finance";
import { getSession } from "@/lib/permissions";

const syncPayloadSchema = z.object({
  type: z.enum([
    "rsvp.update",
    "profile.update",
    "task.create",
    "task.update",
    "shopping.create",
    "shopping.update",
    "poll.vote",
    "announcement.create",
    "announcement.read",
    "payment.submit",
    "expense.create",
  ]),
  eventId: z.string().optional(),
  payload: z.unknown(),
});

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
    case "shopping.create":
      if (!eventId) return NextResponse.json({ ok: false, error: "Missing eventId" }, { status: 400 });
      result = await createShoppingItemAction(eventId, payload);
      break;
    case "shopping.update":
      if (!eventId) return NextResponse.json({ ok: false, error: "Missing eventId" }, { status: 400 });
      result = await updateShoppingItemAction(eventId, payload);
      break;
    case "poll.vote":
      if (!eventId) return NextResponse.json({ ok: false, error: "Missing eventId" }, { status: 400 });
      result = await votePollAction(eventId, payload);
      break;
    case "announcement.create":
      if (!eventId) return NextResponse.json({ ok: false, error: "Missing eventId" }, { status: 400 });
      result = await createAnnouncementAction(eventId, payload);
      break;
    case "announcement.read": {
      if (!eventId) return NextResponse.json({ ok: false, error: "Missing eventId" }, { status: 400 });
      const announcementId =
        typeof payload === "object" && payload !== null && "announcementId" in payload
          ? String((payload as { announcementId: string }).announcementId)
          : "";
      result = await markAnnouncementReadAction(eventId, announcementId);
      break;
    }
    case "payment.submit":
      if (!eventId) return NextResponse.json({ ok: false, error: "Missing eventId" }, { status: 400 });
      result = await submitPaymentAction(eventId, payload);
      break;
    case "expense.create":
      if (!eventId) return NextResponse.json({ ok: false, error: "Missing eventId" }, { status: 400 });
      result = await createExpenseAction(eventId, payload);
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
