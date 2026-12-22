import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { runCronNotificationCheck } from "@/lib/notifications";

function verifyCronSecret(request: Request): { ok: boolean; error?: string } {
  const configuredSecret = process.env.CRON_SECRET?.trim();
  if (!configuredSecret) {
    return {
      ok: false,
      error: "CRON_SECRET is not configured on the server.",
    };
  }

  const authHeader = request.headers.get("authorization");
  const bearerToken = authHeader?.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : null;
  const headerToken = request.headers.get("x-cron-secret")?.trim() ?? null;
  const url = new URL(request.url);
  const queryToken = url.searchParams.get("secret")?.trim() ?? null;

  const supplied = bearerToken || headerToken || queryToken;
  if (!supplied) {
    return { ok: false, error: "Missing cron authorization secret." };
  }

  const a = Buffer.from(supplied, "utf8");
  const b = Buffer.from(configuredSecret, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, error: "Invalid cron secret." };
  }

  return { ok: true };
}

async function handleCron(request: Request) {
  const authCheck = verifyCronSecret(request);
  if (!authCheck.ok) {
    return NextResponse.json(
      { ok: false, error: authCheck.error },
      { status: authCheck.error?.includes("configured") ? 503 : 401 },
    );
  }

  try {
    const summary = await runCronNotificationCheck();
    return NextResponse.json(summary);
  } catch (err) {
    console.error("[Cron Notifications]", err);
    return NextResponse.json(
      { ok: false, error: "Cron notification run failed." },
      { status: 500 },
    );
  }
}

export async function GET(request: Request) {
  return handleCron(request);
}

export async function POST(request: Request) {
  return handleCron(request);
}
