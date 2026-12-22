"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { format, formatDistanceToNow } from "date-fns";
import {
  Activity,
  ArrowRight,
  Calendar,
  Crown,
  Globe,
  Link2,
  Lock,
  MapPin,
  Plus,
  Shield,
  Ticket,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { joinPublicEventAction } from "@/lib/actions/members";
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
import { DynamicIcon } from "@/components/shared/category-icon";
import { formatCurrency } from "@/lib/utils";
import type {
  EventRoleType,
  EventStatus,
  EventVisibility,
  JoinRequestStatus,
} from "@/generated/prisma/client";

export interface DashboardEventSummary {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  coverImage: string | null;
  startDate: string;
  location: string | null;
  budget: number;
  currency: string;
  status: EventStatus;
  visibility: EventVisibility;
  categoryName: string;
  categoryIcon: string;
  role: EventRoleType;
  canManage: boolean;
  memberCount: number;
  isUpcoming: boolean;
  joinRequestStatus?: JoinRequestStatus | null;
}

export interface PendingInviteItem {
  id: string;
  token: string;
  role: EventRoleType;
  eventTitle: string;
  inviterName: string;
  expiresAt: string | null;
}

export interface RecentActivityItem {
  id: string;
  eventId: string;
  eventTitle: string;
  summary: string;
  actorName: string;
  createdAt: string;
}

type FilterTab =
  | "all"
  | "discover"
  | "created"
  | "managed"
  | "joined"
  | "upcoming"
  | "platform";

export function PersonalDashboardClient({
  userName,
  isSuperAdmin = false,
  totalPlatformUsers = 0,
  platformEvents = [],
  publicEvents = [],
  events,
  pendingInvites,
  recentActivities,
}: {
  userName: string;
  isSuperAdmin?: boolean;
  totalPlatformUsers?: number;
  platformEvents?: DashboardEventSummary[];
  publicEvents?: DashboardEventSummary[];
  events: DashboardEventSummary[];
  pendingInvites: PendingInviteItem[];
  recentActivities: RecentActivityItem[];
}) {
  const router = useRouter();
  const [tab, setTab] = React.useState<FilterTab>("all");
  const [inviteInput, setInviteInput] = React.useState("");
  const [joiningId, setJoiningId] = React.useState<string | null>(null);
  const [requestedIds, setRequestedIds] = React.useState<Record<string, boolean>>(
    {},
  );

  const createdEvents = events.filter((e) => e.role === "OWNER");
  const managedEvents = events.filter((e) => e.canManage);
  const joinedEvents = events.filter((e) => e.role !== "OWNER");
  const upcomingEvents = events.filter((e) => e.isUpcoming);

  const visibleEvents = React.useMemo(() => {
    switch (tab) {
      case "discover":
        return publicEvents;
      case "platform":
        return platformEvents;
      case "created":
        return createdEvents;
      case "managed":
        return managedEvents;
      case "joined":
        return joinedEvents;
      case "upcoming":
        return upcomingEvents;
      default:
        return events;
    }
  }, [
    tab,
    publicEvents,
    platformEvents,
    events,
    createdEvents,
    managedEvents,
    joinedEvents,
    upcomingEvents,
  ]);

  async function handleJoinPublic(ev: DashboardEventSummary) {
    setJoiningId(ev.id);
    const res = await joinPublicEventAction(ev.id);
    setJoiningId(null);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    if (res.data?.status === "MEMBER") {
      router.push(`/events/${ev.id}`);
      router.refresh();
      return;
    }
    setRequestedIds((prev) => ({ ...prev, [ev.id]: true }));
    toast.success(
      `Join request sent for "${ev.title}"! You'll get a push notification once approved.`,
    );
    router.refresh();
  }

  function handleJoinByLink(e: React.FormEvent) {
    e.preventDefault();
    const raw = inviteInput.trim();
    if (!raw) return;

    let token = raw;
    const match = raw.match(/\/invite\/([A-Za-z0-9_-]+)/);
    if (match?.[1]) {
      token = match[1];
    }

    if (!/^[A-Za-z0-9_-]{8,}$/.test(token)) {
      toast.error("Paste a valid Meetuplex invitation link or token.");
      return;
    }

    router.push(`/invite/${token}`);
  }

  const tabs: Array<{ id: FilterTab; label: string; count: number }> = [
    { id: "all", label: "All My Events", count: events.length },
    { id: "discover", label: "Discover Public", count: publicEvents.length },
    { id: "upcoming", label: "Upcoming", count: upcomingEvents.length },
    { id: "created", label: "Created by Me", count: createdEvents.length },
    { id: "managed", label: "Events I Manage", count: managedEvents.length },
    { id: "joined", label: "Events I Joined", count: joinedEvents.length },
    ...(isSuperAdmin
      ? [
          {
            id: "platform" as const,
            label: "Platform All Events",
            count: platformEvents.length,
          },
        ]
      : []),
  ];

  return (
    <div className="mx-auto w-full max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      {/* Welcome Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Welcome back, {userName.split(" ")[0]}
            </h1>
            {isSuperAdmin && (
              <Badge>
                <Crown className="h-3.5 w-3.5 text-orange-400" />
                SUPER ADMIN ({totalPlatformUsers} platform users)
              </Badge>
            )}
          </div>
          <p className="mt-1 text-sm text-zinc-400">
            Manage your created workspaces, collaborations, invitations, and
            live updates.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <form onSubmit={handleJoinByLink} className="flex items-center gap-2">
            <Input
              placeholder="Paste invite link or token..."
              value={inviteInput}
              onChange={(e) => setInviteInput(e.target.value)}
              className="h-9 w-52 sm:w-64 text-xs"
            />
            <Button type="submit" size="sm" variant="secondary">
              <Link2 className="h-3.5 w-3.5" />
              Join
            </Button>
          </form>

          <Button asChild>
            <Link href="/events/new">
              <Plus className="h-4 w-4" />
              New Event
            </Link>
          </Button>
        </div>
      </div>

      {/* Summary Stat Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card className="bg-[#13151b]">
          <CardContent className="flex items-center justify-between p-5">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                Created
              </p>
              <p className="mt-1 text-2xl font-bold text-white">
                {createdEvents.length}
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-500/15 text-orange-400">
              <Crown className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-[#13151b]">
          <CardContent className="flex items-center justify-between p-5">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                Managing
              </p>
              <p className="mt-1 text-2xl font-bold text-white">
                {managedEvents.length}
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
              <Shield className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-[#13151b]">
          <CardContent className="flex items-center justify-between p-5">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                Joined
              </p>
              <p className="mt-1 text-2xl font-bold text-white">
                {joinedEvents.length}
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
              <Users className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="bg-[#13151b]">
          <CardContent className="flex items-center justify-between p-5">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                Upcoming
              </p>
              <p className="mt-1 text-2xl font-bold text-white">
                {upcomingEvents.length}
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
              <Calendar className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Pending Email Invitations Banner */}
      {pendingInvites.length > 0 && (
        <Card className="border-orange-500/35 bg-gradient-to-r from-orange-500/10 via-[#13151b] to-[#13151b]">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Ticket className="h-4 w-4 text-orange-400" />
              Invitations Waiting for You ({pendingInvites.length})
            </CardTitle>
            <CardDescription>
              Direct invitations addressed to your account email.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            {pendingInvites.map((inv) => (
              <div
                key={inv.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-border bg-[#0f1116] p-3.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-white">
                    {inv.eventTitle}
                  </p>
                  <p className="text-xs text-zinc-400">
                    Invited by {inv.inviterName} as{" "}
                    <span className="text-orange-300">{inv.role}</span>
                  </p>
                </div>
                <Button size="sm" asChild>
                  <Link href={`/invite/${inv.token}`}>Review & Join</Link>
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Main Two-Column Grid: Events + Cross-Event Activity */}
      <div className="grid gap-8 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          {/* Filter Tabs */}
          <div className="flex flex-wrap gap-1.5 rounded-xl border border-border bg-[#111319] p-1.5">
            {tabs.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium transition-all cursor-pointer ${
                  tab === item.id
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-zinc-400 hover:bg-secondary hover:text-white"
                }`}
              >
                {item.label}
                <span
                  className={`rounded-full px-1.5 py-0.2 text-[11px] ${
                    tab === item.id
                      ? "bg-black/20 text-zinc-950"
                      : "bg-zinc-800 text-zinc-300"
                  }`}
                >
                  {item.count}
                </span>
              </button>
            ))}
          </div>

          {visibleEvents.length === 0 ? (
            <Card className="border-dashed bg-[#111318]">
              <CardContent className="flex flex-col items-center justify-center py-14 text-center">
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-500/10 text-orange-400">
                  <Calendar className="h-6 w-6" />
                </div>
                <h3 className="text-base font-semibold text-white">
                  No events in this view yet
                </h3>
                <p className="mt-1 max-w-sm text-sm text-zinc-400">
                  Create your own event workspace in seconds or paste an
                  invitation link above to collaborate with others.
                </p>
                <Button className="mt-5" asChild>
                  <Link href="/events/new">
                    <Plus className="h-4 w-4" />
                    Create Event
                  </Link>
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {visibleEvents.map((ev) => (
                <Link
                  key={ev.id}
                  href={`/events/${ev.id}`}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-card transition-all hover:-translate-y-0.5 hover:border-orange-500/45"
                >
                  <div className="relative h-32 w-full overflow-hidden bg-gradient-to-br from-orange-500/20 via-zinc-900 to-zinc-950">
                    {ev.coverImage ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={ev.coverImage}
                        alt={ev.title}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center">
                        <DynamicIcon
                          name={ev.categoryIcon}
                          className="h-10 w-10 text-orange-400/50"
                        />
                      </div>
                    )}
                    <div className="absolute left-3 top-3 flex items-center gap-1.5">
                      <Badge className="bg-black/70 backdrop-blur-xs">
                        <DynamicIcon
                          name={ev.categoryIcon}
                          className="h-3 w-3 text-orange-400"
                        />
                        {ev.categoryName}
                      </Badge>
                    </div>
                    <div className="absolute right-3 top-3 flex items-center gap-1.5">
                      <Badge
                        variant={
                          ev.visibility === "PUBLIC" ? "success" : "secondary"
                        }
                        className="bg-black/75 backdrop-blur-xs"
                      >
                        {ev.visibility === "PUBLIC" ? (
                          <Globe className="h-3 w-3" />
                        ) : (
                          <Lock className="h-3 w-3" />
                        )}
                        {ev.visibility === "PUBLIC" ? "Public" : "Private"}
                      </Badge>
                      {tab !== "discover" && (
                        <Badge
                          variant={
                            ev.role === "OWNER"
                              ? "default"
                              : ev.role === "ADMIN" || ev.role === "MANAGER"
                                ? "warning"
                                : "secondary"
                          }
                          className="bg-black/75 backdrop-blur-xs"
                        >
                          {ev.role}
                        </Badge>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-1 flex-col justify-between p-5">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="truncate text-base font-semibold text-white group-hover:text-orange-400">
                          {ev.title}
                        </h3>
                        <span className="shrink-0 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                          {ev.status}
                        </span>
                      </div>

                      {ev.description && (
                        <p className="mt-1.5 line-clamp-2 text-xs text-zinc-400">
                          {ev.description}
                        </p>
                      )}
                    </div>

                    <div className="mt-4 space-y-1.5 border-t border-border/70 pt-3 text-xs text-zinc-400">
                      <div className="flex items-center gap-2">
                        <Calendar className="h-3.5 w-3.5 text-orange-400" />
                        <span>
                          {format(new Date(ev.startDate), "MMM d, yyyy • h:mm a")}
                        </span>
                      </div>

                      {ev.location && (
                        <div className="flex items-center gap-2">
                          <MapPin className="h-3.5 w-3.5 text-zinc-500" />
                          <span className="truncate">{ev.location}</span>
                        </div>
                      )}

                      <div className="flex items-center justify-between pt-1">
                        <span className="inline-flex items-center gap-1.5 text-zinc-300">
                          <Users className="h-3.5 w-3.5 text-zinc-500" />
                          {ev.memberCount}{" "}
                          {ev.memberCount === 1 ? "member" : "members"}
                        </span>
                        {tab === "discover" ? (
                          ev.joinRequestStatus === "PENDING" ||
                          requestedIds[ev.id] ? (
                            <Badge variant="warning">Pending Approval</Badge>
                          ) : (
                            <Button
                              type="button"
                              size="sm"
                              disabled={joiningId === ev.id}
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                void handleJoinPublic(ev);
                              }}
                            >
                              {joiningId === ev.id
                                ? "Sending..."
                                : "Request to Join"}
                            </Button>
                          )
                        ) : (
                          ev.budget > 0 && (
                            <span className="font-medium text-orange-300">
                              {formatCurrency(ev.budget, ev.currency)}
                            </span>
                          )
                        )}
                      </div>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Recent Cross-Event Activity Sidebar */}
        <div className="space-y-4">
          <Card className="bg-[#13151b]">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Activity className="h-4 w-4 text-orange-400" />
                Recent Activity
              </CardTitle>
              <CardDescription>
                Live updates across all your events
              </CardDescription>
            </CardHeader>
            <CardContent>
              {recentActivities.length === 0 ? (
                <p className="py-6 text-center text-xs text-zinc-500">
                  No recent updates yet. Activity will appear here as your team
                  collaborates.
                </p>
              ) : (
                <div className="space-y-3.5">
                  {recentActivities.map((act) => (
                    <Link
                      key={act.id}
                      href={`/events/${act.eventId}`}
                      className="block rounded-xl border border-border/60 bg-[#0f1116] p-3 transition-colors hover:border-orange-500/35"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold text-orange-300">
                          {act.eventTitle}
                        </span>
                        <span className="shrink-0 text-[11px] text-zinc-500">
                          {formatDistanceToNow(new Date(act.createdAt), {
                            addSuffix: true,
                          })}
                        </span>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-zinc-300">
                        {act.summary}
                      </p>
                    </Link>
                  ))}
                </div>
              )}

              {events.length > 0 && (
                <div className="mt-4 border-t border-border pt-3">
                  <Link
                    href={`/events/${events[0].id}/activity`}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-orange-400 hover:underline"
                  >
                    Open latest workspace
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
