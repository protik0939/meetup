import { Suspense } from "react";
import { prisma } from "@/lib/prisma";
import { hasEventPermission, requireEventMembership } from "@/lib/permissions";
import { isAblyConfigured } from "@/lib/ably";
import { ModuleDisabledCard } from "@/components/events/module-disabled-card";
import { ChatClient } from "@/components/events/chat-client";
import type { SerializedChatMessage } from "@/lib/actions/chat";
import type { EventRoleType } from "@/generated/prisma/enums";

async function EventChatContent({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  const { eventId } = await params;
  const { session, member } = await requireEventMembership(eventId);

  const [event, mod] = await Promise.all([
    prisma.event.findUnique({
      where: { id: eventId },
      select: { title: true },
    }),
    prisma.eventModule.findUnique({
      where: {
        eventId_moduleKey: { eventId, moduleKey: "CHAT" },
      },
    }),
  ]);

  if (!event) return null;
  if (mod && !mod.enabled) {
    return (
      <ModuleDisabledCard
        moduleName="Event Chat"
        eventId={eventId}
        canManageModules={hasEventPermission(member, "modules.manage")}
      />
    );
  }

  const [rawMessages, members, currentMembership] = await Promise.all([
    prisma.eventMessage.findMany({
      where: { eventId },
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
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    prisma.eventMember.findMany({
      where: { eventId },
      select: { userId: true, role: true },
    }),
    prisma.eventMember.findUnique({
      where: {
        eventId_userId: { eventId, userId: session.user.id },
      },
      select: { lastChatReadAt: true, joinedAt: true },
    }),
  ]);

  const roleByUser = new Map<string, EventRoleType>(
    members.map((m) => [m.userId, m.role]),
  );

  const since =
    currentMembership?.lastChatReadAt ?? currentMembership?.joinedAt ?? null;

  const initialUnreadCount = await prisma.eventMessage.count({
    where: {
      eventId,
      senderId: { not: session.user.id },
      deletedAt: null,
      ...(since ? { createdAt: { gt: since } } : {}),
    },
  });

  const initialMessages: SerializedChatMessage[] = rawMessages
    .reverse()
    .map((m) => {
      const imgs =
        m.imageUrls.length > 0 ? m.imageUrls : m.imageUrl ? [m.imageUrl] : [];
      return {
        id: m.id,
        eventId: m.eventId,
        senderId: m.senderId,
        senderName: m.sender.name,
        senderImage: m.sender.image,
        senderRole: roleByUser.get(m.senderId) ?? "MEMBER",
        content: m.content,
        imageUrl: imgs[0] ?? null,
        imageUrls: imgs,
        deletedAt: m.deletedAt ? m.deletedAt.toISOString() : null,
        deletedByName: m.deletedByName ?? null,
        replyTo: m.replyTo
          ? {
              id: m.replyTo.id,
              senderName: m.replyTo.sender.name,
              content: m.replyTo.content,
              imageUrl: m.replyTo.imageUrl,
              imageCount:
                m.replyTo.imageUrls.length > 0
                  ? m.replyTo.imageUrls.length
                  : m.replyTo.imageUrl
                    ? 1
                    : 0,
              deletedAt: m.replyTo.deletedAt
                ? m.replyTo.deletedAt.toISOString()
                : null,
            }
          : null,
        createdAt: m.createdAt.toISOString(),
      };
    });

  const firstUnreadMsg =
    initialUnreadCount > 0
      ? initialMessages.find(
          (m) =>
            m.senderId !== session.user.id &&
            !m.deletedAt &&
            (!since || new Date(m.createdAt) > since),
        )
      : undefined;

  return (
    <ChatClient
      eventId={eventId}
      eventTitle={event.title}
      currentUser={{
        id: session.user.id,
        name: session.user.name,
        image: session.user.image ?? null,
      }}
      currentRole={member.role}
      initialMessages={initialMessages}
      initialFirstUnreadId={firstUnreadMsg?.id ?? null}
      initialUnreadCount={initialUnreadCount}
      ablyEnabled={isAblyConfigured()}
    />
  );
}

export default function EventChatPage({
  params,
}: {
  params: Promise<{ eventId: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex h-[calc(100vh-8rem)] items-center justify-center rounded-3xl border border-border bg-[#13151b] text-sm text-zinc-400 lg:h-[calc(100vh-4.5rem)]">
          Loading event chat...
        </div>
      }
    >
      <EventChatContent params={params} />
    </Suspense>
  );
}
