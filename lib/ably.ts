import { createHttpClient, type PubSubHttpClient } from "@ably/pubsub-server";

export function isAblyConfigured(): boolean {
  const key = process.env.ABLY_API_KEY?.trim();
  return Boolean(key && key.includes(":") && !key.includes("your-ably"));
}

export function getAblyRest(): PubSubHttpClient | null {
  const key = process.env.ABLY_API_KEY?.trim();
  if (!key || !key.includes(":")) return null;
  return createHttpClient({ key });
}

export function getEventChatChannelName(eventId: string): string {
  return `event:${eventId}`;
}

export function getEventLocationChannelName(eventId: string): string {
  return `event:${eventId}:location`;
}

export async function createScopedChatTokenRequest(
  eventId: string,
  userId: string,
) {
  const rest = getAblyRest();
  if (!rest) {
    throw new Error("ABLY_API_KEY is not configured on the server.");
  }

  const channelName = getEventChatChannelName(eventId);
  return rest.auth.createTokenRequest({
    clientId: userId,
    ttl: 60 * 60 * 1000, // 1 hour token TTL
    capability: {
      [channelName]: ["subscribe", "presence", "publish"],
    },
  });
}

export async function createScopedLocationTokenRequest(
  eventId: string,
  userId: string,
) {
  const rest = getAblyRest();
  if (!rest) {
    throw new Error("ABLY_API_KEY is not configured on the server.");
  }

  const channelName = getEventLocationChannelName(eventId);
  return rest.auth.createTokenRequest({
    clientId: userId,
    ttl: 60 * 60 * 1000, // 1 hour token TTL
    capability: {
      [channelName]: ["subscribe", "presence"],
    },
  });
}

export async function publishChatEvent(
  eventId: string,
  name: "message.new" | "message.delete",
  data: unknown,
): Promise<void> {
  const rest = getAblyRest();
  if (!rest) return;
  try {
    const channel = rest.channels.get(getEventChatChannelName(eventId));
    await channel.publish(name, data);
  } catch (err) {
    console.error("[Ably] Failed to publish chat event:", err);
  }
}

export async function getActiveChatUserIds(
  eventId: string,
): Promise<Set<string>> {
  const rest = getAblyRest();
  if (!rest) return new Set();
  try {
    const channel = rest.channels.get(getEventChatChannelName(eventId));
    const page = await channel.presence.get({ limit: 200 });
    const active = new Set<string>();
    for (const member of page.items) {
      if (member.clientId) active.add(member.clientId);
    }
    return active;
  } catch {
    return new Set();
  }
}
