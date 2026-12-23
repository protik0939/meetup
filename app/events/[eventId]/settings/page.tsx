import { Suspense } from "react";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { hasEventPermission, requireEventMembership } from "@/lib/permissions";
import { MODULE_DEFINITIONS } from "@/lib/constants";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  EventSettingsClient,
  type CustomFieldRecord,
  type EventReminderRecord,
} from "@/components/events/settings-client";

async function EventSettingsContent({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  const { eventId } = await params;
  const { member } = await requireEventMembership(eventId);

  const canUpdateEvent = hasEventPermission(member, "event.update");
  const canManageModules = hasEventPermission(member, "modules.manage");
  const canDeleteEvent = hasEventPermission(member, "event.delete");

  if (!canUpdateEvent && !canManageModules && !canDeleteEvent) {
    return (
      <Card className="bg-[#13151b]">
        <CardContent className="flex flex-col items-center py-14 text-center">
          <ShieldAlert className="mb-3 h-8 w-8 text-red-400" />
          <h2 className="text-lg font-semibold text-white">
            Settings Restricted
          </h2>
          <p className="mt-1 max-w-md text-sm text-zinc-400">
            Only the Event Owner, Admins, or Managers granted settings
            permissions can modify event settings.
          </p>
          <Button className="mt-5" variant="outline" asChild>
            <Link href={`/events/${eventId}`}>Back to Overview</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const event = await prisma.event.findUnique({
    where: { id: eventId },
    include: {
      modules: true,
      customFields: {
        orderBy: { order: "asc" },
      },
      reminders: {
        orderBy: { scheduledAt: "asc" },
      },
    },
  });

  if (!event) return null;

  const hasChatConfig = event.modules.some((m) => m.moduleKey === "CHAT");
  const hasLocationConfig = event.modules.some(
    (m) => m.moduleKey === "LOCATION",
  );
  const enabledModules =
    event.modules.length > 0
      ? [
          ...event.modules.filter((m) => m.enabled).map((m) => m.moduleKey),
          ...(!hasChatConfig ? (["CHAT"] as const) : []),
          ...(!hasLocationConfig ? (["LOCATION"] as const) : []),
        ]
      : MODULE_DEFINITIONS.map((m) => m.key);

  const customFields: CustomFieldRecord[] = event.customFields.map((f) => ({
    id: f.id,
    label: f.label,
    fieldType: f.fieldType,
    value: f.value,
    section: f.section,
  }));

  const reminders: EventReminderRecord[] = event.reminders.map((r) => ({
    id: r.id,
    title: r.title,
    description: r.description,
    imageUrl: r.imageUrl ?? "",
    scheduledAt: r.scheduledAt.toISOString(),
    sentAt: r.sentAt ? r.sentAt.toISOString() : null,
  }));

  return (
    <EventSettingsClient
      event={{
        id: event.id,
        title: event.title,
        description: event.description ?? "",
        customCategoryName: event.customCategoryName ?? "",
        coverImage: event.coverImage ?? "",
        coverImagePublicId: event.coverImagePublicId ?? "",
        startDate: event.startDate.toISOString(),
        endDate: event.endDate ? event.endDate.toISOString() : "",
        location: event.location ?? "",
        locationUrl: event.locationUrl ?? "",
        budget: event.budget,
        currency: event.currency,
        status: event.status,
        visibility: event.visibility,
        updatedAt: event.updatedAt.toISOString(),
      }}
      enabledModules={enabledModules}
      customFields={customFields}
      reminders={reminders}
      canUpdateEvent={canUpdateEvent}
      canManageModules={canManageModules}
      canDeleteEvent={canDeleteEvent}
    />
  );
}

export default function EventSettingsPage({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[50vh] items-center justify-center rounded-3xl border border-border bg-[#13151b] text-sm text-zinc-400">
          Loading event settings...
        </div>
      }
    >
      <EventSettingsContent params={params} />
    </Suspense>
  );
}
