import { ModuleKey } from "@/generated/prisma/enums";

export const ALL_PERMISSIONS = [
  "event.update",
  "event.delete",
  "modules.manage",
  "members.invite",
  "members.manage",
  "finance.manage",
  "tasks.manage",
  "shopping.manage",
  "polls.manage",
  "announcements.manage",
] as const;

export type PermissionKey = (typeof ALL_PERMISSIONS)[number];

export const MANAGER_ASSIGNABLE_PERMISSIONS: ReadonlyArray<{
  key: PermissionKey;
  label: string;
  module: ModuleKey;
  description: string;
}> = [
  {
    key: "members.invite",
    label: "Invite Members",
    module: ModuleKey.MEMBERS,
    description: "Create and revoke event invitation links",
  },
  {
    key: "members.manage",
    label: "Manage Members",
    module: ModuleKey.MEMBERS,
    description: "Update member roles and remove members",
  },
  {
    key: "finance.manage",
    label: "Manage Finance",
    module: ModuleKey.FINANCE,
    description: "Verify payments, log expenses, and manage budgets",
  },
  {
    key: "tasks.manage",
    label: "Manage Tasks",
    module: ModuleKey.TASKS,
    description: "Create, assign, and manage all event tasks",
  },
  {
    key: "shopping.manage",
    label: "Manage Shopping",
    module: ModuleKey.SHOPPING,
    description: "Manage shopping items, quantities, and assignments",
  },
  {
    key: "polls.manage",
    label: "Manage Polls",
    module: ModuleKey.POLLS,
    description: "Create, close, and remove polls",
  },
  {
    key: "announcements.manage",
    label: "Manage Announcements",
    module: ModuleKey.ANNOUNCEMENTS,
    description: "Publish, pin, and delete event announcements",
  },
  {
    key: "event.update",
    label: "Edit Event Details",
    module: ModuleKey.DASHBOARD,
    description: "Edit event title, date, location, and custom fields",
  },
  {
    key: "modules.manage",
    label: "Configure Modules",
    module: ModuleKey.DASHBOARD,
    description: "Enable or disable workspace modules",
  },
];
