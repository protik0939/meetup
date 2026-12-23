import { Suspense } from "react";
import { prisma } from "@/lib/prisma";
import { hasEventPermission, requireEventMembership } from "@/lib/permissions";
import { ModuleDisabledCard } from "@/components/events/module-disabled-card";
import { TasksClient, type TaskItem } from "@/components/events/tasks-client";

async function EventTasksContent({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  const { eventId } = await params;
  const { session, member } = await requireEventMembership(eventId);

  const mod = await prisma.eventModule.findUnique({
    where: {
      eventId_moduleKey: { eventId, moduleKey: "TASKS" },
    },
  });

  if (mod && !mod.enabled) {
    return (
      <ModuleDisabledCard
        moduleName="Tasks"
        eventId={eventId}
        canManageModules={hasEventPermission(member, "modules.manage")}
      />
    );
  }

  const [tasks, members] = await Promise.all([
    prisma.task.findMany({
      where: { eventId },
      include: { assignee: { select: { name: true } } },
      orderBy: [{ createdAt: "desc" }],
    }),
    prisma.eventMember.findMany({
      where: { eventId },
      include: { user: { select: { name: true } } },
      orderBy: { joinedAt: "asc" },
    }),
  ]);

  const items: TaskItem[] = tasks.map((t) => ({
    id: t.id,
    title: t.title,
    description: t.description,
    status: t.status,
    priority: t.priority,
    dueDate: t.dueDate ? t.dueDate.toISOString() : null,
    assigneeId: t.assigneeId,
    assigneeName: t.assignee?.name ?? null,
    updatedAt: t.updatedAt.toISOString(),
  }));

  return (
    <TasksClient
      eventId={eventId}
      currentUserId={session.user.id}
      canManageTasks={hasEventPermission(member, "tasks.manage")}
      tasks={items}
      members={members.map((m) => ({ userId: m.userId, name: m.user.name }))}
    />
  );
}

export default function EventTasksPage({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[50vh] items-center justify-center rounded-3xl border border-border bg-[#13151b] text-sm text-zinc-400">
          Loading tasks...
        </div>
      }
    >
      <EventTasksContent params={params} />
    </Suspense>
  );
}
