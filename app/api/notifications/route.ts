import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/permissions";
import { getVapidConfig } from "@/lib/web-push";

const markReadSchema = z.object({
  id: z.string().optional(),
  markAll: z.boolean().optional(),
});

export async function GET() {
  const session = await getSession();
  if (!session?.user || !session.user.emailVerified) {
    return NextResponse.json(
      { error: "Verified session required" },
      { status: 401 },
    );
  }

  const [notifications, unreadCount, subscriptionCount] = await Promise.all([
    prisma.notification.findMany({
      where: { userId: session.user.id },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
    prisma.notification.count({
      where: { userId: session.user.id, readAt: null },
    }),
    prisma.pushSubscription.count({
      where: { userId: session.user.id },
    }),
  ]);

  const vapid = getVapidConfig();

  return NextResponse.json({
    notifications: notifications.map((n) => ({
      id: n.id,
      type: n.type,
      title: n.title,
      body: n.body,
      imageUrl: n.imageUrl,
      url: n.url,
      readAt: n.readAt ? n.readAt.toISOString() : null,
      createdAt: n.createdAt.toISOString(),
    })),
    unreadCount,
    hasActiveSubscription: subscriptionCount > 0,
    vapidPublicKey: vapid.configured ? vapid.publicKey : null,
  });
}

export async function PATCH(request: Request) {
  const session = await getSession();
  if (!session?.user || !session.user.emailVerified) {
    return NextResponse.json(
      { error: "Verified session required" },
      { status: 401 },
    );
  }

  const body = await request.json().catch(() => ({}));
  const parsed = markReadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const now = new Date();
  if (parsed.data.markAll) {
    await prisma.notification.updateMany({
      where: { userId: session.user.id, readAt: null },
      data: { readAt: now },
    });
  } else if (parsed.data.id) {
    await prisma.notification.updateMany({
      where: { id: parsed.data.id, userId: session.user.id },
      data: { readAt: now },
    });
  }

  return NextResponse.json({ ok: true });
}
