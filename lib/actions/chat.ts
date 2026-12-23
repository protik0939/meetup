"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  AuthorizationError,
  assertModuleEnabled,
  requireEventMembership,
} from "@/lib/permissions";
import { getActiveChatUserIds, publishChatEvent } from "@/lib/ably";
import {
  dispatchPendingPushNotifications,
  queueNotifications,
} from "@/lib/notifications";
import { EventRoleType, ModuleKey } from "@/generated/prisma/client";
import type { ActionResult } from "@/lib/actions/events";

export interface SerializedChatMessage {
  id: string;
  eventId: string;
  senderId: string;
  senderName: string;
  senderImage: string | null;
  senderRole: EventRoleType;
  content: string;
  imageUrl: string | null;
  imageUrls: string[];
  deletedAt: string | null;
  deletedByName: string | null;
  replyTo: {
    id: string;
    senderName: string;
    content: string;
    imageUrl: string | null;
    imageCount: number;
    deletedAt: string | null;
  } | null;
  createdAt: string;
}

const sendChatMessageSchema = z
  .object({
    content: z.string().trim().max(2000).optional().default(""),
    imageUrl: z.string().trim().url().optional().or(z.literal("")),
    imagePublicId: z.string().trim().optional().or(z.literal("")),
    imageUrls: z
      .array(z.string().trim().url())
      .max(10, "You can attach up to 10 images per message.")
      .optional()
      .default([]),
    imagePublicIds: z
      .array(z.string().trim())
      .max(10)
      .optional()
      .default([]),
    replyToId: z.string().trim().optional().or(z.literal("")),
  })
  .refine(
    (val) => Boolean(val.content || val.imageUrl || val.imageUrls.length > 0),
    {
      message: "Enter a message or attach at least one image.",
    },
  );

const CHAT_PUSH_COOLDOWN_MS = 2 * 60 * 1000; // 2 minutes per user per event

function formatError(err: unknown): string {
  if (err instanceof AuthorizationError) return err.message;
  if (err instanceof Error) return err.message;
  return "An unexpected error occurred.";
}

export async function sendChatMessageAction(
  eventId: string,
  input: unknown,
): Promise<ActionResult<SerializedChatMessage>> {
  try {
    await assertModuleEnabled(eventId, ModuleKey.CHAT);
    const { session, member } = await requireEventMembership(eventId);
    const parsed = sendChatMessageSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Invalid chat message",
      };
    }

    const {
      content,
      imageUrl,
      imagePublicId,
      imageUrls: rawUrls,
      imagePublicIds: rawPublicIds,
      replyToId,
    } = parsed.data;

    const normalizedUrls =
      rawUrls.length > 0
        ? rawUrls.slice(0, 10)
        : imageUrl
          ? [imageUrl]
          : [];
    const normalizedPublicIds =
      rawPublicIds.length > 0
        ? rawPublicIds.slice(0, 10)
        : imagePublicId
          ? [imagePublicId]
          : [];

    let validReplyToId: string | null = null;
    if (replyToId) {
      const target = await prisma.eventMessage.findFirst({
        where: { id: replyToId, eventId },
        select: { id: true },
      });
      if (target) validReplyToId = target.id;
    }

    const [created, event] = await Promise.all([
      prisma.eventMessage.create({
        data: {
          eventId,
          senderId: session.user.id,
          content: content || "",
          imageUrl: normalizedUrls[0] ?? null,
          imagePublicId: normalizedPublicIds[0] ?? null,
          imageUrls: normalizedUrls,
          imagePublicIds: normalizedPublicIds,
          replyToId: validReplyToId,
        },
        include: {
          sender: { select: { name: true, image: true } },
          replyTo: {
            select: {
              id: true,
              content: true,
              imageUrl: true,
              imageUrls: true,
              deletedAt: true,
              sender: { select: { name: true } },
            },
          },
        },
      }),
      prisma.event.findUnique({
        where: { id: eventId },
        select: { title: true },
      }),
    ]);

    const finalImages =
      created.imageUrls.length > 0
        ? created.imageUrls
        : created.imageUrl
          ? [created.imageUrl]
          : [];

    const serialized: SerializedChatMessage = {
      id: created.id,
      eventId: created.eventId,
      senderId: created.senderId,
      senderName: created.sender.name,
      senderImage: created.sender.image,
      senderRole: member.role,
      content: created.content,
      imageUrl: finalImages[0] ?? null,
      imageUrls: finalImages,
      deletedAt: null,
      deletedByName: null,
      replyTo: created.replyTo
        ? {
            id: created.replyTo.id,
            senderName: created.replyTo.sender.name,
            content: created.replyTo.content,
            imageUrl: created.replyTo.imageUrl,
            imageCount:
              created.replyTo.imageUrls.length > 0
                ? created.replyTo.imageUrls.length
                : created.replyTo.imageUrl
                  ? 1
                  : 0,
            deletedAt: created.replyTo.deletedAt
              ? created.replyTo.deletedAt.toISOString()
              : null,
          }
        : null,
      createdAt: created.createdAt.toISOString(),
    };

    // Publish live via Ably REST (stateless, Vercel Hobby safe) & keep sender's read cursor current
    await Promise.all([
      publishChatEvent(eventId, "message.new", serialized),
      prisma.eventMember.updateMany({
        where: { eventId, userId: session.user.id },
        data: { lastChatReadAt: created.createdAt },
      }),
    ]);

    // Send presence-aware & cooldown-throttled push notifications to away members
    const eventTitle = event?.title ?? "Event Chat";
    after(async () => {
      try {
        const [allMembers, activeUserIds] = await Promise.all([
          prisma.eventMember.findMany({
            where: {
              eventId,
              userId: { not: session.user.id },
            },
            select: { userId: true },
          }),
          getActiveChatUserIds(eventId),
        ]);

        const awayUserIds = allMembers
          .map((m) => m.userId)
          .filter((uid) => !activeUserIds.has(uid));

        if (awayUserIds.length === 0) return;

        // Avoid spamming: skip users who already got a chat alert for this event in the last 2 mins
        const cooldownSince = new Date(Date.now() - CHAT_PUSH_COOLDOWN_MS);
        const recentNotifs = await prisma.notification.findMany({
          where: {
            eventId,
            type: "CHAT_MESSAGE",
            userId: { in: awayUserIds },
            createdAt: { gte: cooldownSince },
          },
          select: { userId: true },
        });
        const cooledDown = new Set(recentNotifs.map((n) => n.userId));

        const recipients = awayUserIds.filter((uid) => !cooledDown.has(uid));
        if (recipients.length === 0) return;

        const preview = serialized.content
          ? serialized.content.slice(0, 120)
          : serialized.imageUrls.length > 1
            ? `Sent ${serialized.imageUrls.length} images 📷`
            : "Sent an image 📷";

        await queueNotifications(
          recipients.map((uid) => ({
            userId: uid,
            eventId,
            type: "CHAT_MESSAGE",
            title: `${serialized.senderName} in ${eventTitle}`,
            body: preview,
            imageUrl: serialized.imageUrl,
            url: `/events/${eventId}/chat`,
          })),
        );

        await dispatchPendingPushNotifications(100);
      } catch (err) {
        console.error("[Chat Push]", err);
      }
    });

    revalidatePath(`/events/${eventId}/chat`);
    return { ok: true, data: serialized };
  } catch (err) {
    return { ok: false, error: formatError(err) };
  }
}

export async function deleteChatMessageAction(
  eventId: string,
  messageId: string,
): Promise<
  ActionResult<{ id: string; deletedAt: string; deletedByName: string }>
> {
  try {
    await assertModuleEnabled(eventId, ModuleKey.CHAT);
    const { session, member } = await requireEventMembership(eventId);

    const existing = await prisma.eventMessage.findFirst({
      where: { id: messageId, eventId },
    });
    if (!existing) {
      return { ok: false, error: "Message not found." };
    }

    const canDelete =
      existing.senderId === session.user.id ||
      member.role === EventRoleType.OWNER ||
      member.role === EventRoleType.ADMIN;

    if (!canDelete) {
      return {
        ok: false,
        error: "You can only delete your own messages.",
      };
    }

    if (existing.deletedAt) {
      return {
        ok: true,
        data: {
          id: existing.id,
          deletedAt: existing.deletedAt.toISOString(),
          deletedByName: existing.deletedByName ?? session.user.name,
        },
      };
    }

    const deletedAt = new Date();
    const deletedByName = session.user.name;

    await prisma.eventMessage.update({
      where: { id: existing.id },
      data: {
        deletedAt,
        deletedByName,
        content: "",
        imageUrl: null,
        imagePublicId: null,
        imageUrls: [],
        imagePublicIds: [],
      },
    });

    const payload = {
      id: existing.id,
      deletedAt: deletedAt.toISOString(),
      deletedByName,
    };

    await publishChatEvent(eventId, "message.delete", payload);
    revalidatePath(`/events/${eventId}/chat`);
    return { ok: true, data: payload };
  } catch (err) {
    return { ok: false, error: formatError(err) };
  }
}

export async function markChatReadAction(
  eventId: string,
): Promise<ActionResult> {
  try {
    await assertModuleEnabled(eventId, ModuleKey.CHAT);
    const { session } = await requireEventMembership(eventId);

    await prisma.eventMember.updateMany({
      where: { eventId, userId: session.user.id },
      data: { lastChatReadAt: new Date() },
    });

    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatError(err) };
  }
}
