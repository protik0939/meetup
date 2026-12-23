import { Suspense } from "react";
import Link from "next/link";
import { format, formatDistanceToNow } from "date-fns";
import {
  Activity,
  ArrowRight,
  Calendar,
  CheckSquare,
  ExternalLink,
  Globe,
  Lock,
  MapPin,
  Megaphone,
  Settings,
  Sparkles,
  Users,
  Wallet,
} from "lucide-react";
import { prisma } from "@/lib/prisma";
import { hasEventPermission, requireEventMembership } from "@/lib/permissions";
import { formatCurrency } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { UserAvatar } from "@/components/ui/avatar";
import { CountdownBanner } from "@/components/events/countdown-banner";
import { DynamicIcon } from "@/components/shared/category-icon";

async function EventOverviewContent({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  const { eventId } = await params;
  const { member } = await requireEventMembership(eventId);

  const event = await prisma.event.findUnique({
    where: { id: eventId },
    include: {
      category: true,
      modules: true,
      customFields: {
        orderBy: { order: "asc" },
      },
      members: {
        include: {
          user: { select: { name: true, email: true, image: true } },
        },
        orderBy: { joinedAt: "asc" },
        take: 10,
      },
      _count: {
        select: { members: true },
      },
    },
  });

  if (!event) return null;

  const enabledModules = new Set(
    event.modules.filter((m) => m.enabled).map((m) => m.moduleKey),
  );

  const [
    verifiedPaymentsAgg,
    expensesAgg,
    tasks,
    announcements,
    recentActivities,
  ] = await Promise.all([
    enabledModules.has("FINANCE")
      ? prisma.payment.aggregate({
          where: { eventId, status: "VERIFIED" },
          _sum: { amount: true },
        })
      : Promise.resolve({ _sum: { amount: 0 } }),
    enabledModules.has("FINANCE")
      ? prisma.expense.aggregate({
          where: { eventId },
          _sum: { amount: true },
        })
      : Promise.resolve({ _sum: { amount: 0 } }),
    enabledModules.has("TASKS")
      ? prisma.task.findMany({
          where: { eventId },
          include: { assignee: { select: { name: true } } },
          orderBy: [{ status: "asc" }, { dueDate: "asc" }],
          take: 6,
        })
      : Promise.resolve([]),
    enabledModules.has("ANNOUNCEMENTS")
      ? prisma.announcement.findMany({
          where: { eventId },
          include: { author: { select: { name: true } } },
          orderBy: [{ isPinned: "desc" }, { createdAt: "desc" }],
          take: 3,
        })
      : Promise.resolve([]),
    prisma.activityLog.findMany({
      where: { eventId },
      include: { actor: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: 8,
    }),
  ]);

  const totalCollected = verifiedPaymentsAgg._sum.amount ?? 0;
  const totalSpent = expensesAgg._sum.amount ?? 0;
  const budgetProgress =
    event.budget > 0 ? Math.min(100, (totalSpent / event.budget) * 100) : 0;

  const canEdit = hasEventPermission(member, "event.update");
  const canInvite = hasEventPermission(member, "members.invite");
  const categoryName =
    event.customCategoryName || event.category?.name || "Custom Event";

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <div className="relative overflow-hidden rounded-3xl border border-border bg-[#13151b]">
        {event.coverImage ? (
          <div className="relative h-56 w-full sm:h-64">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={event.coverImage}
              alt={event.title}
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#13151b] via-[#13151b]/65 to-transparent" />
          </div>
        ) : (
          <div className="h-24 w-full bg-gradient-to-r from-orange-500/20 via-amber-500/10 to-transparent" />
        )}

        <div className="relative px-6 pb-6 pt-2 sm:px-8">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge>
                  <DynamicIcon
                    name={event.category?.icon}
                    className="h-3.5 w-3.5 text-orange-400"
                  />
                  {categoryName}
                </Badge>
                <Badge variant="secondary">{event.status}</Badge>
                <Badge
                  variant={
                    event.visibility === "PUBLIC" ? "success" : "outline"
                  }
                >
                  {event.visibility === "PUBLIC" ? (
                    <Globe className="h-3 w-3" />
                  ) : (
                    <Lock className="h-3 w-3" />
                  )}
                  {event.visibility === "PUBLIC" ? "Public" : "Private"}
                </Badge>
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                {event.title}
              </h1>
              {event.description && (
                <p className="max-w-2xl text-sm leading-relaxed text-zinc-300">
                  {event.description}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-zinc-300">
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="h-4 w-4 text-orange-400" />
                  {format(
                    event.startDate,
                    "EEEE, MMM d, yyyy • h:mm a",
                  )}
                  {event.endDate &&
                    ` – ${format(event.endDate, "MMM d, h:mm a")}`}
                </span>

                {event.location && (
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="h-4 w-4 text-orange-400" />
                    {event.location}
                    {event.locationUrl && (
                      <a
                        href={event.locationUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-0.5 text-orange-400 hover:underline"
                      >
                        Map
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-col items-start gap-3 lg:items-end">
              <CountdownBanner startDate={event.startDate.toISOString()} />
              <div className="flex flex-wrap gap-2">
                {canInvite && (
                  <Button size="sm" asChild>
                    <Link href={`/events/${eventId}/members`}>
                      <Users className="h-3.5 w-3.5" />
                      Invite People
                    </Link>
                  </Button>
                )}
                {canEdit && (
                  <Button size="sm" variant="outline" asChild>
                    <Link href={`/events/${eventId}/settings`}>
                      <Settings className="h-3.5 w-3.5" />
                      Customize
                    </Link>
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="bg-[#13151b]">
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                Members
              </span>
              <Users className="h-4 w-4 text-orange-400" />
            </div>
            <p className="mt-2 text-2xl font-bold text-white">
              {event._count.members}
            </p>
            <Link
              href={`/events/${eventId}/members`}
              className="mt-2 inline-flex items-center gap-1 text-xs text-orange-400 hover:underline"
            >
              Manage roster <ArrowRight className="h-3 w-3" />
            </Link>
          </CardContent>
        </Card>

        {enabledModules.has("FINANCE") && (
          <>
            <Card className="bg-[#13151b]">
              <CardContent className="p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                    Collected Pool
                  </span>
                  <Wallet className="h-4 w-4 text-emerald-400" />
                </div>
                <p className="mt-2 text-2xl font-bold text-white">
                  {formatCurrency(totalCollected, event.currency)}
                </p>
                <p className="mt-1 text-xs text-zinc-400">
                  Target budget: {formatCurrency(event.budget, event.currency)}
                </p>
              </CardContent>
            </Card>

            <Card className="bg-[#13151b]">
              <CardContent className="p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                    Expenses Logged
                  </span>
                  <Wallet className="h-4 w-4 text-orange-400" />
                </div>
                <p className="mt-2 text-2xl font-bold text-white">
                  {formatCurrency(totalSpent, event.currency)}
                </p>
                <Progress value={budgetProgress} className="mt-2.5 h-1.5" />
              </CardContent>
            </Card>
          </>
        )}

        {enabledModules.has("TASKS") && (
          <Card className="bg-[#13151b]">
            <CardContent className="p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                  Open Tasks
                </span>
                <CheckSquare className="h-4 w-4 text-amber-400" />
              </div>
              <p className="mt-2 text-2xl font-bold text-white">
                {tasks.filter((t) => t.status !== "DONE").length}
              </p>
              <Link
                href={`/events/${eventId}/tasks`}
                className="mt-2 inline-flex items-center gap-1 text-xs text-orange-400 hover:underline"
              >
                Open task board <ArrowRight className="h-3 w-3" />
              </Link>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Custom Event Fields Section */}
      {(event.customFields.length > 0 || canEdit) && (
        <Card className="bg-[#13151b]">
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Sparkles className="h-4 w-4 text-orange-400" />
                Event Details & Custom Specifications
              </CardTitle>
              <CardDescription>
                Category-specific information tailored to {categoryName}
              </CardDescription>
            </div>
            {canEdit && (
              <Button size="sm" variant="outline" asChild>
                <Link href={`/events/${eventId}/settings`}>Edit Fields</Link>
              </Button>
            )}
          </CardHeader>
          <CardContent>
            {event.customFields.length === 0 ? (
              <p className="text-xs text-zinc-400">
                Add custom fields like Dress Code, Menu Notes, Accommodation, or
                Itinerary links in Event Settings.
              </p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {event.customFields.map((field) => (
                  <div
                    key={field.id}
                    className="rounded-xl border border-border bg-[#0f1116] p-3.5"
                  >
                    <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                      {field.section} • {field.label}
                    </p>
                    {field.value ? (
                      field.fieldType === "URL" ? (
                        <a
                          href={field.value}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-1 inline-flex items-center gap-1 text-sm text-orange-400 hover:underline"
                        >
                          {field.value}
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : (
                        <p className="mt-1 whitespace-pre-wrap text-sm text-zinc-200">
                          {field.value}
                        </p>
                      )
                    ) : (
                      <p className="mt-1 text-xs italic text-zinc-500">
                        Not filled in yet
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Main Content Columns */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {/* Announcements Preview */}
          {enabledModules.has("ANNOUNCEMENTS") && (
            <Card className="bg-[#13151b]">
              <CardHeader className="flex flex-row items-center justify-between pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Megaphone className="h-4 w-4 text-orange-400" />
                  Latest Announcements
                </CardTitle>
                <Link
                  href={`/events/${eventId}/announcements`}
                  className="text-xs font-medium text-orange-400 hover:underline"
                >
                  View all
                </Link>
              </CardHeader>
              <CardContent className="space-y-3">
                {announcements.length === 0 ? (
                  <p className="py-4 text-center text-xs text-zinc-500">
                    No announcements published yet.
                  </p>
                ) : (
                  announcements.map((ann) => (
                    <div
                      key={ann.id}
                      className="rounded-xl border border-border bg-[#0f1116] p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-white">
                          {ann.title}
                        </span>
                        {ann.isPinned && <Badge>Pinned</Badge>}
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs text-zinc-300">
                        {ann.content}
                      </p>
                      <p className="mt-2 text-[11px] text-zinc-500">
                        Posted by {ann.author.name} •{" "}
                        {formatDistanceToNow(ann.createdAt, {
                          addSuffix: true,
                        })}
                      </p>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          )}

          {/* Upcoming Tasks Preview */}
          {enabledModules.has("TASKS") && (
            <Card className="bg-[#13151b]">
              <CardHeader className="flex flex-row items-center justify-between pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <CheckSquare className="h-4 w-4 text-orange-400" />
                  Upcoming Tasks
                </CardTitle>
                <Link
                  href={`/events/${eventId}/tasks`}
                  className="text-xs font-medium text-orange-400 hover:underline"
                >
                  Open board
                </Link>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {tasks.length === 0 ? (
                  <p className="py-4 text-center text-xs text-zinc-500">
                    No tasks scheduled yet.
                  </p>
                ) : (
                  tasks.map((task) => (
                    <div
                      key={task.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-border bg-[#0f1116] p-3"
                    >
                      <div className="min-w-0">
                        <p
                          className={`truncate text-sm font-medium ${
                            task.status === "DONE"
                              ? "text-zinc-500 line-through"
                              : "text-white"
                          }`}
                        >
                          {task.title}
                        </p>
                        <p className="text-xs text-zinc-500">
                          {task.assignee
                            ? `Assigned to ${task.assignee.name}`
                            : "Unassigned"}
                          {task.dueDate &&
                            ` • Due ${format(task.dueDate, "MMM d")}`}
                        </p>
                      </div>
                      <Badge
                        variant={
                          task.status === "DONE"
                            ? "success"
                            : task.priority === "URGENT" ||
                                task.priority === "HIGH"
                              ? "warning"
                              : "secondary"
                        }
                      >
                        {task.status.replace("_", " ")}
                      </Badge>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          )}
        </div>

        {/* Right Column: Team + Recent Updates */}
        <div className="space-y-6">
          <Card className="bg-[#13151b]">
            <CardHeader className="flex flex-row items-center justify-between pb-3">
              <CardTitle className="text-base">Collaborators</CardTitle>
              <Link
                href={`/events/${eventId}/members`}
                className="text-xs font-medium text-orange-400 hover:underline"
              >
                All ({event._count.members})
              </Link>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {event.members.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-2"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <UserAvatar
                      name={m.user.name}
                      email={m.user.email}
                      image={m.user.image}
                      size="sm"
                    />
                    <span className="truncate text-xs font-medium text-zinc-200">
                      {m.user.name}
                    </span>
                  </div>
                  <Badge variant="secondary" className="text-[10px]">
                    {m.role}
                  </Badge>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card className="bg-[#13151b]">
            <CardHeader className="flex flex-row items-center justify-between pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Activity className="h-4 w-4 text-orange-400" />
                Recent Updates
              </CardTitle>
              {enabledModules.has("ACTIVITY") && (
                <Link
                  href={`/events/${eventId}/activity`}
                  className="text-xs font-medium text-orange-400 hover:underline"
                >
                  Full log
                </Link>
              )}
            </CardHeader>
            <CardContent className="space-y-3">
              {recentActivities.map((act) => (
                <div
                  key={act.id}
                  className="border-l-2 border-orange-500/40 pl-3 text-xs"
                >
                  <p className="text-zinc-200">{act.summary}</p>
                  <p className="mt-0.5 text-[11px] text-zinc-500">
                    {formatDistanceToNow(act.createdAt, { addSuffix: true })}
                  </p>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

export default function EventOverviewPage({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[50vh] items-center justify-center rounded-3xl border border-border bg-[#13151b] text-sm text-zinc-400">
          Loading event overview...
        </div>
      }
    >
      <EventOverviewContent params={params} />
    </Suspense>
  );
}
