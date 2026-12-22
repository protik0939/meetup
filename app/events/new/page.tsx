import { Suspense } from "react";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/permissions";
import { ensureSystemCategories } from "@/lib/actions/events";
import { DEFAULT_CATEGORY_TEMPLATES } from "@/lib/constants";
import { getDefaultEventStartIso } from "@/lib/utils";
import { TopNavbar } from "@/components/shared/top-navbar";
import {
  CreateEventForm,
  type CategoryChoice,
} from "@/components/events/create-event-form";
import type { ModuleKey } from "@/generated/prisma/client";

async function NewEventContent() {
  const session = await requireSession("/login?next=/events/new");
  await ensureSystemCategories();

  const dbCategories = await prisma.eventCategory.findMany({
    where: {
      OR: [{ isSystem: true }, { createdById: session.user.id }],
    },
    orderBy: [{ isSystem: "desc" }, { name: "asc" }],
  });

  const categories: CategoryChoice[] =
    dbCategories.length > 0
      ? dbCategories.map((c) => ({
          slug: c.slug,
          name: c.name,
          icon: c.icon,
          description: c.description,
          defaultModules: Array.isArray(c.defaultModules)
            ? (c.defaultModules as ModuleKey[])
            : DEFAULT_CATEGORY_TEMPLATES[0].defaultModules,
          isSystem: c.isSystem,
        }))
      : DEFAULT_CATEGORY_TEMPLATES.map((t) => ({
          slug: t.slug,
          name: t.name,
          icon: t.icon,
          description: t.description,
          defaultModules: t.defaultModules,
          isSystem: true,
        }));

  const defaultStartDate = getDefaultEventStartIso();

  return (
    <div className="flex min-h-screen flex-col bg-[#0b0c0f]">
      <TopNavbar user={session.user} />
      <main className="flex-1">
        <CreateEventForm
          categories={categories}
          defaultStartDate={defaultStartDate}
        />
      </main>
    </div>
  );
}

export default function NewEventPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#0b0c0f] text-sm text-zinc-400">
          Loading event builder...
        </div>
      }
    >
      <NewEventContent />
    </Suspense>
  );
}
