"use server";

import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  AuthorizationError,
  requireApiSession,
  requireEventPermission,
} from "@/lib/permissions";
import {
  createCustomFieldSchema,
  createEventSchema,
  updateCustomFieldSchema,
  updateEventSchema,
} from "@/lib/validators";
import {
  DEFAULT_CATEGORY_TEMPLATES,
  MODULE_DEFINITIONS,
} from "@/lib/constants";
import { slugify } from "@/lib/utils";
import { logActivity } from "@/lib/activity";
import {
  dispatchPendingPushNotifications,
  queueNotifications,
} from "@/lib/notifications";
import { EventRoleType, ModuleKey } from "@/generated/prisma/client";

export type ActionResult<T = undefined> =
  | { ok: true; data?: T }
  | { ok: false; error: string };

function formatError(err: unknown): string {
  if (err instanceof AuthorizationError) return err.message;
  if (err instanceof Error) return err.message;
  return "An unexpected error occurred.";
}

export async function ensureSystemCategories() {
  const count = await prisma.eventCategory.count({
    where: { isSystem: true },
  });
  if (count > 0) return;

  for (const tpl of DEFAULT_CATEGORY_TEMPLATES) {
    await prisma.eventCategory.upsert({
      where: { slug: tpl.slug },
      update: {},
      create: {
        name: tpl.name,
        slug: tpl.slug,
        icon: tpl.icon,
        description: tpl.description,
        isSystem: true,
        defaultModules: tpl.defaultModules,
      },
    });
  }
}

export async function createEventAction(
  input: unknown,
): Promise<ActionResult<{ eventId: string; slug: string }>> {
  try {
    const session = await requireApiSession();
    const parsed = createEventSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Invalid event input",
      };
    }

    const data = parsed.data;
    await ensureSystemCategories();

    let categoryId: string | null = null;
    const customCategoryName: string | null =
      data.customCategoryName?.trim() || null;

    if (data.categorySlug && data.categorySlug !== "custom") {
      const cat = await prisma.eventCategory.findUnique({
        where: { slug: data.categorySlug },
      });
      if (cat) {
        categoryId = cat.id;
      }
    } else if (customCategoryName) {
      const customSlug = `${slugify(customCategoryName)}-${crypto.randomBytes(3).toString("hex")}`;
      const createdCat = await prisma.eventCategory.create({
        data: {
          name: customCategoryName,
          slug: customSlug,
          icon: "Sparkles",
          description: `Custom category created by ${session.user.name}`,
          isSystem: false,
          defaultModules: data.enabledModules,
          createdById: session.user.id,
        },
      });
      categoryId = createdCat.id;
    }

    const baseSlug = slugify(data.title) || "event";
    const uniqueSlug = `${baseSlug}-${crypto.randomBytes(3).toString("hex")}`;
    const enabledSet = new Set<ModuleKey>([
      ModuleKey.DASHBOARD,
      ModuleKey.MEMBERS,
      ...data.enabledModules,
    ]);

    const template = DEFAULT_CATEGORY_TEMPLATES.find(
      (t) => t.slug === data.categorySlug,
    );

    const created = await prisma.$transaction(async (tx) => {
      const event = await tx.event.create({
        data: {
          slug: uniqueSlug,
          title: data.title,
          description: data.description || null,
          categoryId,
          customCategoryName,
          coverImage: data.coverImage || null,
          coverImagePublicId: data.coverImagePublicId || null,
          startDate: new Date(data.startDate),
          endDate: data.endDate ? new Date(data.endDate) : null,
          location: data.location || null,
          locationUrl: data.locationUrl || null,
          budget: data.budget,
          currency: data.currency,
          status: data.status,
          visibility: data.visibility,
          ownerId: session.user.id,
        },
      });

      await tx.eventRole.createMany({
        data: [
          {
            eventId: event.id,
            name: "Owner",
            slug: "owner",
            baseRole: EventRoleType.OWNER,
            description: "Full ownership and control over the event",
            isSystem: true,
          },
          {
            eventId: event.id,
            name: "Admin",
            slug: "admin",
            baseRole: EventRoleType.ADMIN,
            description: "Manage event operations, members, and modules",
            isSystem: true,
          },
          {
            eventId: event.id,
            name: "Manager",
            slug: "manager",
            baseRole: EventRoleType.MANAGER,
            description: "Manage assigned event modules",
            isSystem: true,
          },
          {
            eventId: event.id,
            name: "Member",
            slug: "member",
            baseRole: EventRoleType.MEMBER,
            description: "Collaborate and participate in enabled modules",
            isSystem: true,
          },
        ],
      });

      await tx.eventMember.create({
        data: {
          eventId: event.id,
          userId: session.user.id,
          role: EventRoleType.OWNER,
          rsvpStatus: "GOING",
        },
      });

      await tx.eventModule.createMany({
        data: MODULE_DEFINITIONS.map((mod) => ({
          eventId: event.id,
          moduleKey: mod.key,
          enabled: mod.required ? true : enabledSet.has(mod.key),
          order: mod.defaultOrder,
        })),
      });

      if (template?.suggestedFields?.length) {
        await tx.eventCustomField.createMany({
          data: template.suggestedFields.map((field, idx) => ({
            eventId: event.id,
            label: field.label,
            fieldKey: `${slugify(field.label)}-${idx}`,
            fieldType: field.fieldType,
            section: field.section,
            value: "",
            order: idx,
          })),
        });
      }

      await tx.activityLog.create({
        data: {
          eventId: event.id,
          actorId: session.user.id,
          action: "event.created",
          entityType: "Event",
          entityId: event.id,
          summary: `${session.user.name} created event "${event.title}"`,
        },
      });

      return event;
    });

    if (created.visibility === "PUBLIC") {
      const allUsers = await prisma.user.findMany({
        where: {
          emailVerified: true,
          id: { not: session.user.id },
        },
        select: { id: true },
      });

      if (allUsers.length > 0) {
        await queueNotifications(
          allUsers.map((u) => ({
            userId: u.id,
            eventId: created.id,
            type: "NEW_EVENT",
            title: `New Public Event: ${created.title}`,
            body: `${session.user.name} created "${created.title}"${created.location ? ` at ${created.location}` : ""}. Tap to view & join!`,
            url: `/events/${created.id}`,
            dedupeKey: `new-public-event:${created.id}:${u.id}`,
          })),
        );
        after(async () => {
          await dispatchPendingPushNotifications(200).catch(() => undefined);
        });
      }
    }

    revalidatePath("/dashboard");
    return { ok: true, data: { eventId: created.id, slug: created.slug } };
  } catch (err) {
    return { ok: false, error: formatError(err) };
  }
}

export async function updateEventAction(
  eventId: string,
  input: unknown,
): Promise<ActionResult> {
  try {
    const { session } = await requireEventPermission(eventId, "event.update");
    const parsed = updateEventSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Invalid event update",
      };
    }
    const data = parsed.data;

    const updated = await prisma.event.update({
      where: { id: eventId },
      data: {
        title: data.title,
        description: data.description || null,
        customCategoryName: data.customCategoryName || null,
        coverImage: data.coverImage || null,
        coverImagePublicId: data.coverImagePublicId || null,
        startDate: new Date(data.startDate),
        endDate: data.endDate ? new Date(data.endDate) : null,
        location: data.location || null,
        locationUrl: data.locationUrl || null,
        budget: data.budget,
        currency: data.currency,
        status: data.status,
        visibility: data.visibility,
      },
    });

    await logActivity({
      eventId,
      actorId: session.user.id,
      action: "event.updated",
      entityType: "Event",
      entityId: eventId,
      summary: `${session.user.name} updated event details for "${updated.title}"`,
    });

    revalidatePath(`/events/${eventId}`);
    revalidatePath("/dashboard");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatError(err) };
  }
}

export async function deleteEventAction(
  eventId: string,
): Promise<ActionResult> {
  try {
    await requireEventPermission(eventId, "event.delete");
    await prisma.event.delete({
      where: { id: eventId },
    });
    revalidatePath("/dashboard");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatError(err) };
  }
}

export async function toggleEventModuleAction(
  eventId: string,
  moduleKey: ModuleKey,
  enabled: boolean,
): Promise<ActionResult> {
  try {
    const { session } = await requireEventPermission(eventId, "modules.manage");

    if (
      (moduleKey === ModuleKey.DASHBOARD || moduleKey === ModuleKey.MEMBERS) &&
      !enabled
    ) {
      return {
        ok: false,
        error: "Overview and Members modules cannot be disabled.",
      };
    }

    await prisma.eventModule.upsert({
      where: {
        eventId_moduleKey: { eventId, moduleKey },
      },
      update: { enabled },
      create: {
        eventId,
        moduleKey,
        enabled,
        order:
          MODULE_DEFINITIONS.find((m) => m.key === moduleKey)?.defaultOrder ?? 0,
      },
    });

    await logActivity({
      eventId,
      actorId: session.user.id,
      action: enabled ? "module.enabled" : "module.disabled",
      entityType: "EventModule",
      summary: `${session.user.name} ${enabled ? "enabled" : "disabled"} the ${moduleKey.toLowerCase()} module`,
    });

    revalidatePath(`/events/${eventId}`, "layout");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatError(err) };
  }
}

export async function createCustomFieldAction(
  eventId: string,
  input: unknown,
): Promise<ActionResult> {
  try {
    const { session } = await requireEventPermission(eventId, "event.update");
    const parsed = createCustomFieldSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Invalid field",
      };
    }

    const fieldKey = `${slugify(parsed.data.label)}-${crypto.randomBytes(2).toString("hex")}`;
    const count = await prisma.eventCustomField.count({ where: { eventId } });

    await prisma.eventCustomField.create({
      data: {
        eventId,
        label: parsed.data.label,
        fieldKey,
        fieldType: parsed.data.fieldType,
        value: parsed.data.value,
        section: parsed.data.section,
        order: count,
      },
    });

    await logActivity({
      eventId,
      actorId: session.user.id,
      action: "custom_field.created",
      entityType: "EventCustomField",
      summary: `${session.user.name} added custom field "${parsed.data.label}"`,
    });

    revalidatePath(`/events/${eventId}`);
    revalidatePath(`/events/${eventId}/settings`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatError(err) };
  }
}

export async function updateCustomFieldAction(
  eventId: string,
  input: unknown,
): Promise<ActionResult> {
  try {
    const { session } = await requireEventPermission(eventId, "event.update");
    const parsed = updateCustomFieldSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Invalid field",
      };
    }

    const existing = await prisma.eventCustomField.findFirst({
      where: { id: parsed.data.id, eventId },
    });
    if (!existing) {
      return { ok: false, error: "Custom field not found" };
    }

    await prisma.eventCustomField.update({
      where: { id: existing.id },
      data: {
        label: parsed.data.label,
        value: parsed.data.value,
        section: parsed.data.section,
      },
    });

    await logActivity({
      eventId,
      actorId: session.user.id,
      action: "custom_field.updated",
      entityType: "EventCustomField",
      entityId: existing.id,
      summary: `${session.user.name} updated "${parsed.data.label}"`,
    });

    revalidatePath(`/events/${eventId}`);
    revalidatePath(`/events/${eventId}/settings`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatError(err) };
  }
}

export async function deleteCustomFieldAction(
  eventId: string,
  fieldId: string,
): Promise<ActionResult> {
  try {
    const { session } = await requireEventPermission(eventId, "event.update");
    const existing = await prisma.eventCustomField.findFirst({
      where: { id: fieldId, eventId },
    });
    if (!existing) return { ok: false, error: "Custom field not found" };

    await prisma.eventCustomField.delete({ where: { id: existing.id } });

    await logActivity({
      eventId,
      actorId: session.user.id,
      action: "custom_field.deleted",
      entityType: "EventCustomField",
      summary: `${session.user.name} removed custom field "${existing.label}"`,
    });

    revalidatePath(`/events/${eventId}`);
    revalidatePath(`/events/${eventId}/settings`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: formatError(err) };
  }
}
