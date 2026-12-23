"use server";

import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  AuthorizationError,
  assertModuleEnabled,
  requireEventMembership,
} from "@/lib/permissions";
import {
  dispatchPendingPushNotifications,
  queueNotifications,
} from "@/lib/notifications";
import { ModuleKey } from "@/generated/prisma/client";
import type { ActionResult } from "@/lib/actions/events";

const LIVE_LOCATION_COOLDOWN_MS = 2 * 60 * 1000; // 2 min cooldown per sharer per event

export async function notifyLiveLocationStartedAction(
  eventId: string,
  durationMinutes: number,
): Promise<ActionResult> {
  try {
    await assertModuleEnabled(eventId, ModuleKey.LOCATION);
    const { session } = await requireEventMembership(eventId);

    const [event, otherMembers] = await Promise.all([
      prisma.event.findUnique({
        where: { id: eventId },
        select: { title: true },
      }),
      prisma.eventMember.findMany({
        where: {
          eventId,
          userId: { not: session.user.id },
        },
        select: { userId: true },
      }),
    ]);

    if (!event || otherMembers.length === 0) {
      return { ok: true };
    }

    const durationText =
      durationMinutes > 0
        ? ` for ${durationMinutes >= 60 ? `${Math.round(durationMinutes / 60)} hour` : `${durationMinutes} min`}`
        : "";

    const bucket = Math.floor(Date.now() / LIVE_LOCATION_COOLDOWN_MS);
    const recipientIds = otherMembers.map((m) => m.userId);

    await queueNotifications(
      recipientIds.map((uid) => ({
        userId: uid,
        eventId,
        type: "LIVE_LOCATION",
        title: `📍 ${session.user.name} is sharing live location`,
        body: `${session.user.name} started sharing their live location in ${event.title}${durationText}. Tap to track on the Live Map.`,
        url: `/events/${eventId}/map`,
        dedupeKey: `live-loc:${eventId}:${session.user.id}:${uid}:${bucket}`,
      })),
    );

    after(async () => {
      try {
        await dispatchPendingPushNotifications(100);
      } catch (err) {
        console.error("[Live Location Push]", err);
      }
    });

    return { ok: true };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, error: err.message };
    }
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Failed to notify event members.",
    };
  }
}
