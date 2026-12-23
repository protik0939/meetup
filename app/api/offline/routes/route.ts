import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession, hasEventPermission } from "@/lib/permissions";
import { MODULE_DEFINITIONS } from "@/lib/constants";

/**
 * Returns all routes belonging to the authenticated user so the Service Worker
 * can proactively cache the entire webapp for offline usage while online.
 */
export async function GET() {
  const session = await getSession();
  if (!session?.user || !session.user.emailVerified) {
    return NextResponse.json({ urls: ["/", "/offline"] });
  }

  const memberships = await prisma.eventMember.findMany({
    where: { userId: session.user.id },
    include: {
      event: {
        select: {
          id: true,
          modules: {
            where: { enabled: true },
            select: { moduleKey: true },
          },
        },
      },
      customRole: {
        include: {
          permissions: { select: { key: true } },
        },
      },
    },
    take: 15,
    orderBy: { updatedAt: "desc" },
  });

  const urls = new Set<string>([
    "/",
    "/dashboard",
    "/profile",
    "/events/new",
    "/offline",
  ]);

  const slugByModule = new Map(
    MODULE_DEFINITIONS.map((m) => [m.key, m.slug]),
  );

  for (const m of memberships) {
    const base = `/events/${m.event.id}`;
    urls.add(base);
    urls.add(`${base}/members`);
    urls.add(`${base}/chat`);

    for (const mod of m.event.modules) {
      const slug = slugByModule.get(mod.moduleKey);
      if (slug) {
        urls.add(`${base}/${slug}`);
      }
    }

    if (
      hasEventPermission(m, "event.update") ||
      hasEventPermission(m, "modules.manage") ||
      hasEventPermission(m, "event.delete")
    ) {
      urls.add(`${base}/settings`);
    }
  }

  return NextResponse.json({
    urls: Array.from(urls),
  });
}
