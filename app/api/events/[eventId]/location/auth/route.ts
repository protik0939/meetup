import { NextResponse } from "next/server";
import {
  AuthorizationError,
  assertModuleEnabled,
  requireEventMembership,
} from "@/lib/permissions";
import {
  createScopedLocationTokenRequest,
  isAblyConfigured,
} from "@/lib/ably";
import { ModuleKey } from "@/generated/prisma/enums";

export async function GET(
  _request: Request,
  context: { params: Promise<{ eventId: string }> },
) {
  try {
    const { eventId } = await context.params;
    const { session } = await requireEventMembership(eventId);
    await assertModuleEnabled(eventId, ModuleKey.LOCATION);

    if (!isAblyConfigured()) {
      return NextResponse.json(
        { error: "Live location is not configured (missing ABLY_API_KEY)." },
        { status: 503 },
      );
    }

    const tokenRequest = await createScopedLocationTokenRequest(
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
    console.error("[Ably Location Auth]", err);
    return NextResponse.json(
      { error: "Failed to authorize live location connection." },
      { status: 500 },
    );
  }
}
