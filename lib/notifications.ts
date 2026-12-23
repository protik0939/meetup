import { prisma } from "@/lib/prisma";
import { getVapidConfig, sendWebPush } from "@/lib/web-push";
import type { NotificationType } from "@/generated/prisma/enums";

const WELCOME_TEMPLATES: ReadonlyArray<(name: string, event: string) => string> = [
  (n, e) => `${n} just landed in "${e}"! 🚀`,
  (n, e) => `${n} jumped into "${e}" — say hi! 👋`,
  (n, e) => `A wild ${n} appeared in "${e}"! ✨`,
  (n, e) => `${n} just slid into "${e}"! 🎉`,
  (n, e) => `Welcome ${n} to "${e}" — the crew just got bigger! 🔥`,
  (n, e) => `${n} has joined the party in "${e}"! 🎊`,
  (n, e) => `Everyone look busy — ${n} just arrived in "${e}"! 😄`,
  (n, e) => `${n} just hopped on board for "${e}"! 🧭`,
  (n, e) => `Good news! ${n} just joined "${e}"! 🙌`,
  (n, e) => `${n} brought the vibes to "${e}"! ⚡`,
  (n, e) => `Make some room — ${n} just checked into "${e}"! 🎟️`,
  (n, e) => `${n} just teleported into "${e}"! 🛸`,
  (n, e) => `Glad you're here, ${n} — welcome to "${e}"! 🌟`,
  (n, e) => `${n} just dropped in for "${e}"! 🎯`,
];

export function getRandomWelcomeMessage(
  userName: string,
  eventTitle: string,
): { title: string; body: string } {
  const idx = Math.floor(Math.random() * WELCOME_TEMPLATES.length);
  const template = WELCOME_TEMPLATES[idx] ?? WELCOME_TEMPLATES[0];
  return {
    title: `New Member in ${eventTitle}`,
    body: template(userName, eventTitle),
  };
}

export interface QueueNotificationInput {
  userId: string;
  eventId?: string | null;
  type: NotificationType;
  title: string;
  body: string;
  imageUrl?: string | null;
  url: string;
  dedupeKey?: string;
}

export async function queueNotifications(items: QueueNotificationInput[]) {
  if (items.length === 0) return 0;

  const result = await prisma.notification.createMany({
    data: items.map((item) => ({
      userId: item.userId,
      eventId: item.eventId ?? null,
      type: item.type,
      title: item.title,
      body: item.body,
      imageUrl: item.imageUrl ?? null,
      url: item.url,
      dedupeKey: item.dedupeKey ?? null,
    })),
    skipDuplicates: true,
  });

  return result.count;
}

export async function dispatchPendingPushNotifications(limit = 100) {
  const { configured } = getVapidConfig();

  const pending = await prisma.notification.findMany({
    where: {
      pushSentAt: null,
    },
    orderBy: { createdAt: "asc" },
    take: limit,
  });

  if (pending.length === 0) {
    return {
      vapidConfigured: configured,
      processed: 0,
      pushed: 0,
      failed: 0,
      removedExpired: 0,
    };
  }

  if (!configured) {
    return {
      vapidConfigured: false,
      processed: pending.length,
      pushed: 0,
      failed: 0,
      removedExpired: 0,
    };
  }

  const userIds = Array.from(new Set(pending.map((n) => n.userId)));
  const subscriptions = await prisma.pushSubscription.findMany({
    where: { userId: { in: userIds } },
  });

  const subsByUser = new Map<string, typeof subscriptions>();
  for (const sub of subscriptions) {
    const list = subsByUser.get(sub.userId) ?? [];
    list.push(sub);
    subsByUser.set(sub.userId, list);
  }

  let pushed = 0;
  let failed = 0;
  const expiredSubIds = new Set<string>();
  const sentNotificationIds: string[] = [];

  for (const notif of pending) {
    const userSubs = subsByUser.get(notif.userId) ?? [];

    if (userSubs.length === 0) {
      // No active browser push subscription for this user; mark as handled so it doesn't stall queue
      sentNotificationIds.push(notif.id);
      continue;
    }

    let anyAttempted = false;
    for (const sub of userSubs) {
      anyAttempted = true;
      const res = await sendWebPush(
        {
          endpoint: sub.endpoint,
          p256dh: sub.p256dh,
          auth: sub.auth,
        },
        {
          title: notif.title,
          body: notif.body,
          url: notif.url,
          icon: "/Logo.png",
          badge: "/Logo.png",
          image: notif.imageUrl ?? undefined,
          tag:
            notif.type === "CHAT_MESSAGE" && notif.eventId
              ? `chat:${notif.eventId}`
              : (notif.dedupeKey ?? notif.id),
        },
      );

      if (res.ok) {
        pushed += 1;
      } else {
        failed += 1;
        if (res.gone) {
          expiredSubIds.add(sub.id);
        }
      }
    }

    if (anyAttempted) {
      sentNotificationIds.push(notif.id);
    }
  }

  const now = new Date();
  if (sentNotificationIds.length > 0) {
    await prisma.notification.updateMany({
      where: { id: { in: sentNotificationIds } },
      data: { pushSentAt: now },
    });
  }

  if (expiredSubIds.size > 0) {
    await prisma.pushSubscription.deleteMany({
      where: { id: { in: Array.from(expiredSubIds) } },
    });
  }

  return {
    vapidConfigured: true,
    processed: pending.length,
    pushed,
    failed,
    removedExpired: expiredSubIds.size,
  };
}

/**
 * Processes custom event reminders scheduled by event creators.
 * Sends to all members with RSVP status "GOING" when scheduledAt <= now.
 */
export async function processScheduledEventReminders() {
  const now = new Date();

  const dueReminders = await prisma.eventReminder.findMany({
    where: {
      sentAt: null,
      scheduledAt: { lte: now },
      event: {
        status: { not: "CANCELLED" },
      },
    },
    include: {
      event: {
        select: {
          id: true,
          title: true,
          members: {
            where: { rsvpStatus: "GOING" },
            select: { userId: true },
          },
        },
      },
    },
    orderBy: { scheduledAt: "asc" },
    take: 50,
  });

  if (dueReminders.length === 0) {
    const dispatchResult = await dispatchPendingPushNotifications(150);
    return {
      ok: true,
      remindersTriggered: 0,
      notificationsQueued: 0,
      ...dispatchResult,
      timestamp: now.toISOString(),
    };
  }

  const toQueue: QueueNotificationInput[] = [];
  const processedReminderIds: string[] = [];

  for (const reminder of dueReminders) {
    processedReminderIds.push(reminder.id);
    for (const member of reminder.event.members) {
      toQueue.push({
        userId: member.userId,
        eventId: reminder.eventId,
        type: "EVENT_REMINDER",
        title: reminder.title,
        body: reminder.description,
        imageUrl: reminder.imageUrl,
        url: `/events/${reminder.eventId}`,
        dedupeKey: `custom-reminder:${reminder.id}:${member.userId}`,
      });
    }
  }

  const notificationsQueued = await queueNotifications(toQueue);

  await prisma.eventReminder.updateMany({
    where: { id: { in: processedReminderIds } },
    data: { sentAt: now },
  });

  const dispatchResult = await dispatchPendingPushNotifications(200);

  return {
    ok: true,
    remindersTriggered: processedReminderIds.length,
    notificationsQueued,
    ...dispatchResult,
    timestamp: now.toISOString(),
  };
}

/**
 * Designed to run via cron-job.org.
 * Uses unique dedupeKey constraints so repeated runs never send duplicates.
 */
export async function runCronNotificationCheck() {
  const customReminderResult = await processScheduledEventReminders();
  const now = new Date();
  const in15m = new Date(now.getTime() + 15 * 60 * 1000);
  const in1h = new Date(now.getTime() + 60 * 60 * 1000);
  const in2h = new Date(now.getTime() + 2 * 60 * 60 * 1000);
  const in24h = new Date(now.getTime() + 24 * 60 * 60 * 1000);

  const toQueue: QueueNotificationInput[] = [];

  // 1. Upcoming Events (24h, 1h, and 15m reminders)
  const upcomingEvents = await prisma.event.findMany({
    where: {
      status: { in: ["PLANNING", "ACTIVE"] },
      startDate: {
        gt: now,
        lte: in24h,
      },
    },
    include: {
      members: {
        where: { rsvpStatus: { not: "NOT_GOING" } },
        select: { userId: true },
      },
    },
  });

  for (const ev of upcomingEvents) {
    const startMs = ev.startDate.getTime();
    let windowKey: "15m" | "1h" | "24h" = "24h";
    let label = "in less than 24 hours";

    if (startMs <= in15m.getTime()) {
      windowKey = "15m";
      label = "in 15 minutes";
    } else if (startMs <= in1h.getTime()) {
      windowKey = "1h";
      label = "in less than 1 hour";
    }

    for (const m of ev.members) {
      toQueue.push({
        userId: m.userId,
        eventId: ev.id,
        type: "EVENT_REMINDER",
        title: `Upcoming: ${ev.title}`,
        body: `"${ev.title}" starts ${label}${ev.location ? ` at ${ev.location}` : ""}.`,
        url: `/events/${ev.id}`,
        dedupeKey: `event-${windowKey}:${ev.id}:${m.userId}`,
      });
    }
  }

  // 2. Open Tasks Due Within 2 Hours
  const dueTasks = await prisma.task.findMany({
    where: {
      status: { not: "DONE" },
      assigneeId: { not: null },
      dueDate: {
        gt: now,
        lte: in2h,
      },
    },
    include: {
      event: { select: { title: true } },
    },
  });

  for (const task of dueTasks) {
    if (!task.assigneeId) continue;
    toQueue.push({
      userId: task.assigneeId,
      eventId: task.eventId,
      type: "TASK_DUE",
      title: `Task Due Soon: ${task.title}`,
      body: `Your task in "${task.event.title}" is due within 2 hours.`,
      url: `/events/${task.eventId}/tasks`,
      dedupeKey: `task-2h:${task.id}:${task.assigneeId}`,
    });
  }

  // 3. Polls Closing Within 1 Hour (only notify members who haven't voted)
  const closingPolls = await prisma.poll.findMany({
    where: {
      isClosed: false,
      closesAt: {
        gt: now,
        lte: in1h,
      },
    },
    include: {
      event: {
        select: {
          title: true,
          members: { select: { userId: true } },
        },
      },
      votes: { select: { userId: true } },
    },
  });

  for (const poll of closingPolls) {
    const votedUserIds = new Set(poll.votes.map((v) => v.userId));
    for (const m of poll.event.members) {
      if (votedUserIds.has(m.userId)) continue;
      toQueue.push({
        userId: m.userId,
        eventId: poll.eventId,
        type: "POLL_CLOSING",
        title: `Poll Closing Soon`,
        body: `Cast your vote on "${poll.question}" in ${poll.event.title} before it closes.`,
        url: `/events/${poll.eventId}/polls`,
        dedupeKey: `poll-1h:${poll.id}:${m.userId}`,
      });
    }
  }

  const queuedCount = await queueNotifications(toQueue);
  const dispatchResult = await dispatchPendingPushNotifications(150);

  return {
    ok: true,
    customRemindersTriggered: customReminderResult.remindersTriggered,
    queued: queuedCount + customReminderResult.notificationsQueued,
    ...dispatchResult,
    timestamp: now.toISOString(),
  };
}
