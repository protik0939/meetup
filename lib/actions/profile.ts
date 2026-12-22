"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { AuthorizationError, requireApiSession } from "@/lib/permissions";
import { updateProfileSchema } from "@/lib/validators";
import type { ActionResult } from "@/lib/actions/events";

export async function updateProfileAction(
  input: unknown,
): Promise<ActionResult> {
  try {
    const session = await requireApiSession();
    const parsed = updateProfileSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Invalid profile data",
      };
    }

    const data = parsed.data;
    let parsedDob: Date | null = null;
    if (data.dateOfBirth) {
      const d = new Date(data.dateOfBirth);
      if (Number.isNaN(d.getTime())) {
        return { ok: false, error: "Enter a valid date of birth." };
      }
      parsedDob = d;
    }

    // Email is intentionally omitted — it is auto-populated at signup and immutable.
    await prisma.user.update({
      where: { id: session.user.id },
      data: {
        name: data.name,
        phone: data.phone || null,
        dateOfBirth: parsedDob,
        bloodGroup: data.bloodGroup || null,
        presentAddress: data.presentAddress || null,
        permanentAddress: data.permanentAddress || null,
        emergencyContact: data.emergencyContact || null,
        bio: data.bio || null,
        image: data.image || null,
        imagePublicId: data.imagePublicId || null,
      },
    });

    revalidatePath("/profile");
    revalidatePath("/dashboard");
    revalidatePath("/events", "layout");
    return { ok: true };
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, error: err.message };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to update profile.",
    };
  }
}
