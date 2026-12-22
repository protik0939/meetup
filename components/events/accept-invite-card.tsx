"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Loader2,
  MapPin,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { acceptInvitationAction } from "@/lib/actions/members";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { BrandLogo } from "@/components/shared/brand-logo";
import type { EventRoleType } from "@/generated/prisma/client";

export function AcceptInviteCard({
  token,
  eventTitle,
  eventDescription,
  coverImage,
  startDate,
  location,
  inviterName,
  role,
  note,
  targetEmail,
  memberCount,
  isAuthenticated,
  alreadyMember,
  eventId,
}: {
  token: string;
  eventTitle: string;
  eventDescription: string | null;
  coverImage: string | null;
  startDate: string;
  location: string | null;
  inviterName: string;
  role: EventRoleType;
  note: string | null;
  targetEmail: string | null;
  memberCount: number;
  isAuthenticated: boolean;
  alreadyMember: boolean;
  eventId: string;
}) {
  const router = useRouter();
  const [joining, setJoining] = React.useState(false);

  async function handleJoin() {
    setJoining(true);
    try {
      const res = await acceptInvitationAction(token);
      if (!res.ok || !res.data) {
        toast.error(res.ok ? "Unable to join event" : res.error);
        return;
      }
      toast.success(`Joined "${eventTitle}"!`);
      router.push(`/events/${res.data.eventId}`);
      router.refresh();
    } catch {
      toast.error("Failed to accept invitation.");
    } finally {
      setJoining(false);
    }
  }

  const nextParam = encodeURIComponent(`/invite/${token}`);
  const emailParam = targetEmail
    ? `&email=${encodeURIComponent(targetEmail)}`
    : "";

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#0b0c0f] px-4 py-12">
      <BrandLogo href="/" size="lg" className="mb-8" />

      <Card className="w-full max-w-lg overflow-hidden bg-[#13151b]">
        {coverImage && (
          <div className="h-44 w-full overflow-hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={coverImage}
              alt={eventTitle}
              className="h-full w-full object-cover"
            />
          </div>
        )}

        <CardContent className="space-y-5 p-6 sm:p-8">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge>Event Invitation</Badge>
              <Badge variant="secondary">Role: {role}</Badge>
            </div>
            <h1 className="text-2xl font-bold text-white">{eventTitle}</h1>
            <p className="text-sm text-zinc-400">
              <span className="font-medium text-zinc-200">{inviterName}</span>{" "}
              invited you to collaborate on this event.
            </p>
          </div>

          {eventDescription && (
            <p className="rounded-xl border border-border bg-[#0f1116] p-3.5 text-xs leading-relaxed text-zinc-300">
              {eventDescription}
            </p>
          )}

          {note && (
            <div className="rounded-xl border border-orange-500/25 bg-orange-500/10 p-3.5 text-xs text-orange-200">
              <span className="font-semibold">Note from {inviterName}:</span>{" "}
              {note}
            </div>
          )}

          <div className="space-y-2 rounded-xl border border-border bg-[#0f1116] p-4 text-xs text-zinc-300">
            <div className="flex items-center gap-2.5">
              <Calendar className="h-4 w-4 text-orange-400" />
              <span>
                {format(new Date(startDate), "EEEE, MMMM d, yyyy • h:mm a")}
              </span>
            </div>
            {location && (
              <div className="flex items-center gap-2.5">
                <MapPin className="h-4 w-4 text-orange-400" />
                <span>{location}</span>
              </div>
            )}
            <div className="flex items-center gap-2.5">
              <Users className="h-4 w-4 text-orange-400" />
              <span>
                {memberCount} {memberCount === 1 ? "member" : "members"}{" "}
                currently collaborating
              </span>
            </div>
          </div>

          {alreadyMember ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs text-emerald-400">
                <CheckCircle2 className="h-4 w-4" />
                You are already a member of this event workspace.
              </div>
              <Button className="w-full" asChild>
                <Link href={`/events/${eventId}`}>
                  Open Event Workspace
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            </div>
          ) : isAuthenticated ? (
            <Button
              size="lg"
              className="w-full"
              disabled={joining}
              onClick={handleJoin}
            >
              {joining && <Loader2 className="h-4 w-4 animate-spin" />}
              Accept Invitation & Join Workspace
            </Button>
          ) : (
            <div className="space-y-3">
              <p className="text-center text-xs text-zinc-400">
                Sign in or create a quick account to join this event instantly.
              </p>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <Button asChild>
                  <Link href={`/register?next=${nextParam}${emailParam}`}>
                    Create Account & Join
                  </Link>
                </Button>
                <Button variant="outline" asChild>
                  <Link href={`/login?next=${nextParam}${emailParam}`}>
                    Sign In to Join
                  </Link>
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
