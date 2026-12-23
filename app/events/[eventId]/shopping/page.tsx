import { Suspense } from "react";
import { prisma } from "@/lib/prisma";
import { hasEventPermission, requireEventMembership } from "@/lib/permissions";
import { ModuleDisabledCard } from "@/components/events/module-disabled-card";
import {
  ShoppingClient,
  type ShoppingRecord,
} from "@/components/events/shopping-client";

async function EventShoppingContent({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  const { eventId } = await params;
  const { session, member } = await requireEventMembership(eventId);

  const [event, mod] = await Promise.all([
    prisma.event.findUnique({
      where: { id: eventId },
      select: { currency: true },
    }),
    prisma.eventModule.findUnique({
      where: {
        eventId_moduleKey: { eventId, moduleKey: "SHOPPING" },
      },
    }),
  ]);

  if (!event) return null;
  if (mod && !mod.enabled) {
    return (
      <ModuleDisabledCard
        moduleName="Shopping & Resources"
        eventId={eventId}
        canManageModules={hasEventPermission(member, "modules.manage")}
      />
    );
  }

  const [items, members] = await Promise.all([
    prisma.shoppingItem.findMany({
      where: { eventId },
      include: {
        assignedTo: { select: { name: true } },
      },
      orderBy: [{ purchased: "asc" }, { createdAt: "desc" }],
    }),
    prisma.eventMember.findMany({
      where: { eventId },
      include: { user: { select: { name: true } } },
      orderBy: { joinedAt: "asc" },
    }),
  ]);

  const records: ShoppingRecord[] = items.map((i) => ({
    id: i.id,
    name: i.name,
    category: i.category,
    quantity: i.quantity,
    unit: i.unit,
    estimatedCost: i.estimatedCost,
    actualCost: i.actualCost,
    purchased: i.purchased,
    assignedToId: i.assignedToId,
    assignedToName: i.assignedTo?.name ?? null,
    createdById: i.createdById,
    notes: i.notes,
    updatedAt: i.updatedAt.toISOString(),
  }));

  return (
    <ShoppingClient
      eventId={eventId}
      currency={event.currency}
      currentUserId={session.user.id}
      canManageShopping={hasEventPermission(member, "shopping.manage")}
      items={records}
      members={members.map((m) => ({ userId: m.userId, name: m.user.name }))}
    />
  );
}

export default function EventShoppingPage({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[50vh] items-center justify-center rounded-3xl border border-border bg-[#13151b] text-sm text-zinc-400">
          Loading shopping list...
        </div>
      }
    >
      <EventShoppingContent params={params} />
    </Suspense>
  );
}
