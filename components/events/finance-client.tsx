"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  CheckCircle2,
  ExternalLink,
  Loader2,
  Plus,
  Receipt,
  Trash2,
  Wallet,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import {
  createExpenseAction,
  deleteExpenseAction,
  submitPaymentAction,
  verifyPaymentAction,
} from "@/lib/actions/finance";
import { runOfflineCapableAction } from "@/lib/offline-queue";
import { formatCurrency } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { Progress } from "@/components/ui/progress";
import { ImageUpload } from "@/components/shared/image-upload";
import type { ExpenseSplitType, PaymentStatus } from "@/generated/prisma/client";

export interface PaymentRecord {
  id: string;
  userId: string;
  userName: string;
  amount: number;
  method: string;
  reference: string | null;
  notes: string | null;
  receiptUrl: string | null;
  status: PaymentStatus;
  verifiedByName: string | null;
  rejectionReason: string | null;
  createdAt: string;
}

export interface ExpenseRecord {
  id: string;
  title: string;
  description: string | null;
  category: string;
  amount: number;
  paidById: string | null;
  paidByName: string;
  splitType: ExpenseSplitType;
  receiptUrl: string | null;
  incurredAt: string;
}

export interface MemberSplitRow {
  userId: string;
  name: string;
  rsvpStatus: string;
  verifiedContributed: number;
  expensesPaidOutOfPocket: number;
  shareOwed: number;
  netBalance: number;
}

const CHART_COLORS = ["#f97316", "#fb923c", "#f59e0b", "#10b981", "#38bdf8", "#a855f7"];

export function FinanceClient({
  eventId,
  currency,
  budget,
  canManageFinance,
  payments,
  expenses,
  members,
  splitRows,
}: {
  eventId: string;
  currency: string;
  budget: number;
  canManageFinance: boolean;
  payments: PaymentRecord[];
  expenses: ExpenseRecord[];
  members: Array<{ userId: string; name: string }>;
  splitRows: MemberSplitRow[];
}) {
  const router = useRouter();

  // Payment Modal
  const [payOpen, setPayOpen] = React.useState(false);
  const [payAmount, setPayAmount] = React.useState("");
  const [payMethod, setPayMethod] = React.useState("Bank Transfer");
  const [payRef, setPayRef] = React.useState("");
  const [payNotes, setPayNotes] = React.useState("");
  const [payReceiptUrl, setPayReceiptUrl] = React.useState("");
  const [payReceiptPubId, setPayReceiptPubId] = React.useState("");
  const [submittingPay, setSubmittingPay] = React.useState(false);

  // Expense Modal
  const [expOpen, setExpOpen] = React.useState(false);
  const [expTitle, setExpTitle] = React.useState("");
  const [expCategory, setExpCategory] = React.useState("Food & Drinks");
  const [expAmount, setExpAmount] = React.useState("");
  const [expPaidBy, setExpPaidBy] = React.useState(members[0]?.userId ?? "");
  const [expSplitType, setExpSplitType] =
    React.useState<ExpenseSplitType>("EQUAL");
  const [expDesc, setExpDesc] = React.useState("");
  const [expReceiptUrl, setExpReceiptUrl] = React.useState("");
  const [expReceiptPubId, setExpReceiptPubId] = React.useState("");
  const [submittingExp, setSubmittingExp] = React.useState(false);

  // Optimistic overlays + double-tap guards
  const [paymentStatusOverrides, setPaymentStatusOverrides] = React.useState<
    Record<string, PaymentStatus>
  >({});
  const [busyPaymentIds, setBusyPaymentIds] = React.useState<
    Record<string, boolean>
  >({});
  const [deletedExpenseIds, setDeletedExpenseIds] = React.useState<
    Record<string, boolean>
  >({});
  const [busyExpenseIds, setBusyExpenseIds] = React.useState<
    Record<string, boolean>
  >({});

  const visiblePayments = React.useMemo(
    () =>
      payments.map((p) => ({
        ...p,
        status: paymentStatusOverrides[p.id] ?? p.status,
      })),
    [payments, paymentStatusOverrides],
  );

  const visibleExpenses = React.useMemo(
    () => expenses.filter((e) => !deletedExpenseIds[e.id]),
    [expenses, deletedExpenseIds],
  );

  const verifiedPool = visiblePayments
    .filter((p) => p.status === "VERIFIED")
    .reduce((acc, p) => acc + p.amount, 0);
  const pendingPool = visiblePayments
    .filter((p) => p.status === "PENDING")
    .reduce((acc, p) => acc + p.amount, 0);
  const totalExpenses = visibleExpenses.reduce((acc, e) => acc + e.amount, 0);
  const remainingPool = verifiedPool - totalExpenses;

  const overviewChartData = [
    { name: "Budget", amount: budget },
    { name: "Verified", amount: verifiedPool },
    { name: "Pending", amount: pendingPool },
    { name: "Spent", amount: totalExpenses },
  ];

  const categoryBreakdown = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const exp of visibleExpenses) {
      map.set(exp.category, (map.get(exp.category) ?? 0) + exp.amount);
    }
    return Array.from(map.entries()).map(([name, value]) => ({ name, value }));
  }, [visibleExpenses]);

  async function handleSubmitPayment(e: React.FormEvent) {
    e.preventDefault();
    setSubmittingPay(true);
    const payload = {
      amount: Number(payAmount),
      method: payMethod,
      reference: payRef,
      notes: payNotes,
      receiptUrl: payReceiptUrl,
      receiptPublicId: payReceiptPubId,
    };
    const res = await runOfflineCapableAction({
      onlineAction: () => submitPaymentAction(eventId, payload),
      offline: {
        type: "payment.submit",
        eventId,
        payload,
        label: `Submit ${currency} ${payAmount} contribution`,
      },
    });
    setSubmittingPay(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(
      res.queuedOffline
        ? "Contribution queued offline — will sync when online."
        : "Contribution submitted for verification!",
    );
    setPayOpen(false);
    setPayAmount("");
    setPayRef("");
    setPayNotes("");
    setPayReceiptUrl("");
    setPayReceiptPubId("");
    if (!res.queuedOffline) router.refresh();
  }

  async function handleVerify(
    paymentId: string,
    decision: "VERIFIED" | "REJECTED",
  ) {
    if (busyPaymentIds[paymentId]) return;
    const prev = paymentStatusOverrides[paymentId];

    setPaymentStatusOverrides((s) => ({ ...s, [paymentId]: decision }));
    setBusyPaymentIds((s) => ({ ...s, [paymentId]: true }));

    const res = await verifyPaymentAction(eventId, {
      paymentId,
      decision,
      rejectionReason:
        decision === "REJECTED" ? "Could not verify payment receipt" : "",
    });

    setBusyPaymentIds((s) => {
      const next = { ...s };
      delete next[paymentId];
      return next;
    });

    if (!res.ok) {
      setPaymentStatusOverrides((s) => {
        const next = { ...s };
        if (prev) next[paymentId] = prev;
        else delete next[paymentId];
        return next;
      });
      toast.error(res.error);
      return;
    }
    toast.success(
      decision === "VERIFIED" ? "Payment verified!" : "Payment rejected",
    );
    router.refresh();
  }

  async function handleCreateExpense(e: React.FormEvent) {
    e.preventDefault();
    setSubmittingExp(true);
    const payload = {
      title: expTitle,
      category: expCategory,
      amount: Number(expAmount),
      paidById: expPaidBy,
      splitType: expSplitType,
      description: expDesc,
      receiptUrl: expReceiptUrl,
      receiptPublicId: expReceiptPubId,
    };
    const res = await runOfflineCapableAction({
      onlineAction: () => createExpenseAction(eventId, payload),
      offline: {
        type: "expense.create",
        eventId,
        payload,
        label: `Log expense "${expTitle}"`,
      },
    });
    setSubmittingExp(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(
      res.queuedOffline
        ? "Expense queued offline — will sync when online."
        : "Expense recorded",
    );
    setExpOpen(false);
    setExpTitle("");
    setExpAmount("");
    setExpDesc("");
    setExpReceiptUrl("");
    setExpReceiptPubId("");
    if (!res.queuedOffline) router.refresh();
  }

  async function handleDeleteExpense(expenseId: string) {
    if (busyExpenseIds[expenseId]) return;
    setDeletedExpenseIds((s) => ({ ...s, [expenseId]: true }));
    setBusyExpenseIds((s) => ({ ...s, [expenseId]: true }));

    const res = await runOfflineCapableAction({
      onlineAction: () => deleteExpenseAction(eventId, expenseId),
      offline: {
        type: "expense.delete",
        eventId,
        payload: { expenseId },
        label: "Delete expense",
      },
    });

    setBusyExpenseIds((s) => {
      const next = { ...s };
      delete next[expenseId];
      return next;
    });

    if (!res.ok) {
      setDeletedExpenseIds((s) => {
        const next = { ...s };
        delete next[expenseId];
        return next;
      });
      toast.error(res.error);
      return;
    }
    toast.success(
      res.queuedOffline
        ? "Expense deletion saved offline — will sync when online."
        : "Expense removed",
    );
    if (!res.queuedOffline) router.refresh();
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-white">
            Finance & Cost Splitting
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Submit contributions with receipt proof, verify payments, log
            expenses, and track automatic per-person splits.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <Button variant="outline" onClick={() => setPayOpen(true)}>
            <Wallet className="h-4 w-4 text-orange-400" />
            Submit Contribution
          </Button>
          {canManageFinance && (
            <Button onClick={() => setExpOpen(true)}>
              <Plus className="h-4 w-4" />
              Log Expense
            </Button>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="bg-[#13151b]">
          <CardContent className="p-5">
            <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
              Planned Budget
            </p>
            <p className="mt-1.5 text-2xl font-bold text-white">
              {formatCurrency(budget, currency)}
            </p>
            <Progress
              value={budget > 0 ? (totalExpenses / budget) * 100 : 0}
              className="mt-3 h-1.5"
            />
          </CardContent>
        </Card>

        <Card className="bg-[#13151b]">
          <CardContent className="p-5">
            <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
              Verified Contributions
            </p>
            <p className="mt-1.5 text-2xl font-bold text-emerald-400">
              {formatCurrency(verifiedPool, currency)}
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              Pending verification: {formatCurrency(pendingPool, currency)}
            </p>
          </CardContent>
        </Card>

        <Card className="bg-[#13151b]">
          <CardContent className="p-5">
            <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
              Total Expenses
            </p>
            <p className="mt-1.5 text-2xl font-bold text-orange-400">
              {formatCurrency(totalExpenses, currency)}
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              Across {visibleExpenses.length} recorded items
            </p>
          </CardContent>
        </Card>

        <Card className="bg-[#13151b]">
          <CardContent className="p-5">
            <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
              Net Pool Balance
            </p>
            <p
              className={`mt-1.5 text-2xl font-bold ${
                remainingPool >= 0 ? "text-white" : "text-red-400"
              }`}
            >
              {formatCurrency(remainingPool, currency)}
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              Verified pool minus expenses
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Recharts Analytics */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="bg-[#13151b]">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Budget vs Cashflow</CardTitle>
            <CardDescription>
              Real-time comparison in {currency}
            </CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={overviewChartData}>
                <XAxis
                  dataKey="name"
                  stroke="#71717a"
                  fontSize={12}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  stroke="#71717a"
                  fontSize={12}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  cursor={{ fill: "rgba(249,115,22,0.08)" }}
                  contentStyle={{
                    backgroundColor: "#161922",
                    borderColor: "#272b38",
                    borderRadius: "12px",
                    fontSize: "12px",
                  }}
                />
                <Bar dataKey="amount" fill="#f97316" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="bg-[#13151b]">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Expenses by Category</CardTitle>
            <CardDescription>
              Distribution of logged event spending
            </CardDescription>
          </CardHeader>
          <CardContent className="flex h-64 items-center justify-center">
            {categoryBreakdown.length === 0 ? (
              <p className="text-xs text-zinc-500">
                Log expenses to visualize spending categories.
              </p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={categoryBreakdown}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={82}
                    paddingAngle={3}
                  >
                    {categoryBreakdown.map((entry, idx) => (
                      <Cell
                        key={entry.name}
                        fill={CHART_COLORS[idx % CHART_COLORS.length]}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#161922",
                      borderColor: "#272b38",
                      borderRadius: "12px",
                      fontSize: "12px",
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Automatic Cost Splitting Table */}
      <Card className="bg-[#13151b]">
        <CardHeader>
          <CardTitle>Automatic Per-Member Cost Split</CardTitle>
          <CardDescription>
            Equal-split expenses are divided automatically among attending
            members. Net balance factors in verified contributions.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border text-zinc-400">
                  <th className="pb-3 font-medium">Member</th>
                  <th className="pb-3 font-medium">Equal Share</th>
                  <th className="pb-3 font-medium">Verified Paid</th>
                  <th className="pb-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {splitRows.map((row) => (
                  <tr key={row.userId} className="text-zinc-200">
                    <td className="py-3 font-medium">
                      {row.name}{" "}
                      <span className="ml-1 text-[11px] text-zinc-500">
                        ({row.rsvpStatus})
                      </span>
                    </td>
                    <td className="py-3">
                      {formatCurrency(row.shareOwed, currency)}
                    </td>
                    <td className="py-3 text-emerald-400">
                      {formatCurrency(row.verifiedContributed, currency)}
                    </td>
                    <td className="py-3">
                      {Math.abs(row.netBalance) < 0.01 ? (
                        <Badge variant="success">Settled</Badge>
                      ) : row.netBalance > 0 ? (
                        <Badge variant="success">
                          +{formatCurrency(row.netBalance, currency)} Credit
                        </Badge>
                      ) : (
                        <Badge variant="warning">
                          Owes {formatCurrency(Math.abs(row.netBalance), currency)}
                        </Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Payments & Expenses Lists */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Contribution Submissions */}
        <Card className="bg-[#13151b]">
          <CardHeader>
            <CardTitle>
              Contributions & Verification ({visiblePayments.length})
            </CardTitle>
            <CardDescription>
              Member payment submissions and uploaded screenshots
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {visiblePayments.length === 0 ? (
              <p className="py-6 text-center text-xs text-zinc-500">
                No contributions submitted yet.
              </p>
            ) : (
              visiblePayments.map((p) => {
                const isBusy = Boolean(busyPaymentIds[p.id]);
                return (
                <div
                  key={p.id}
                  className="space-y-2.5 rounded-xl border border-border bg-[#0f1116] p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-white">
                        {p.userName} •{" "}
                        <span className="text-orange-400">
                          {formatCurrency(p.amount, currency)}
                        </span>
                      </p>
                      <p className="text-xs text-zinc-400">
                        {p.method}
                        {p.reference && ` • Ref: ${p.reference}`} •{" "}
                        {format(new Date(p.createdAt), "MMM d, yyyy")}
                      </p>
                    </div>
                    <Badge
                      variant={
                        p.status === "VERIFIED"
                          ? "success"
                          : p.status === "REJECTED"
                            ? "destructive"
                            : "warning"
                      }
                    >
                      {p.status}
                    </Badge>
                  </div>

                  {p.notes && (
                    <p className="text-xs text-zinc-300">{p.notes}</p>
                  )}

                  {p.rejectionReason && (
                    <p className="text-xs text-red-400">
                      Reason: {p.rejectionReason}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    {p.receiptUrl ? (
                      <a
                        href={p.receiptUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-orange-400 hover:underline"
                      >
                        <Receipt className="h-3.5 w-3.5" />
                        View Payment Screenshot
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : (
                      <span className="text-[11px] text-zinc-500">
                        No screenshot attached
                      </span>
                    )}

                    {canManageFinance && p.status === "PENDING" && (
                      <div className="flex items-center gap-1.5">
                        <Button
                          size="sm"
                          disabled={isBusy}
                          onClick={() => handleVerify(p.id, "VERIFIED")}
                        >
                          {isBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          )}
                          Verify
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={isBusy}
                          className="text-red-400 hover:bg-red-500/15"
                          onClick={() => handleVerify(p.id, "REJECTED")}
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Reject
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
                );
              })
            )}
          </CardContent>
        </Card>

        {/* Expenses List */}
        <Card className="bg-[#13151b]">
          <CardHeader>
            <CardTitle>Recorded Expenses ({visibleExpenses.length})</CardTitle>
            <CardDescription>
              Track vendor bills, supplies, venues, and receipts
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {visibleExpenses.length === 0 ? (
              <p className="py-6 text-center text-xs text-zinc-500">
                No expenses logged yet.
              </p>
            ) : (
              visibleExpenses.map((exp) => {
                const expBusy = Boolean(busyExpenseIds[exp.id]);
                return (
                <div
                  key={exp.id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-border bg-[#0f1116] p-4"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-white">
                        {exp.title}
                      </span>
                      <Badge variant="secondary">{exp.category}</Badge>
                      <Badge variant="outline">{exp.splitType} SPLIT</Badge>
                    </div>
                    <p className="text-xs text-zinc-400">
                      Paid by {exp.paidByName} •{" "}
                      {format(new Date(exp.incurredAt), "MMM d, yyyy")}
                    </p>
                    {exp.description && (
                      <p className="text-xs text-zinc-300">{exp.description}</p>
                    )}
                    {exp.receiptUrl && (
                      <a
                        href={exp.receiptUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 pt-1 text-xs text-orange-400 hover:underline"
                      >
                        <Receipt className="h-3.5 w-3.5" />
                        Receipt
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>

                  <div className="flex flex-col items-end gap-2">
                    <span className="text-sm font-bold text-orange-400">
                      {formatCurrency(exp.amount, currency)}
                    </span>
                    {canManageFinance && (
                      <button
                        type="button"
                        disabled={expBusy}
                        onClick={() => handleDeleteExpense(exp.id)}
                        className="rounded-md p-1 text-zinc-500 hover:bg-red-500/15 hover:text-red-400 disabled:pointer-events-none disabled:opacity-40 cursor-pointer"
                        title="Delete expense"
                      >
                        {expBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                      </button>
                    )}
                  </div>
                </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>

      {/* Submit Payment Modal */}
      <Modal
        open={payOpen}
        onClose={() => setPayOpen(false)}
        title="Submit Contribution"
        description="Record your payment and upload a screenshot for organizer verification."
      >
        <form onSubmit={handleSubmitPayment} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Amount ({currency}) *</Label>
              <Input
                type="number"
                min="0.01"
                step="0.01"
                required
                placeholder="50.00"
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Payment Method</Label>
              <Input
                placeholder="Bank Transfer, Venmo, Cash..."
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Transaction Reference (Optional)</Label>
            <Input
              placeholder="TXN-98412"
              value={payRef}
              onChange={(e) => setPayRef(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label>Payment Screenshot / Receipt</Label>
            <ImageUpload
              value={payReceiptUrl}
              onChange={(url, pubId) => {
                setPayReceiptUrl(url);
                setPayReceiptPubId(pubId ?? "");
              }}
              purpose="receipt"
              eventId={eventId}
              label="Upload Payment Screenshot"
            />
          </div>

          <div className="space-y-1.5">
            <Label>Notes (Optional)</Label>
            <Input
              placeholder="Covering my share + ice bags"
              value={payNotes}
              onChange={(e) => setPayNotes(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setPayOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submittingPay}>
              {submittingPay && <Loader2 className="h-4 w-4 animate-spin" />}
              Submit Payment
            </Button>
          </div>
        </form>
      </Modal>

      {/* Log Expense Modal */}
      <Modal
        open={expOpen}
        onClose={() => setExpOpen(false)}
        title="Log Event Expense"
        description="Record an expense and choose whether it splits equally across attending members."
      >
        <form onSubmit={handleCreateExpense} className="space-y-4">
          <div className="space-y-1.5">
            <Label>Expense Title *</Label>
            <Input
              required
              placeholder="Prime Brisket & Charcoal"
              value={expTitle}
              onChange={(e) => setExpTitle(e.target.value)}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Amount ({currency}) *</Label>
              <Input
                type="number"
                min="0.01"
                step="0.01"
                required
                placeholder="120.00"
                value={expAmount}
                onChange={(e) => setExpAmount(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Category</Label>
              <Input
                placeholder="Food & Drinks, Venue, Transport..."
                value={expCategory}
                onChange={(e) => setExpCategory(e.target.value)}
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Paid By</Label>
              <select
                value={expPaidBy}
                onChange={(e) => setExpPaidBy(e.target.value)}
                className="flex h-10 w-full rounded-lg border border-input bg-[#0f1116] px-3 text-sm text-white"
              >
                {members.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label>Cost Split Rule</Label>
              <select
                value={expSplitType}
                onChange={(e) =>
                  setExpSplitType(e.target.value as ExpenseSplitType)
                }
                className="flex h-10 w-full rounded-lg border border-input bg-[#0f1116] px-3 text-sm text-white"
              >
                <option value="EQUAL">Equal Split (Attending Members)</option>
                <option value="NONE">Covered by Budget Pool Only</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Receipt Image (Optional)</Label>
            <ImageUpload
              value={expReceiptUrl}
              onChange={(url, pubId) => {
                setExpReceiptUrl(url);
                setExpReceiptPubId(pubId ?? "");
              }}
              purpose="receipt"
              eventId={eventId}
              label="Upload Expense Receipt"
            />
          </div>

          <div className="space-y-1.5">
            <Label>Notes (Optional)</Label>
            <Input
              placeholder="Vendor invoice #104"
              value={expDesc}
              onChange={(e) => setExpDesc(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setExpOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submittingExp}>
              {submittingExp && <Loader2 className="h-4 w-4 animate-spin" />}
              Save Expense
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
