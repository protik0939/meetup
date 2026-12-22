import "dotenv/config";
import crypto from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { PrismaClient, ModuleKey, SystemRole } from "../generated/prisma/client";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error("DATABASE_URL is required to run the seed script.");
  process.exit(1);
}

const pool = new Pool({ connectionString });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

const SYSTEM_CATEGORIES: Array<{
  name: string;
  slug: string;
  icon: string;
  description: string;
  defaultModules: ModuleKey[];
}> = [
  {
    name: "BBQ Party",
    slug: "bbq-party",
    icon: "Flame",
    description: "Grill sessions, menus, shopping runs, and cost splitting.",
    defaultModules: [
      ModuleKey.DASHBOARD,
      ModuleKey.MEMBERS,
      ModuleKey.FINANCE,
      ModuleKey.SHOPPING,
      ModuleKey.TASKS,
      ModuleKey.POLLS,
      ModuleKey.ANNOUNCEMENTS,
      ModuleKey.ACTIVITY,
    ],
  },
  {
    name: "Birthday Party",
    slug: "birthday-party",
    icon: "Cake",
    description: "Guest lists, gift coordination, surprises, and budget tracking.",
    defaultModules: [
      ModuleKey.DASHBOARD,
      ModuleKey.MEMBERS,
      ModuleKey.FINANCE,
      ModuleKey.SHOPPING,
      ModuleKey.POLLS,
      ModuleKey.ANNOUNCEMENTS,
      ModuleKey.ACTIVITY,
    ],
  },
  {
    name: "Wedding",
    slug: "wedding",
    icon: "Heart",
    description: "Multi-team wedding planning, vendors, tasks, and guest RSVPs.",
    defaultModules: [
      ModuleKey.DASHBOARD,
      ModuleKey.MEMBERS,
      ModuleKey.FINANCE,
      ModuleKey.TASKS,
      ModuleKey.SHOPPING,
      ModuleKey.ANNOUNCEMENTS,
      ModuleKey.ACTIVITY,
    ],
  },
  {
    name: "Picnic",
    slug: "picnic",
    icon: "Trees",
    description: "Outdoor gatherings, potluck assignments, and weather updates.",
    defaultModules: [
      ModuleKey.DASHBOARD,
      ModuleKey.MEMBERS,
      ModuleKey.SHOPPING,
      ModuleKey.POLLS,
      ModuleKey.ANNOUNCEMENTS,
      ModuleKey.ACTIVITY,
    ],
  },
  {
    name: "Tour & Trip",
    slug: "tour-trip",
    icon: "Compass",
    description: "Itineraries, transport, accommodation, and shared group expenses.",
    defaultModules: [
      ModuleKey.DASHBOARD,
      ModuleKey.MEMBERS,
      ModuleKey.FINANCE,
      ModuleKey.TASKS,
      ModuleKey.POLLS,
      ModuleKey.ANNOUNCEMENTS,
      ModuleKey.ACTIVITY,
    ],
  },
  {
    name: "Reunion",
    slug: "reunion",
    icon: "Users",
    description: "Class, family, or team reunions with voting and contributions.",
    defaultModules: [
      ModuleKey.DASHBOARD,
      ModuleKey.MEMBERS,
      ModuleKey.FINANCE,
      ModuleKey.POLLS,
      ModuleKey.ANNOUNCEMENTS,
      ModuleKey.ACTIVITY,
    ],
  },
  {
    name: "Corporate Event",
    slug: "corporate-event",
    icon: "Briefcase",
    description: "Offsites, conferences, schedules, tasks, and registrations.",
    defaultModules: [
      ModuleKey.DASHBOARD,
      ModuleKey.MEMBERS,
      ModuleKey.FINANCE,
      ModuleKey.TASKS,
      ModuleKey.ANNOUNCEMENTS,
      ModuleKey.ACTIVITY,
    ],
  },
  {
    name: "Sports Event",
    slug: "sports-event",
    icon: "Trophy",
    description: "Tournaments, matches, gear lists, and team announcements.",
    defaultModules: [
      ModuleKey.DASHBOARD,
      ModuleKey.MEMBERS,
      ModuleKey.FINANCE,
      ModuleKey.TASKS,
      ModuleKey.SHOPPING,
      ModuleKey.POLLS,
      ModuleKey.ANNOUNCEMENTS,
      ModuleKey.ACTIVITY,
    ],
  },
  {
    name: "Concert",
    slug: "concert",
    icon: "Music",
    description: "Live shows, ticket pooling, stage tasks, and crew updates.",
    defaultModules: [
      ModuleKey.DASHBOARD,
      ModuleKey.MEMBERS,
      ModuleKey.FINANCE,
      ModuleKey.TASKS,
      ModuleKey.ANNOUNCEMENTS,
      ModuleKey.ACTIVITY,
    ],
  },
];

const SYSTEM_PERMISSIONS: Array<{
  key: string;
  module: ModuleKey;
  description: string;
}> = [
  { key: "event.update", module: ModuleKey.DASHBOARD, description: "Edit event details and settings" },
  { key: "event.delete", module: ModuleKey.DASHBOARD, description: "Delete the event" },
  { key: "modules.manage", module: ModuleKey.DASHBOARD, description: "Enable, disable, and configure event modules" },
  { key: "members.invite", module: ModuleKey.MEMBERS, description: "Create and revoke invitation links" },
  { key: "members.manage", module: ModuleKey.MEMBERS, description: "Change member roles, permissions, and remove members" },
  { key: "finance.manage", module: ModuleKey.FINANCE, description: "Verify payments, record expenses, and manage budget" },
  { key: "tasks.manage", module: ModuleKey.TASKS, description: "Create, assign, update, and delete any task" },
  { key: "shopping.manage", module: ModuleKey.SHOPPING, description: "Manage shopping items, assignments, and costs" },
  { key: "polls.manage", module: ModuleKey.POLLS, description: "Create, close, and delete polls" },
  { key: "announcements.manage", module: ModuleKey.ANNOUNCEMENTS, description: "Publish, pin, and delete announcements" },
];

async function main() {
  for (const cat of SYSTEM_CATEGORIES) {
    await prisma.eventCategory.upsert({
      where: { slug: cat.slug },
      update: {
        name: cat.name,
        icon: cat.icon,
        description: cat.description,
        defaultModules: cat.defaultModules,
        isSystem: true,
      },
      create: {
        name: cat.name,
        slug: cat.slug,
        icon: cat.icon,
        description: cat.description,
        defaultModules: cat.defaultModules,
        isSystem: true,
      },
    });
  }

  for (const perm of SYSTEM_PERMISSIONS) {
    await prisma.permission.upsert({
      where: { key: perm.key },
      update: {
        module: perm.module,
        description: perm.description,
      },
      create: perm,
    });
  }

  console.log(`Seeded ${SYSTEM_CATEGORIES.length} categories and ${SYSTEM_PERMISSIONS.length} permissions.`);

  const adminEmailRaw = process.env.ADMIN_EMAIL?.trim();
  const adminPass = process.env.ADMIN_PASS?.trim();

  if (adminEmailRaw && adminPass) {
    const adminEmail = adminEmailRaw.toLowerCase();
    const passwordHash = await hashPassword(adminPass);

    const adminUser = await prisma.user.upsert({
      where: { email: adminEmail },
      update: {
        role: SystemRole.SUPER_ADMIN,
        emailVerified: true,
      },
      create: {
        id: crypto.randomUUID(),
        name: "Platform Owner",
        email: adminEmail,
        emailVerified: true,
        role: SystemRole.SUPER_ADMIN,
      },
    });

    const existingCredentialAccount = await prisma.account.findFirst({
      where: {
        userId: adminUser.id,
        providerId: "credential",
      },
    });

    if (existingCredentialAccount) {
      await prisma.account.update({
        where: { id: existingCredentialAccount.id },
        data: {
          accountId: adminUser.id,
          password: passwordHash,
        },
      });
    } else {
      await prisma.account.create({
        data: {
          id: crypto.randomUUID(),
          userId: adminUser.id,
          accountId: adminUser.id,
          providerId: "credential",
          password: passwordHash,
        },
      });
    }

    // Ensure Super Admin is also OWNER on any events they own
    await prisma.eventMember.updateMany({
      where: {
        userId: adminUser.id,
        event: { ownerId: adminUser.id },
      },
      data: {
        role: "OWNER",
      },
    });

    console.log("Seeded Super Admin account with SUPER_ADMIN role.");
  } else {
    console.warn("ADMIN_EMAIL or ADMIN_PASS not set in .env; skipped Super Admin seeding.");
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });
