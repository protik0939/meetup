"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { Calendar, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  createTaskAction,
  deleteTaskAction,
  updateTaskAction,
} from "@/lib/actions/modules";
import { runOfflineCapableAction } from "@/lib/offline-queue";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Modal } from "@/components/ui/modal";
import { Progress } from "@/components/ui/progress";
import type { TaskPriority, TaskStatus } from "@/generated/prisma/client";

export interface TaskItem {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: string | null;
  assigneeId: string | null;
  assigneeName: string | null;
  updatedAt?: string;
}

const COLUMNS: Array<{ status: TaskStatus; label: string }> = [
  { status: "TODO", label: "To Do" },
  { status: "IN_PROGRESS", label: "In Progress" },
  { status: "REVIEW", label: "In Review" },
  { status: "DONE", label: "Completed" },
];

export function TasksClient({
  eventId,
  currentUserId,
  canManageTasks,
  tasks,
  members,
}: {
  eventId: string;
  currentUserId: string;
  canManageTasks: boolean;
  tasks: TaskItem[];
  members: Array<{ userId: string; name: string }>;
}) {
  const router = useRouter();
  const [modalOpen, setModalOpen] = React.useState(false);
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [priority, setPriority] = React.useState<TaskPriority>("MEDIUM");
  const [dueDate, setDueDate] = React.useState("");
  const [assigneeId, setAssigneeId] = React.useState("");
  const [creating, setCreating] = React.useState(false);

  // Optimistic overlays + per-item busy guard
  const [statusOverrides, setStatusOverrides] = React.useState<
    Record<string, TaskStatus>
  >({});
  const [deletedIds, setDeletedIds] = React.useState<Record<string, boolean>>(
    {},
  );
  const [busyTaskIds, setBusyTaskIds] = React.useState<Record<string, boolean>>(
    {},
  );

  const visibleTasks = React.useMemo(
    () =>
      tasks
        .filter((t) => !deletedIds[t.id])
        .map((t) => ({
          ...t,
          status: statusOverrides[t.id] ?? t.status,
        })),
    [tasks, deletedIds, statusOverrides],
  );

  const completedCount = visibleTasks.filter((t) => t.status === "DONE").length;
  const pct =
    visibleTasks.length > 0
      ? Math.round((completedCount / visibleTasks.length) * 100)
      : 0;

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (creating) return;
    setCreating(true);
    const payload = {
      title,
      description,
      priority,
      dueDate: dueDate || undefined,
      assigneeId: assigneeId || undefined,
      status: "TODO" as const,
    };
    const res = await runOfflineCapableAction({
      onlineAction: () => createTaskAction(eventId, payload),
      offline: {
        type: "task.create",
        eventId,
        payload,
        label: `Create task "${title}"`,
      },
    });
    setCreating(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(
      res.queuedOffline
        ? "Task queued offline — will sync when online."
        : "Task added",
    );
    setModalOpen(false);
    setTitle("");
    setDescription("");
    setDueDate("");
    setAssigneeId("");
    if (!res.queuedOffline) router.refresh();
  }

  async function handleStatusChange(taskId: string, nextStatus: TaskStatus) {
    if (busyTaskIds[taskId]) return;
    const prevOverride = statusOverrides[taskId];

    // Instant UI update
    setStatusOverrides((prev) => ({ ...prev, [taskId]: nextStatus }));
    setBusyTaskIds((prev) => ({ ...prev, [taskId]: true }));

    const currentTask = tasks.find((t) => t.id === taskId);
    const payload = { taskId, status: nextStatus };
    const res = await runOfflineCapableAction({
      onlineAction: () => updateTaskAction(eventId, payload),
      offline: {
        type: "task.update",
        eventId,
        payload,
        label: `Update task "${currentTask?.title ?? ""}"`,
        baseUpdatedAt: currentTask?.updatedAt,
      },
    });

    setBusyTaskIds((prev) => {
      const next = { ...prev };
      delete next[taskId];
      return next;
    });

    if (!res.ok) {
      // Roll back optimistic state
      setStatusOverrides((prev) => {
        const next = { ...prev };
        if (prevOverride) next[taskId] = prevOverride;
        else delete next[taskId];
        return next;
      });
      toast.error(res.error);
      return;
    }

    toast.success(
      res.queuedOffline
        ? "Task update queued offline."
        : "Task status updated",
    );
    if (!res.queuedOffline) router.refresh();
  }

  async function handleDelete(taskId: string) {
    if (busyTaskIds[taskId]) return;

    // Instant UI removal
    setDeletedIds((prev) => ({ ...prev, [taskId]: true }));
    setBusyTaskIds((prev) => ({ ...prev, [taskId]: true }));

    const res = await runOfflineCapableAction({
      onlineAction: () => deleteTaskAction(eventId, taskId),
      offline: {
        type: "task.delete",
        eventId,
        payload: { taskId },
        label: "Delete task",
      },
    });

    setBusyTaskIds((prev) => {
      const next = { ...prev };
      delete next[taskId];
      return next;
    });

    if (!res.ok) {
      // Roll back removal
      setDeletedIds((prev) => {
        const next = { ...prev };
        delete next[taskId];
        return next;
      });
      toast.error(res.error);
      return;
    }

    toast.success(
      res.queuedOffline
        ? "Task deletion saved offline — will sync when online."
        : "Task deleted",
    );
    if (!res.queuedOffline) router.refresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-white">Tasks & Milestones</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Assign responsibilities, set priorities and deadlines, and track
            execution progress.
          </p>
        </div>
        {canManageTasks && (
          <Button onClick={() => setModalOpen(true)}>
            <Plus className="h-4 w-4" />
            New Task
          </Button>
        )}
      </div>

      {/* Overall Progress */}
      <Card className="bg-[#13151b]">
        <CardContent className="p-5">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-medium text-zinc-300">
              Completion Progress ({completedCount} of {visibleTasks.length}{" "}
              tasks)
            </span>
            <span className="font-bold text-orange-400">{pct}%</span>
          </div>
          <Progress value={pct} />
        </CardContent>
      </Card>

      {/* 4-Column Board */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {COLUMNS.map((col) => {
          const colTasks = visibleTasks.filter((t) => t.status === col.status);
          return (
            <Card key={col.status} className="bg-[#13151b]">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center justify-between text-sm">
                  <span>{col.label}</span>
                  <Badge variant="secondary">{colTasks.length}</Badge>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {colTasks.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-border py-8 text-center text-xs text-zinc-500">
                    No tasks
                  </p>
                ) : (
                  colTasks.map((task) => {
                    const isBusy = Boolean(busyTaskIds[task.id]);
                    const canUpdateThis =
                      canManageTasks || task.assigneeId === currentUserId;
                    return (
                      <div
                        key={task.id}
                        className={`space-y-2.5 rounded-xl border border-border bg-[#0f1116] p-3.5 transition-opacity ${
                          isBusy ? "opacity-70" : ""
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <Badge
                            variant={
                              task.priority === "URGENT"
                                ? "destructive"
                                : task.priority === "HIGH"
                                  ? "warning"
                                  : "secondary"
                            }
                            className="text-[10px]"
                          >
                            {task.priority}
                          </Badge>
                          {canManageTasks && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDelete(task.id)}
                              className="rounded p-1 text-zinc-500 hover:bg-red-500/15 hover:text-red-400 disabled:pointer-events-none disabled:opacity-40 cursor-pointer"
                              aria-label="Delete task"
                            >
                              {isBusy ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Trash2 className="h-3.5 w-3.5" />
                              )}
                            </button>
                          )}
                        </div>

                        <p className="text-sm font-semibold text-white">
                          {task.title}
                        </p>

                        {task.description && (
                          <p className="text-xs leading-relaxed text-zinc-400">
                            {task.description}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
                          <span>
                            {task.assigneeName
                              ? `Assignee: ${task.assigneeName}`
                              : "Unassigned"}
                          </span>
                          {task.dueDate && (
                            <span className="inline-flex items-center gap-1 text-orange-300">
                              <Calendar className="h-3 w-3" />
                              {format(new Date(task.dueDate), "MMM d")}
                            </span>
                          )}
                        </div>

                        {canUpdateThis && (
                          <select
                            disabled={isBusy}
                            value={task.status}
                            onChange={(e) =>
                              handleStatusChange(
                                task.id,
                                e.target.value as TaskStatus,
                              )
                            }
                            className="mt-1 flex h-8 w-full rounded-lg border border-border bg-[#13151b] px-2 text-xs text-zinc-200 disabled:opacity-50"
                          >
                            {COLUMNS.map((c) => (
                              <option key={c.status} value={c.status}>
                                Move to: {c.label}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    );
                  })
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Create Task Modal */}
      <Modal
        open={modalOpen}
        onClose={() => !creating && setModalOpen(false)}
        title="Create Task"
        description="Assign an actionable task with priority and deadline."
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="space-y-1.5">
            <Label>Task Title *</Label>
            <Input
              required
              placeholder="Book sound equipment & generator"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label>Description</Label>
            <Textarea
              placeholder="Include vendor contacts, specs, or checklist details..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label>Priority</Label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="flex h-10 w-full rounded-lg border border-input bg-[#0f1116] px-3 text-sm text-white"
              >
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
                <option value="URGENT">Urgent</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <Label>Assign To</Label>
              <select
                value={assigneeId}
                onChange={(e) => setAssigneeId(e.target.value)}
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

            <div className="space-y-1.5">
              <Label>Deadline</Label>
              <Input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>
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
              {creating ? "Creating..." : "Create Task"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
