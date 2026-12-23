import { Suspense } from "react";
import { prisma } from "@/lib/prisma";
import { hasEventPermission, requireEventMembership } from "@/lib/permissions";
import { isAblyConfigured } from "@/lib/ably";
import { ModuleDisabledCard } from "@/components/events/module-disabled-card";
import { LiveMapClient } from "@/components/events/live-map-client";

async function EventLiveMapContent({
  params,
  searchParams,
}: {
  params: Promise<{ eventId: string }>;
  searchParams: Promise<{ autostart?: string }>;
}) {
  const [{ eventId }, sp] = await Promise.all([params, searchParams]);
  const { session, member } = await requireEventMembership(eventId);

  const [event, mod] = await Promise.all([
    prisma.event.findUnique({
      where: { id: eventId },
      select: { title: true, location: true, locationUrl: true },
    }),
    prisma.eventModule.findUnique({
      where: {
        eventId_moduleKey: { eventId, moduleKey: "LOCATION" },
      },
    }),
  ]);

  if (!event) return null;
  if (mod && !mod.enabled) {
    return (
      <ModuleDisabledCard
        moduleName="Live Map"
        eventId={eventId}
        canManageModules={hasEventPermission(member, "modules.manage")}
      />
    );
  }

  return (
    <LiveMapClient
      eventId={eventId}
      eventTitle={event.title}
      eventLocation={event.location}
      eventLocationUrl={event.locationUrl}
      currentUser={{
        id: session.user.id,
        name: session.user.name,
        image: session.user.image ?? null,
      }}
      ablyEnabled={isAblyConfigured()}
      autoStart={sp.autostart === "1"}
    />
  );
}

export default function EventLiveMapPage({
  params,
  searchParams,
}: {
  params: Promise<{ eventId: string }>;
  searchParams: Promise<{ autostart?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex h-[calc(100vh-8rem)] items-center justify-center rounded-3xl border border-border bg-[#13151b] text-sm text-zinc-400 lg:h-[calc(100vh-4.5rem)]">
          Loading live map...
        </div>
      }
    >
      <EventLiveMapContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
