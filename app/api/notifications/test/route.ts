import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/permissions";
import { dispatchPendingPushNotifications } from "@/lib/notifications";

export async function POST() {
  const session = await getSession();
  if (!session?.user || !session.user.emailVerified) {
    return NextResponse.json(
      { error: "Verified session required" },
      { status: 401 },
    );
  }

  await prisma.notification.create({
    data: {
      userId: session.user.id,
      type: "SYSTEM",
      title: "Meetuplex Push Notifications Active",
      body: "Push alerts and 1-minute cron reminders are working properly on this device.",
      url: "/dashboard",
    },
  });

  const dispatch = await dispatchPendingPushNotifications(25);
  return NextResponse.json({ ok: true, dispatch });
}
