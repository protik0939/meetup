"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import {
  ArrowLeft,
  Calendar,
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
import { BrandLogo } from "@/components/shared/brand-logo";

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
}) {
  const router = useRouter();
  const [joining, setJoining] = React.useState(false);

  async function handleJoin() {
    setJoining(true);
    try {
      const res = await joinPublicEventAction(eventId);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Joined "${title}"!`);
      router.refresh();
    } catch {
      toast.error("Could not join public event.");
    } finally {
      setJoining(false);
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
              Hosted by <span className="font-medium text-zinc-200">{ownerName}</span>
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

          <div className="flex flex-col gap-2.5 sm:flex-row">
            <Button
              size="lg"
              className="flex-1"
              disabled={joining}
              onClick={handleJoin}
            >
              {joining && <Loader2 className="h-4 w-4 animate-spin" />}
              Join Public Event
            </Button>
            <Button variant="outline" size="lg" asChild>
              <Link href="/dashboard">
                <ArrowLeft className="h-4 w-4" />
                Dashboard
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
