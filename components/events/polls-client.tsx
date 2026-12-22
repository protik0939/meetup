"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import {
  BarChart3,
  Check,
  Loader2,
  Lock,
  Plus,
  Trash2,
  Unlock,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  createPollAction,
  deletePollAction,
  toggleClosePollAction,
  votePollAction,
} from "@/lib/actions/modules";
import { runOfflineCapableAction } from "@/lib/offline-queue";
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
import { Switch } from "@/components/ui/switch";
import { Modal } from "@/components/ui/modal";

export interface PollRecord {
  id: string;
  question: string;
  description: string | null;
  allowMultiple: boolean;
  isClosed: boolean;
  closesAt: string | null;
  createdByName: string;
  totalVoters: number;
  myOptionIds: string[];
  options: Array<{
    id: string;
    label: string;
    voteCount: number;
  }>;
}

export function PollsClient({
  eventId,
  canManagePolls,
  polls,
}: {
  eventId: string;
  canManagePolls: boolean;
  polls: PollRecord[];
}) {
  const router = useRouter();
  const [modalOpen, setModalOpen] = React.useState(false);
  const [question, setQuestion] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [allowMultiple, setAllowMultiple] = React.useState(false);
  const [closesAt, setClosesAt] = React.useState("");
  const [options, setOptions] = React.useState<string[]>(["", ""]);
  const [creating, setCreating] = React.useState(false);

  const [draftSelections, setDraftSelections] = React.useState<
    Record<string, string[] | undefined>
  >({});
  const [votingId, setVotingId] = React.useState<string | null>(null);
  const [closedOverrides, setClosedOverrides] = React.useState<
    Record<string, boolean>
  >({});
  const [deletedPollIds, setDeletedPollIds] = React.useState<
    Record<string, boolean>
  >({});
  const [busyPollIds, setBusyPollIds] = React.useState<Record<string, boolean>>(
    {},
  );

  const visiblePolls = React.useMemo(
    () =>
      polls
        .filter((p) => !deletedPollIds[p.id])
        .map((p) => ({
          ...p,
          isClosed: closedOverrides[p.id] ?? p.isClosed,
        })),
    [polls, deletedPollIds, closedOverrides],
  );

  function toggleChoice(poll: PollRecord, optionId: string) {
    setDraftSelections((prev) => {
      const current = prev[poll.id] ?? poll.myOptionIds;
      if (poll.allowMultiple) {
        const next = current.includes(optionId)
          ? current.filter((id) => id !== optionId)
          : [...current, optionId];
        return { ...prev, [poll.id]: next };
      }
      return { ...prev, [poll.id]: [optionId] };
    });
  }

  async function handleSubmitVote(poll: PollRecord) {
    const chosen = draftSelections[poll.id] ?? poll.myOptionIds;
    if (chosen.length === 0) {
      toast.error("Select at least one option to vote");
      return;
    }
    setVotingId(poll.id);
    const payload = { pollId: poll.id, optionIds: chosen };
    const res = await runOfflineCapableAction({
      onlineAction: () => votePollAction(eventId, payload),
      offline: {
        type: "poll.vote",
        eventId,
        payload,
        label: `Vote on "${poll.question}"`,
      },
    });
    setVotingId(null);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    if (!res.queuedOffline) {
      setDraftSelections((prev) => ({ ...prev, [poll.id]: undefined }));
      router.refresh();
    }
    toast.success(
      res.queuedOffline
        ? "Vote queued offline — will submit when back online."
        : "Vote recorded!",
    );
  }

  async function handleCreatePoll(e: React.FormEvent) {
    e.preventDefault();
    const cleanOptions = options.map((o) => o.trim()).filter(Boolean);
    if (cleanOptions.length < 2) {
      toast.error("Enter at least 2 poll options");
      return;
    }
    setCreating(true);
    const payload = {
      question,
      description,
      allowMultiple,
      closesAt: closesAt || undefined,
      options: cleanOptions,
    };
    const res = await runOfflineCapableAction({
      onlineAction: () => createPollAction(eventId, payload),
      offline: {
        type: "poll.create",
        eventId,
        payload,
        label: `Create poll "${question}"`,
      },
    });
    setCreating(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(
      res.queuedOffline
        ? "Poll saved offline — will publish when back online."
        : "Poll published",
    );
    setModalOpen(false);
    setQuestion("");
    setDescription("");
    setAllowMultiple(false);
    setClosesAt("");
    setOptions(["", ""]);
    if (!res.queuedOffline) router.refresh();
  }

  async function handleToggleClose(poll: PollRecord) {
    if (busyPollIds[poll.id]) return;
    const nextClosed = !poll.isClosed;
    const prev = closedOverrides[poll.id];

    setClosedOverrides((s) => ({ ...s, [poll.id]: nextClosed }));
    setBusyPollIds((s) => ({ ...s, [poll.id]: true }));

    const res = await toggleClosePollAction(eventId, poll.id, nextClosed);

    setBusyPollIds((s) => {
      const next = { ...s };
      delete next[poll.id];
      return next;
    });

    if (!res.ok) {
      setClosedOverrides((s) => {
        const next = { ...s };
        if (prev !== undefined) next[poll.id] = prev;
        else delete next[poll.id];
        return next;
      });
      toast.error(res.error);
      return;
    }
    toast.success(nextClosed ? "Poll closed" : "Poll reopened");
    router.refresh();
  }

  async function handleDelete(pollId: string) {
    if (busyPollIds[pollId]) return;

    setDeletedPollIds((s) => ({ ...s, [pollId]: true }));
    setBusyPollIds((s) => ({ ...s, [pollId]: true }));

    const res = await deletePollAction(eventId, pollId);

    setBusyPollIds((s) => {
      const next = { ...s };
      delete next[pollId];
      return next;
    });

    if (!res.ok) {
      setDeletedPollIds((s) => {
        const next = { ...s };
        delete next[pollId];
        return next;
      });
      toast.error(res.error);
      return;
    }
    toast.success("Poll deleted");
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-white">Polls & Group Voting</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Decide dates, menus, destinations, or activities democratically.
          </p>
        </div>
        {canManagePolls && (
          <Button onClick={() => setModalOpen(true)}>
            <Plus className="h-4 w-4" />
            Create Poll
          </Button>
        )}
      </div>

      {visiblePolls.length === 0 ? (
        <Card className="border-dashed bg-[#13151b]">
          <CardContent className="flex flex-col items-center justify-center py-14 text-center">
            <BarChart3 className="mb-3 h-8 w-8 text-orange-400" />
            <p className="text-sm font-semibold text-white">
              No active polls yet
            </p>
            <p className="mt-1 text-xs text-zinc-400">
              Launch a single or multi-choice poll to gather quick consensus.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          {visiblePolls.map((poll) => {
            const isBusy = Boolean(busyPollIds[poll.id]);
            const deadlinePassed =
              poll.closesAt && new Date(poll.closesAt) < new Date();
            const locked = Boolean(poll.isClosed || deadlinePassed);
            const totalOptionVotes = poll.options.reduce(
              (acc, o) => acc + o.voteCount,
              0,
            );
            const currentSelected =
              draftSelections[poll.id] ?? poll.myOptionIds;

            return (
              <Card key={poll.id} className="bg-[#13151b]">
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={locked ? "destructive" : "success"}>
                          {locked ? "Closed" : "Open"}
                        </Badge>
                        <Badge variant="secondary">
                          {poll.allowMultiple
                            ? "Multiple Choice"
                            : "Single Choice"}
                        </Badge>
                      </div>
                      <CardTitle className="pt-1 text-base">
                        {poll.question}
                      </CardTitle>
                      {poll.description && (
                        <CardDescription>{poll.description}</CardDescription>
                      )}
                    </div>

                    {canManagePolls && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleToggleClose(poll)}
                          title={poll.isClosed ? "Reopen poll" : "Close poll"}
                          className="rounded-lg p-1.5 text-zinc-400 hover:bg-secondary hover:text-white disabled:pointer-events-none disabled:opacity-40 cursor-pointer"
                        >
                          {isBusy ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : poll.isClosed ? (
                            <Unlock className="h-4 w-4" />
                          ) : (
                            <Lock className="h-4 w-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDelete(poll.id)}
                          title="Delete poll"
                          className="rounded-lg p-1.5 text-zinc-500 hover:bg-red-500/15 hover:text-red-400 disabled:pointer-events-none disabled:opacity-40 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </CardHeader>

                <CardContent className="space-y-3">
                  <div className="space-y-2.5">
                    {poll.options.map((opt) => {
                      const pct =
                        totalOptionVotes > 0
                          ? Math.round((opt.voteCount / totalOptionVotes) * 100)
                          : 0;
                      const isSelected = currentSelected.includes(opt.id);

                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={locked}
                          onClick={() => toggleChoice(poll, opt.id)}
                          className={`relative w-full overflow-hidden rounded-xl border p-3 text-left transition-all ${
                            locked ? "cursor-default" : "cursor-pointer"
                          } ${
                            isSelected
                              ? "border-orange-500 bg-orange-500/10"
                              : "border-border bg-[#0f1116] hover:border-zinc-700"
                          }`}
                        >
                          <div
                            className="pointer-events-none absolute inset-y-0 left-0 bg-orange-500/15 transition-all duration-300"
                            style={{ width: `${pct}%` }}
                          />
                          <div className="relative flex items-center justify-between gap-2 text-xs">
                            <span className="flex items-center gap-2 font-medium text-white">
                              <span
                                className={`flex h-4 w-4 items-center justify-center rounded-full border ${
                                  isSelected
                                    ? "border-orange-400 bg-orange-500 text-zinc-950"
                                    : "border-zinc-600"
                                }`}
                              >
                                {isSelected && (
                                  <Check className="h-2.5 w-2.5 stroke-[3]" />
                                )}
                              </span>
                              {opt.label}
                            </span>
                            <span className="font-mono text-zinc-400">
                              {opt.voteCount} ({pct}%)
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3 text-xs text-zinc-400">
                    <span>
                      {poll.totalVoters}{" "}
                      {poll.totalVoters === 1 ? "voter" : "voters"} • By{" "}
                      {poll.createdByName}
                      {poll.closesAt &&
                        ` • Deadline ${format(new Date(poll.closesAt), "MMM d, h:mm a")}`}
                    </span>

                    {!locked && (
                      <Button
                        size="sm"
                        disabled={votingId === poll.id}
                        onClick={() => handleSubmitVote(poll)}
                      >
                        {votingId === poll.id && (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        )}
                        {poll.myOptionIds.length > 0
                          ? "Update Vote"
                          : "Submit Vote"}
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create Poll Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Create Group Poll"
        description="Add options, choose single or multi-select, and set an optional voting deadline."
      >
        <form onSubmit={handleCreatePoll} className="space-y-4">
          <div className="space-y-1.5">
            <Label>Question *</Label>
            <Input
              required
              placeholder="Which weekend works best for everyone?"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label>Context / Details (Optional)</Label>
            <Input
              placeholder="Vote before Friday evening so we can lock the reservation."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <Label>Options *</Label>
            {options.map((opt, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <Input
                  required={idx < 2}
                  placeholder={`Option ${idx + 1}`}
                  value={opt}
                  onChange={(e) =>
                    setOptions((prev) =>
                      prev.map((item, i) => (i === idx ? e.target.value : item)),
                    )
                  }
                />
                {options.length > 2 && (
                  <button
                    type="button"
                    onClick={() =>
                      setOptions((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="rounded-lg p-2 text-zinc-500 hover:bg-secondary hover:text-red-400 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
            {options.length < 12 && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setOptions((prev) => [...prev, ""])}
              >
                <Plus className="h-3.5 w-3.5" />
                Add Option
              </Button>
            )}
          </div>

          <div className="flex items-center justify-between rounded-xl border border-border bg-[#0f1116] p-3.5">
            <div>
              <p className="text-sm font-medium text-white">
                Allow Multiple Selections
              </p>
              <p className="text-xs text-zinc-400">
                Let members vote for more than one option
              </p>
            </div>
            <Switch
              checked={allowMultiple}
              onCheckedChange={setAllowMultiple}
            />
          </div>

          <div className="space-y-1.5">
            <Label>Voting Deadline (Optional)</Label>
            <Input
              type="datetime-local"
              value={closesAt}
              onChange={(e) => setClosesAt(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={creating}>
              {creating && <Loader2 className="h-4 w-4 animate-spin" />}
              Publish Poll
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
