"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  createShoppingItemAction,
  deleteShoppingItemAction,
  updateShoppingItemAction,
} from "@/lib/actions/modules";
import { runOfflineCapableAction } from "@/lib/offline-queue";
import { formatCurrency } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";

export interface ShoppingRecord {
  id: string;
  name: string;
  category: string;
  quantity: number;
  unit: string;
  estimatedCost: number;
  actualCost: number | null;
  purchased: boolean;
  assignedToId: string | null;
  assignedToName: string | null;
  createdById: string;
  notes: string | null;
  updatedAt?: string;
}

export function ShoppingClient({
  eventId,
  currency,
  currentUserId,
  canManageShopping,
  items,
  members,
}: {
  eventId: string;
  currency: string;
  currentUserId: string;
  canManageShopping: boolean;
  items: ShoppingRecord[];
  members: Array<{ userId: string; name: string }>;
}) {
  const router = useRouter();
  const [filter, setFilter] = React.useState<"all" | "pending" | "purchased">(
    "all",
  );
  const [modalOpen, setModalOpen] = React.useState(false);

  const [name, setName] = React.useState("");
  const [category, setCategory] = React.useState("Food & Beverages");
  const [quantity, setQuantity] = React.useState("1");
  const [unit, setUnit] = React.useState("pcs");
  const [estimatedCost, setEstimatedCost] = React.useState("0");
  const [assignedToId, setAssignedToId] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [creating, setCreating] = React.useState(false);

  // Optimistic overlays + per-item busy guard
  const [purchasedOverrides, setPurchasedOverrides] = React.useState<
    Record<string, boolean>
  >({});
  const [deletedIds, setDeletedIds] = React.useState<Record<string, boolean>>(
    {},
  );
  const [busyItemIds, setBusyItemIds] = React.useState<Record<string, boolean>>(
    {},
  );

  const visibleItems = React.useMemo(
    () =>
      items
        .filter((i) => !deletedIds[i.id])
        .map((i) => ({
          ...i,
          purchased: purchasedOverrides[i.id] ?? i.purchased,
        })),
    [items, deletedIds, purchasedOverrides],
  );

  const totalEstimated = visibleItems.reduce(
    (acc, i) => acc + i.estimatedCost,
    0,
  );
  const totalPurchasedCost = visibleItems
    .filter((i) => i.purchased)
    .reduce((acc, i) => acc + (i.actualCost ?? i.estimatedCost), 0);

  const filteredItems = visibleItems.filter((item) => {
    if (filter === "pending") return !item.purchased;
    if (filter === "purchased") return item.purchased;
    return true;
  });

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (creating) return;
    setCreating(true);
    const payload = {
      name,
      category,
      quantity: Number(quantity) || 1,
      unit,
      estimatedCost: Number(estimatedCost) || 0,
      assignedToId: assignedToId || undefined,
      notes,
    };
    const res = await runOfflineCapableAction({
      onlineAction: () => createShoppingItemAction(eventId, payload),
      offline: {
        type: "shopping.create",
        eventId,
        payload,
        label: `Add "${name}"`,
      },
    });
    setCreating(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(
      res.queuedOffline
        ? "Item queued offline — will sync automatically."
        : "Item added to shopping list",
    );
    setModalOpen(false);
    setName("");
    setEstimatedCost("0");
    setNotes("");
    if (!res.queuedOffline) router.refresh();
  }

  async function handleTogglePurchased(item: ShoppingRecord) {
    if (busyItemIds[item.id]) return;
    const nextPurchased = !item.purchased;
    const prevOverride = purchasedOverrides[item.id];

    // Instant UI update
    setPurchasedOverrides((prev) => ({ ...prev, [item.id]: nextPurchased }));
    setBusyItemIds((prev) => ({ ...prev, [item.id]: true }));

    const payload = { itemId: item.id, purchased: nextPurchased };
    const res = await runOfflineCapableAction({
      onlineAction: () => updateShoppingItemAction(eventId, payload),
      offline: {
        type: "shopping.update",
        eventId,
        payload,
        label: `Update "${item.name}"`,
        baseUpdatedAt: item.updatedAt,
      },
    });

    setBusyItemIds((prev) => {
      const next = { ...prev };
      delete next[item.id];
      return next;
    });

    if (!res.ok) {
      setPurchasedOverrides((prev) => {
        const next = { ...prev };
        if (prevOverride !== undefined) next[item.id] = prevOverride;
        else delete next[item.id];
        return next;
      });
      toast.error(res.error);
      return;
    }

    toast.success(
      res.queuedOffline
        ? "Shopping update queued offline."
        : nextPurchased
          ? `Marked "${item.name}" purchased`
          : "Marked pending",
    );
    if (!res.queuedOffline) router.refresh();
  }

  async function handleDelete(itemId: string) {
    if (busyItemIds[itemId]) return;

    // Instant UI removal
    setDeletedIds((prev) => ({ ...prev, [itemId]: true }));
    setBusyItemIds((prev) => ({ ...prev, [itemId]: true }));

    const res = await runOfflineCapableAction({
      onlineAction: () => deleteShoppingItemAction(eventId, itemId),
      offline: {
        type: "shopping.delete",
        eventId,
        payload: { itemId },
        label: "Delete shopping item",
      },
    });

    setBusyItemIds((prev) => {
      const next = { ...prev };
      delete next[itemId];
      return next;
    });

    if (!res.ok) {
      setDeletedIds((prev) => {
        const next = { ...prev };
        delete next[itemId];
        return next;
      });
      toast.error(res.error);
      return;
    }

    toast.success(
      res.queuedOffline
        ? "Item removal saved offline — will sync when online."
        : "Shopping item removed",
    );
    if (!res.queuedOffline) router.refresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-white">
            Shopping & Resources
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Coordinate supplies, food, equipment, item assignments, and
            estimated costs.
          </p>
        </div>
        <Button onClick={() => setModalOpen(true)}>
          <Plus className="h-4 w-4" />
          Add Item
        </Button>
      </div>

      {/* Summary Strip */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="bg-[#13151b]">
          <CardContent className="p-5">
            <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
              Items Purchased
            </p>
            <p className="mt-1 text-2xl font-bold text-white">
              {visibleItems.filter((i) => i.purchased).length} /{" "}
              {visibleItems.length}
            </p>
          </CardContent>
        </Card>
        <Card className="bg-[#13151b]">
          <CardContent className="p-5">
            <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
              Estimated Total
            </p>
            <p className="mt-1 text-2xl font-bold text-orange-400">
              {formatCurrency(totalEstimated, currency)}
            </p>
          </CardContent>
        </Card>
        <Card className="bg-[#13151b]">
          <CardContent className="p-5">
            <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
              Purchased Spend
            </p>
            <p className="mt-1 text-2xl font-bold text-emerald-400">
              {formatCurrency(totalPurchasedCost, currency)}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Filter Pills */}
      <div className="flex gap-2">
        {(["all", "pending", "purchased"] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-medium capitalize transition-colors cursor-pointer ${
              filter === f
                ? "bg-primary text-primary-foreground"
                : "border border-border bg-[#13151b] text-zinc-400 hover:text-white"
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      {/* Items List */}
      {filteredItems.length === 0 ? (
        <Card className="border-dashed bg-[#13151b]">
          <CardContent className="flex flex-col items-center justify-center py-14 text-center">
            <ShoppingBag className="mb-3 h-8 w-8 text-orange-400" />
            <p className="text-sm font-semibold text-white">
              No shopping items in this view
            </p>
            <p className="mt-1 text-xs text-zinc-400">
              Add groceries, decorations, gear, or supplies for your team.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3">
          {filteredItems.map((item) => {
            const isBusy = Boolean(busyItemIds[item.id]);
            const canDelete =
              canManageShopping || item.createdById === currentUserId;
            return (
              <div
                key={item.id}
                className={`flex flex-col justify-between gap-3 rounded-2xl border border-border bg-[#13151b] p-4 transition-opacity sm:flex-row sm:items-center ${
                  isBusy ? "opacity-70" : ""
                }`}
              >
                <div className="flex items-start gap-3.5">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleTogglePurchased(item)}
                    className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border transition-colors disabled:pointer-events-none disabled:opacity-50 cursor-pointer ${
                      item.purchased
                        ? "border-emerald-500 bg-emerald-500 text-zinc-950"
                        : "border-zinc-600 bg-[#0f1116] hover:border-orange-400"
                    }`}
                  >
                    {isBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      item.purchased && (
                        <Check className="h-4 w-4 stroke-[2.5]" />
                      )
                    )}
                  </button>

                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-sm font-semibold ${
                          item.purchased
                            ? "text-zinc-500 line-through"
                            : "text-white"
                        }`}
                      >
                        {item.name}
                      </span>
                      <Badge variant="secondary">
                        {item.quantity} {item.unit}
                      </Badge>
                      <Badge variant="outline">{item.category}</Badge>
                    </div>
                    <p className="mt-1 text-xs text-zinc-400">
                      {item.assignedToName
                        ? `Assigned to ${item.assignedToName}`
                        : "Anyone can pick up"}
                      {item.notes && ` • ${item.notes}`}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 self-end sm:self-center">
                  <span className="text-sm font-semibold text-orange-300">
                    Est. {formatCurrency(item.estimatedCost, currency)}
                  </span>
                  {canDelete && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDelete(item.id)}
                      className="rounded-lg p-1.5 text-zinc-500 hover:bg-red-500/15 hover:text-red-400 disabled:pointer-events-none disabled:opacity-40 cursor-pointer"
                      aria-label="Delete item"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add Item Modal */}
      <Modal
        open={modalOpen}
        onClose={() => !creating && setModalOpen(false)}
        title="Add Shopping or Resource Item"
        description="Assign an item with quantity and estimated cost."
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="space-y-1.5">
            <Label>Item Name *</Label>
            <Input
              required
              placeholder="Charcoal Briquettes & Lighter Fluid"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label>Quantity</Label>
              <Input
                type="number"
                min="0.1"
                step="0.1"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Unit</Label>
              <Input
                placeholder="pcs, kg, packs, boxes"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Est. Cost ({currency})</Label>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={estimatedCost}
                onChange={(e) => setEstimatedCost(e.target.value)}
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Category</Label>
              <Input
                placeholder="Food & Beverages, Decor, Gear..."
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Assign Member</Label>
              <select
                value={assignedToId}
                onChange={(e) => setAssignedToId(e.target.value)}
                className="flex h-10 w-full rounded-lg border border-input bg-[#0f1116] px-3 text-sm text-white"
              >
                <option value="">Unassigned</option>
                {members.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Notes (Optional)</Label>
            <Input
              placeholder="Brand preference or store details"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={creating}
              onClick={() => setModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={creating}>
              {creating && <Loader2 className="h-4 w-4 animate-spin" />}
              {creating ? "Adding..." : "Add Item"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
