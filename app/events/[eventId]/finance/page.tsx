import { Suspense } from "react";
import { prisma } from "@/lib/prisma";
import { hasEventPermission, requireEventMembership } from "@/lib/permissions";
import { ModuleDisabledCard } from "@/components/events/module-disabled-card";
import {
  FinanceClient,
  type ExpenseRecord,
  type MemberSplitRow,
  type PaymentRecord,
} from "@/components/events/finance-client";

async function EventFinanceContent({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  const { eventId } = await params;
  const { member } = await requireEventMembership(eventId);

  const [event, mod] = await Promise.all([
    prisma.event.findUnique({
      where: { id: eventId },
      select: { budget: true, currency: true },
    }),
    prisma.eventModule.findUnique({
      where: {
        eventId_moduleKey: { eventId, moduleKey: "FINANCE" },
      },
    }),
  ]);

  if (!event) return null;
  if (mod && !mod.enabled) {
    return (
      <ModuleDisabledCard
        moduleName="Finance"
        eventId={eventId}
        canManageModules={hasEventPermission(member, "modules.manage")}
      />
    );
  }

  const [members, payments, expenses] = await Promise.all([
    prisma.eventMember.findMany({
      where: { eventId },
      include: { user: { select: { name: true } } },
      orderBy: { joinedAt: "asc" },
    }),
    prisma.payment.findMany({
      where: { eventId },
      include: {
        user: { select: { name: true } },
        verifiedBy: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.expense.findMany({
      where: { eventId },
      include: {
        paidBy: { select: { name: true } },
      },
      orderBy: { incurredAt: "desc" },
    }),
  ]);

  const equalSplitTotal = expenses
    .filter((e) => e.splitType === "EQUAL")
    .reduce((acc, e) => acc + e.amount, 0);

  const activeParticipants = members.filter((m) => m.rsvpStatus !== "NOT_GOING");
  const divisor = activeParticipants.length || members.length || 1;
  const targetBasis =
    equalSplitTotal > 0 ? equalSplitTotal : event.budget > 0 ? event.budget : 0;
  const perPersonShare = targetBasis / divisor;

  const splitRows: MemberSplitRow[] = members.map((m) => {
    const verifiedContributed = payments
      .filter((p) => p.userId === m.userId && p.status === "VERIFIED")
      .reduce((acc, p) => acc + p.amount, 0);

    const expensesPaidOutOfPocket = expenses
      .filter((e) => e.paidById === m.userId)
      .reduce((acc, e) => acc + e.amount, 0);

    const shareOwed = m.rsvpStatus === "NOT_GOING" ? 0 : perPersonShare;
    const netBalance = verifiedContributed - shareOwed;

    return {
      userId: m.userId,
      name: m.user.name,
      rsvpStatus: m.rsvpStatus.replace("_", " "),
      verifiedContributed,
      expensesPaidOutOfPocket,
      shareOwed,
      netBalance,
    };
  });

  const paymentRecords: PaymentRecord[] = payments.map((p) => ({
    id: p.id,
    userId: p.userId,
    userName: p.user.name,
    amount: p.amount,
    method: p.method,
    reference: p.reference,
    notes: p.notes,
    receiptUrl: p.receiptUrl,
    status: p.status,
    verifiedByName: p.verifiedBy?.name ?? null,
    rejectionReason: p.rejectionReason,
    createdAt: p.createdAt.toISOString(),
  }));

  const expenseRecords: ExpenseRecord[] = expenses.map((e) => ({
    id: e.id,
    title: e.title,
    description: e.description,
    category: e.category,
    amount: e.amount,
    paidById: e.paidById,
    paidByName: e.paidBy?.name ?? "Organizer",
    splitType: e.splitType,
    receiptUrl: e.receiptUrl,
    incurredAt: e.incurredAt.toISOString(),
  }));

  return (
    <FinanceClient
      eventId={eventId}
      currency={event.currency}
      budget={event.budget}
      canManageFinance={hasEventPermission(member, "finance.manage")}
      payments={paymentRecords}
      expenses={expenseRecords}
      members={members.map((m) => ({ userId: m.userId, name: m.user.name }))}
      splitRows={splitRows}
    />
  );
}

export default function EventFinancePage({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[50vh] items-center justify-center rounded-3xl border border-border bg-[#13151b] text-sm text-zinc-400">
          Loading finance...
        </div>
      }
    >
      <EventFinanceContent params={params} />
    </Suspense>
  );
}
