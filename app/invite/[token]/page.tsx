import { Suspense } from "react";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/permissions";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { AcceptInviteCard } from "@/components/events/accept-invite-card";

async function InviteDetails({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const [session, invitation] = await Promise.all([
    getSession(),
    prisma.invitation.findUnique({
      where: { token },
      include: {
        createdBy: { select: { name: true } },
        event: {
          include: {
            _count: { select: { members: true } },
          },
        },
      },
    }),
  ]);

  const invalidReason = !invitation
    ? "This invitation link does not exist."
    : invitation.revokedAt
      ? "This invitation link was revoked by an event organizer."
      : invitation.expiresAt && invitation.expiresAt < new Date()
        ? "This invitation link has expired."
        : invitation.maxUses !== null &&
            invitation.usesCount >= invitation.maxUses
          ? "This invitation link has reached its maximum usage limit."
          : null;

  if (!invitation || invalidReason) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0b0c0f] px-4">
        <Card className="w-full max-w-md bg-[#13151b]">
          <CardContent className="flex flex-col items-center p-8 text-center">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-red-500/15 text-red-400">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <h1 className="text-lg font-semibold text-white">
              Invitation Unavailable
            </h1>
            <p className="mt-2 text-sm text-zinc-400">{invalidReason}</p>
            <Button className="mt-6" asChild>
              <Link href="/dashboard">Go to Dashboard</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  let alreadyMember = false;
  if (session?.user) {
    const existing = await prisma.eventMember.findUnique({
      where: {
        eventId_userId: {
          eventId: invitation.eventId,
          userId: session.user.id,
        },
      },
    });
    alreadyMember = Boolean(existing);
  }

  return (
    <AcceptInviteCard
      token={token}
      eventId={invitation.eventId}
      eventTitle={invitation.event.title}
      eventDescription={invitation.event.description}
      coverImage={invitation.event.coverImage}
      startDate={invitation.event.startDate.toISOString()}
      location={invitation.event.location}
      inviterName={invitation.createdBy.name}
      role={invitation.role}
      note={invitation.note}
      targetEmail={invitation.email}
      memberCount={invitation.event._count.members}
      isAuthenticated={Boolean(session?.user)}
      alreadyMember={alreadyMember}
    />
  );
}

export default function InvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#0b0c0f] text-sm text-zinc-400">
          Verifying invitation link...
        </div>
      }
    >
      <InviteDetails params={params} />
    </Suspense>
  );
}
