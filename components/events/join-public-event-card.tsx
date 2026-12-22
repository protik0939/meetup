"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import {
  ArrowLeft,
  Calendar,
  Clock,
  Globe,
  Loader2,
  MapPin,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { joinPublicEventAction } from "@/lib/actions/members";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BrandLogo } from "@/components/shared/brand-logo";
import type { JoinRequestStatus } from "@/generated/prisma/client";

export function JoinPublicEventCard({
  eventId,
  title,
  description,
  coverImage,
  categoryName,
  startDate,
  location,
  ownerName,
  memberCount,
  initialRequestStatus = null,
}: {
  eventId: string;
  title: string;
  description: string | null;
  coverImage: string | null;
  categoryName: string;
  startDate: string;
  location: string | null;
  ownerName: string;
  memberCount: number;
  initialRequestStatus?: JoinRequestStatus | null;
}) {
  const router = useRouter();
  const [requestStatus, setRequestStatus] =
    React.useState<JoinRequestStatus | null>(initialRequestStatus);
  const [message, setMessage] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  async function handleRequestJoin(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await joinPublicEventAction(eventId, message);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      if (res.data?.status === "MEMBER") {
        router.refresh();
        return;
      }
      setRequestStatus("PENDING");
      toast.success(
        "Join request sent! You'll get a push notification once the event creator approves.",
      );
      router.refresh();
    } catch {
      toast.error("Could not send join request.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#0b0c0f] px-4 py-12">
      <BrandLogo href="/dashboard" size="lg" className="mb-8" />

      <Card className="w-full max-w-lg overflow-hidden bg-[#13151b]">
        {coverImage && (
          <div className="h-44 w-full overflow-hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={coverImage}
              alt={title}
              className="h-full w-full object-cover"
            />
          </div>
        )}

        <CardContent className="space-y-5 p-6 sm:p-8">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="success">
                <Globe className="h-3 w-3" />
                Public Event
              </Badge>
              <Badge variant="secondary">{categoryName}</Badge>
            </div>
            <h1 className="text-2xl font-bold text-white">{title}</h1>
            <p className="text-xs text-zinc-400">
              Hosted by{" "}
              <span className="font-medium text-zinc-200">{ownerName}</span> •
              Creator approval required to join
            </p>
          </div>

          {description && (
            <p className="rounded-xl border border-border bg-[#0f1116] p-3.5 text-xs leading-relaxed text-zinc-300">
              {description}
            </p>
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
                {memberCount} {memberCount === 1 ? "member" : "members"} joined
              </span>
            </div>
          </div>

          {requestStatus === "PENDING" ? (
            <div className="space-y-4">
              <div className="flex items-start gap-3 rounded-xl border border-amber-500/35 bg-amber-500/10 p-4 text-xs text-amber-200">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <div>
                  <p className="font-semibold text-amber-300">
                    Join Request Pending Approval
                  </p>
                  <p className="mt-0.5 text-zinc-300">
                    Waiting for {ownerName} to approve your request. You&apos;ll
                    receive a push notification as soon as you&apos;re approved.
                  </p>
                </div>
              </div>
              <Button variant="outline" className="w-full" asChild>
                <Link href="/dashboard">
                  <ArrowLeft className="h-4 w-4" />
                  Back to Dashboard
                </Link>
              </Button>
            </div>
          ) : (
            <form onSubmit={handleRequestJoin} className="space-y-3.5">
              {requestStatus === "REJECTED" && (
                <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
                  Your previous join request was declined. You can send a new
                  request with a note below.
                </p>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="join-note">Note for Event Creator (Optional)</Label>
                <Input
                  id="join-note"
                  maxLength={300}
                  placeholder="Hi! I'd love to join this event."
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                />
              </div>

              <div className="flex flex-col gap-2.5 sm:flex-row">
                <Button
                  type="submit"
                  size="lg"
                  className="flex-1"
                  disabled={submitting}
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  Request to Join Event
                </Button>
                <Button variant="outline" size="lg" asChild>
                  <Link href="/dashboard">
                    <ArrowLeft className="h-4 w-4" />
                    Dashboard
                  </Link>
                </Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
