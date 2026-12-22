import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { EventRoleType, ModuleKey } from "@/generated/prisma/enums";
import {
  ALL_PERMISSIONS,
  MANAGER_ASSIGNABLE_PERMISSIONS,
  type PermissionKey,
} from "@/lib/permission-constants";

export { ALL_PERMISSIONS, MANAGER_ASSIGNABLE_PERMISSIONS, type PermissionKey };

const ADMIN_PERMISSIONS = new Set<PermissionKey>(
  ALL_PERMISSIONS.filter((p) => p !== "event.delete"),
);

export class AuthorizationError extends Error {
  status: number;
  constructor(message: string, status = 403) {
    super(message);
    this.name = "AuthorizationError";
    this.status = status;
  }
}

export function isSuperAdmin(
  user?: { role?: string | null } | null,
): boolean {
  return user?.role === "SUPER_ADMIN";
}

export async function getSession() {
  const hdrs = await headers();
  return auth.api.getSession({
    headers: hdrs,
  });
}

export async function requireSession(redirectTo = "/login") {
  const session = await getSession();
  if (!session?.user) {
    redirect(redirectTo);
  }
  if (!session.user.emailVerified) {
    redirect(
      `/verify-email?email=${encodeURIComponent(session.user.email)}`,
    );
  }
  return session;
}

export async function requireApiSession() {
  const session = await getSession();
  if (!session?.user) {
    throw new AuthorizationError("Authentication required", 401);
  }
  if (!session.user.emailVerified) {
    throw new AuthorizationError(
      "Please verify your email address before accessing Meetuplex.",
      403,
    );
  }
  return session;
}

export function hasEventPermission(
  member: {
    role: EventRoleType;
    permissions: string[];
    customRole?: { permissions?: Array<{ key: string }> } | null;
  },
  permission: PermissionKey,
): boolean {
  if (member.role === EventRoleType.OWNER) return true;
  if (member.role === EventRoleType.ADMIN) {
    return ADMIN_PERMISSIONS.has(permission);
  }
  if (member.permissions.includes(permission)) return true;
  if (member.customRole?.permissions?.some((p) => p.key === permission)) {
    return true;
  }
  return false;
}

export function canManageAnyModule(member: {
  role: EventRoleType;
  permissions: string[];
}): boolean {
  return (
    member.role === EventRoleType.OWNER ||
    member.role === EventRoleType.ADMIN ||
    member.role === EventRoleType.MANAGER ||
    member.permissions.length > 0
  );
}

export async function getEventMembership(
  eventId: string,
  userId: string,
  superAdminBypass = false,
) {
  const existing = await prisma.eventMember.findUnique({
    where: {
      eventId_userId: {
        eventId,
        userId,
      },
    },
    include: {
      customRole: {
        include: {
          permissions: {
            select: { key: true },
          },
        },
      },
    },
  });

  if (existing || !superAdminBypass) {
    return existing;
  }

  const eventExists = await prisma.event.findUnique({
    where: { id: eventId },
    select: { id: true },
  });
  if (!eventExists) return null;

  return {
    id: `virtual-superadmin-${userId}`,
    eventId,
    userId,
    role: EventRoleType.OWNER,
    customRoleId: null,
    customRole: null,
    permissions: [...ALL_PERMISSIONS],
    rsvpStatus: "GOING" as const,
    nickname: "Super Admin",
    notes: null,
    invitedById: null,
    invitationId: null,
    joinedAt: new Date(),
    updatedAt: new Date(),
  };
}

export async function requireEventMembership(eventId: string) {
  const session = await requireApiSession();
  const member = await getEventMembership(
    eventId,
    session.user.id,
    isSuperAdmin(session.user),
  );
  if (!member) {
    throw new AuthorizationError("You do not have access to this event.", 403);
  }
  return { session, member };
}

export async function requireEventPermission(
  eventId: string,
  permission: PermissionKey,
) {
  const { session, member } = await requireEventMembership(eventId);
  if (!hasEventPermission(member, permission)) {
    throw new AuthorizationError(
      `Missing required permission: ${permission}`,
      403,
    );
  }
  return { session, member };
}

export async function assertModuleEnabled(
  eventId: string,
  moduleKey: ModuleKey,
) {
  const mod = await prisma.eventModule.findUnique({
    where: {
      eventId_moduleKey: {
        eventId,
        moduleKey,
      },
    },
  });
  if (mod && !mod.enabled) {
    throw new AuthorizationError(
      `The ${moduleKey.toLowerCase()} module is disabled for this event.`,
      403,
    );
  }
}

export const ROLE_RANK: Record<EventRoleType, number> = {
  OWNER: 4,
  ADMIN: 3,
  MANAGER: 2,
  MEMBER: 1,
};
