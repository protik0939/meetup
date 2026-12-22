"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  AuthorizationError,
  assertModuleEnabled,
  requireEventMembership,
  requireEventPermission,
} from "@/lib/permissions";
import {
  createExpenseSchema,
  createPaymentSchema,
  verifyPaymentSchema,
} from "@/lib/validators";
import { ModuleKey } from "@/generated/prisma/client";
import {
  dispatchPendingPushNotifications,
  queueNotifications,
} from "@/lib/notifications";
import type { ActionResult } from "@/lib/actions/events";

function formatError(err: unknown): string {
  if (err instanceof AuthorizationError) return err.message;
  if (err instanceof Error) return err.message;
  return "An unexpected error occurred.";
}

export async function submitPaymentAction(
  eventId: string,
  input: unknown,
): Promise<ActionResult> {
  try {
    await assertModuleEnabled(eventId, ModuleKey.FINANCE);
    const { session, member } = await requireEventMembership(eventId);
    const parsed = createPaymentSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Invalid payment details",
      };
    }

    const event = await prisma.event.findUnique({
      where: { id: eventId },
      select: { currency: true },
    });
    if (!event) return { ok: false, error: "Event not found" };

    await prisma.$transaction(async (tx) => {
      const targetMemberId = member.id.startsWith("virtual-superadmin-")
        ? (
            await tx.eventMember.upsert({
              where: {
                eventId_userId: { eventId, userId: session.user.id },
              },
              update: {},
              create: {
                eventId,
                userId: session.user.id,
                role: "ADMIN",
                rsvpStatus: "GOING",
              },
            })
          ).id
        : member.id;

      const payment = await tx.payment.create({
        data: {
          eventId,
          memberId: targetMemberId,
          userId: session.user.id,
          amount: parsed.data.amount,
          currency: event.currency,
          method: parsed.data.method,
          reference: parsed.data.reference || null,
          notes: parsed.data.notes || null,
          receiptUrl: parsed.data.receiptUrl || null,
          receiptPublicId: parsed.data.receiptPublicId || null,
          status: "PENDING",
        },
      });

      await tx.activityLog.create({
        data: {
          eventId,
          actorId: session.user.id,
          action: "payment.submitted",
          entityType: "Payment",
          entityId: payment.id,
          summary: `${session.user.name} submitted a ${event.currency} ${parsed.data.amount.toFixed(2)} contribution`,
        },
      });
    });

    revalidatePath(`/events/${eventId}`);
    revalidatePath(`/events/${eventId}/finance`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatError(err) };
  }
}

export async function verifyPaymentAction(
  eventId: string,
  input: unknown,
): Promise<ActionResult> {
  try {
    await assertModuleEnabled(eventId, ModuleKey.FINANCE);
    const { session } = await requireEventPermission(eventId, "finance.manage");
    const parsed = verifyPaymentSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Invalid verification input",
      };
    }

    const verifiedPayment = await prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findFirst({
        where: { id: parsed.data.paymentId, eventId },
        include: { user: true },
      });
      if (!payment) {
        throw new Error("Payment record not found.");
      }

      await tx.payment.update({
        where: { id: payment.id },
        data: {
          status: parsed.data.decision,
          verifiedById: session.user.id,
          verifiedAt: new Date(),
          rejectionReason:
            parsed.data.decision === "REJECTED"
              ? parsed.data.rejectionReason || "Rejected by verifier"
              : null,
        },
      });

      await tx.activityLog.create({
        data: {
          eventId,
          actorId: session.user.id,
          action:
            parsed.data.decision === "VERIFIED"
              ? "payment.verified"
              : "payment.rejected",
          entityType: "Payment",
          entityId: payment.id,
          summary: `${session.user.name} ${parsed.data.decision.toLowerCase()} ${payment.user.name}'s ${payment.currency} ${payment.amount.toFixed(2)} payment`,
        },
      });

      return payment;
    });

    if (verifiedPayment.userId !== session.user.id) {
      await queueNotifications([
        {
          userId: verifiedPayment.userId,
          eventId,
          type: "PAYMENT",
          title:
            parsed.data.decision === "VERIFIED"
              ? "Payment Verified"
              : "Payment Rejected",
          body: `Your ${verifiedPayment.currency} ${verifiedPayment.amount.toFixed(2)} contribution was ${parsed.data.decision.toLowerCase()} by ${session.user.name}.`,
          url: `/events/${eventId}/finance`,
        },
      ]);
      after(async () => {
        await dispatchPendingPushNotifications(25).catch(() => undefined);
      });
    }

    revalidatePath(`/events/${eventId}`);
    revalidatePath(`/events/${eventId}/finance`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatError(err) };
  }
}

export async function createExpenseAction(
  eventId: string,
  input: unknown,
): Promise<ActionResult> {
  try {
    await assertModuleEnabled(eventId, ModuleKey.FINANCE);
    const { session } = await requireEventPermission(eventId, "finance.manage");
    const parsed = createExpenseSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Invalid expense details",
      };
    }

    const event = await prisma.event.findUnique({
      where: { id: eventId },
      select: { currency: true },
    });
    if (!event) return { ok: false, error: "Event not found" };

    await prisma.$transaction(async (tx) => {
      const expense = await tx.expense.create({
        data: {
          eventId,
          title: parsed.data.title,
          description: parsed.data.description || null,
          category: parsed.data.category,
          amount: parsed.data.amount,
          currency: event.currency,
          paidById: parsed.data.paidById || session.user.id,
          splitType: parsed.data.splitType,
          receiptUrl: parsed.data.receiptUrl || null,
          receiptPublicId: parsed.data.receiptPublicId || null,
          incurredAt: parsed.data.incurredAt
            ? new Date(parsed.data.incurredAt)
            : new Date(),
        },
      });

      await tx.activityLog.create({
        data: {
          eventId,
          actorId: session.user.id,
          action: "expense.created",
          entityType: "Expense",
          entityId: expense.id,
          summary: `${session.user.name} logged expense "${expense.title}" (${event.currency} ${expense.amount.toFixed(2)})`,
        },
      });
    });

    revalidatePath(`/events/${eventId}`);
    revalidatePath(`/events/${eventId}/finance`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatError(err) };
  }
}

export async function deleteExpenseAction(
  eventId: string,
  expenseId: string,
): Promise<ActionResult> {
  try {
    await assertModuleEnabled(eventId, ModuleKey.FINANCE);
    const { session } = await requireEventPermission(eventId, "finance.manage");

    await prisma.$transaction(async (tx) => {
      const existing = await tx.expense.findFirst({
        where: { id: expenseId, eventId },
      });
      if (!existing) throw new Error("Expense not found");

      await tx.expense.delete({ where: { id: existing.id } });

      await tx.activityLog.create({
        data: {
          eventId,
          actorId: session.user.id,
          action: "expense.deleted",
          entityType: "Expense",
          summary: `${session.user.name} deleted expense "${existing.title}"`,
        },
      });
    });

    revalidatePath(`/events/${eventId}`);
    revalidatePath(`/events/${eventId}/finance`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatError(err) };
  }
}
