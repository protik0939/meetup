import { prisma } from "@/lib/prisma";
import { hasEventPermission, requireEventMembership } from "@/lib/permissions";
import { ModuleDisabledCard } from "@/components/events/module-disabled-card";
import { PollsClient, type PollRecord } from "@/components/events/polls-client";

export default async function EventPollsPage({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  const { eventId } = await params;
  const { session, member } = await requireEventMembership(eventId);

  const mod = await prisma.eventModule.findUnique({
    where: {
      eventId_moduleKey: { eventId, moduleKey: "POLLS" },
    },
  });

  if (mod && !mod.enabled) {
    return (
      <ModuleDisabledCard
        moduleName="Polls & Voting"
        eventId={eventId}
        canManageModules={hasEventPermission(member, "modules.manage")}
      />
    );
  }

  const polls = await prisma.poll.findMany({
    where: { eventId },
    include: {
      createdBy: { select: { name: true } },
      options: {
        orderBy: { order: "asc" },
        include: {
          _count: { select: { votes: true } },
        },
      },
      votes: {
        select: { userId: true, optionId: true },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  const records: PollRecord[] = polls.map((p) => {
    const uniqueVoters = new Set(p.votes.map((v) => v.userId)).size;
    const myOptionIds = p.votes
      .filter((v) => v.userId === session.user.id)
      .map((v) => v.optionId);

    return {
      id: p.id,
      question: p.question,
      description: p.description,
      allowMultiple: p.allowMultiple,
      isClosed: p.isClosed,
      closesAt: p.closesAt ? p.closesAt.toISOString() : null,
      createdByName: p.createdBy.name,
      totalVoters: uniqueVoters,
      myOptionIds,
      options: p.options.map((o) => ({
        id: o.id,
        label: o.label,
        voteCount: o._count.votes,
      })),
    };
  });

  return (
    <PollsClient
      eventId={eventId}
      canManagePolls={hasEventPermission(member, "polls.manage")}
      polls={records}
    />
  );
}
