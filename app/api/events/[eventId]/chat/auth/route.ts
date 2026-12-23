import { NextResponse } from "next/server";
import {
  AuthorizationError,
  assertModuleEnabled,
  requireEventMembership,
} from "@/lib/permissions";
import { createScopedChatTokenRequest, isAblyConfigured } from "@/lib/ably";
import { ModuleKey } from "@/generated/prisma/enums";

export async function GET(
  _request: Request,
  context: { params: Promise<{ eventId: string }> },
) {
  try {
    const { eventId } = await context.params;
    const { session } = await requireEventMembership(eventId);
    await assertModuleEnabled(eventId, ModuleKey.CHAT);

    if (!isAblyConfigured()) {
      return NextResponse.json(
        { error: "Realtime chat is not configured (missing ABLY_API_KEY)." },
        { status: 503 },
      );
    }

    const tokenRequest = await createScopedChatTokenRequest(
      eventId,
      session.user.id,
    );

    return NextResponse.json(tokenRequest, {
      headers: {
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("[Ably Chat Auth]", err);
    return NextResponse.json(
      { error: "Failed to authorize chat connection." },
      { status: 500 },
    );
  }
}
