import { Suspense } from "react";
import { format, formatDistanceToNow } from "date-fns";
import { Activity } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { hasEventPermission, requireEventMembership } from "@/lib/permissions";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { UserAvatar } from "@/components/ui/avatar";
import { ModuleDisabledCard } from "@/components/events/module-disabled-card";

async function EventActivityContent({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  const { eventId } = await params;
  const { member } = await requireEventMembership(eventId);

  const mod = await prisma.eventModule.findUnique({
    where: {
      eventId_moduleKey: { eventId, moduleKey: "ACTIVITY" },
    },
  });

  if (mod && !mod.enabled) {
    return (
      <ModuleDisabledCard
        moduleName="Activity Feed"
        eventId={eventId}
        canManageModules={hasEventPermission(member, "modules.manage")}
      />
    );
  }

  const logs = await prisma.activityLog.findMany({
    where: { eventId },
    include: {
      actor: { select: { name: true, email: true, image: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Activity & Audit Feed</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Chronological audit trail of important actions across this event
          workspace.
        </p>
      </div>

      <Card className="bg-[#13151b]">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Activity className="h-4 w-4 text-orange-400" />
            Workspace Timeline ({logs.length})
          </CardTitle>
          <CardDescription>
            Every creation, verification, role change, and module toggle is
            logged automatically.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {logs.length === 0 ? (
            <p className="py-8 text-center text-xs text-zinc-500">
              No activity recorded yet.
            </p>
          ) : (
            <div className="space-y-3">
              {logs.map((log) => (
                <div
                  key={log.id}
                  className="flex items-start justify-between gap-4 rounded-xl border border-border bg-[#0f1116] p-3.5"
                >
                  <div className="flex items-start gap-3">
                    <UserAvatar
                      name={log.actor?.name ?? "System"}
                      email={log.actor?.email}
                      image={log.actor?.image}
                      size="sm"
                    />
                    <div>
                      <p className="text-sm text-zinc-200">{log.summary}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-zinc-500">
                        <Badge variant="outline" className="text-[10px]">
                          {log.action}
                        </Badge>
                        <span>
                          {format(log.createdAt, "MMM d, yyyy • h:mm a")}
                        </span>
                      </div>
                    </div>
                  </div>
                  <span className="shrink-0 text-xs text-zinc-500">
                    {formatDistanceToNow(log.createdAt, { addSuffix: true })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function EventActivityPage({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[50vh] items-center justify-center rounded-3xl border border-border bg-[#13151b] text-sm text-zinc-400">
          Loading activity feed...
        </div>
      }
    >
      <EventActivityContent params={params} />
    </Suspense>
  );
}
