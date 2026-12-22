import Link from "next/link";
import { Blocks } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export function ModuleDisabledCard({
  moduleName,
  eventId,
  canManageModules,
}: {
  moduleName: string;
  eventId: string;
  canManageModules: boolean;
}) {
  return (
    <Card className="border-dashed bg-[#13151b]">
      <CardContent className="flex flex-col items-center justify-center py-16 text-center">
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-500/12 text-orange-400">
          <Blocks className="h-6 w-6" />
        </div>
        <h2 className="text-lg font-semibold text-white">
          {moduleName} Module is Disabled
        </h2>
        <p className="mt-1.5 max-w-md text-sm text-zinc-400">
          This module is currently turned off for this event workspace.
          {canManageModules
            ? " You can enable it anytime in Event Settings."
            : " Ask an event organizer if your team needs it enabled."}
        </p>
        <div className="mt-5 flex gap-2">
          <Button variant="outline" asChild>
            <Link href={`/events/${eventId}`}>Back to Overview</Link>
          </Button>
          {canManageModules && (
            <Button asChild>
              <Link href={`/events/${eventId}/settings`}>Open Settings</Link>
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
