import { ModuleKey } from "@/generated/prisma/enums";

export interface ModuleDefinition {
  key: ModuleKey;
  label: string;
  slug: string;
  description: string;
  icon: string;
  required?: boolean;
  defaultOrder: number;
}

export const MODULE_DEFINITIONS: ModuleDefinition[] = [
  {
    key: ModuleKey.DASHBOARD,
    label: "Overview",
    slug: "",
    description: "Event summary, countdown, stats, custom details, and quick actions.",
    icon: "LayoutDashboard",
    required: true,
    defaultOrder: 0,
  },
  {
    key: ModuleKey.MEMBERS,
    label: "Members",
    slug: "members",
    description: "Invitations, member roster, RSVPs, roles, and permissions.",
    icon: "Users",
    required: true,
    defaultOrder: 1,
  },
  {
    key: ModuleKey.CHAT,
    label: "Chat",
    slug: "chat",
    description: "Real-time group chat with image sharing, replies, and online presence.",
    icon: "MessageSquare",
    defaultOrder: 2,
  },
  {
    key: ModuleKey.LOCATION,
    label: "Live Map",
    slug: "map",
    description: "Opt-in real-time GPS location sharing and interactive group map.",
    icon: "MapPin",
    defaultOrder: 3,
  },
  {
    key: ModuleKey.FINANCE,
    label: "Finance",
    slug: "finance",
    description: "Contributions, receipt verification, expenses, and automatic cost splitting.",
    icon: "Wallet",
    defaultOrder: 4,
  },
  {
    key: ModuleKey.TASKS,
    label: "Tasks",
    slug: "tasks",
    description: "Task boards, assignees, priorities, deadlines, and progress tracking.",
    icon: "CheckSquare",
    defaultOrder: 4,
  },
  {
    key: ModuleKey.SHOPPING,
    label: "Shopping",
    slug: "shopping",
    description: "Shopping lists, item assignments, estimated vs actual costs, and purchase tracking.",
    icon: "ShoppingBag",
    defaultOrder: 5,
  },
  {
    key: ModuleKey.POLLS,
    label: "Polls",
    slug: "polls",
    description: "Single & multi-choice group voting with deadlines and live results.",
    icon: "BarChart3",
    defaultOrder: 6,
  },
  {
    key: ModuleKey.ANNOUNCEMENTS,
    label: "Announcements",
    slug: "announcements",
    description: "Pinned notices, event updates, and read/unread tracking.",
    icon: "Megaphone",
    defaultOrder: 7,
  },
  {
    key: ModuleKey.ACTIVITY,
    label: "Activity",
    slug: "activity",
    description: "Complete audit trail of all actions performed across the event.",
    icon: "Activity",
    defaultOrder: 8,
  },
];

export const DEFAULT_CATEGORY_TEMPLATES: Array<{
  name: string;
  slug: string;
  icon: string;
  description: string;
  defaultModules: ModuleKey[];
  suggestedFields: Array<{ label: string; section: string; fieldType: "TEXT" | "TEXTAREA" | "URL" | "NUMBER" }>;
}> = [
  {
    name: "BBQ Party",
    slug: "bbq-party",
    icon: "Flame",
    description: "Grill sessions, menus, shopping runs, and cost splitting.",
    defaultModules: [
      ModuleKey.DASHBOARD,
      ModuleKey.MEMBERS,
      ModuleKey.CHAT,
      ModuleKey.FINANCE,
      ModuleKey.SHOPPING,
      ModuleKey.TASKS,
      ModuleKey.POLLS,
      ModuleKey.ANNOUNCEMENTS,
      ModuleKey.ACTIVITY,
    ],
    suggestedFields: [
      { label: "Grill & Menu Notes", section: "Food & Drinks", fieldType: "TEXTAREA" },
      { label: "Dietary Preferences", section: "Food & Drinks", fieldType: "TEXT" },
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
      ModuleKey.CHAT,
      ModuleKey.FINANCE,
      ModuleKey.SHOPPING,
      ModuleKey.POLLS,
      ModuleKey.ANNOUNCEMENTS,
      ModuleKey.ACTIVITY,
    ],
    suggestedFields: [
      { label: "Dress Code / Theme", section: "Party Details", fieldType: "TEXT" },
      { label: "Gift Registry Link", section: "Gifts", fieldType: "URL" },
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
      ModuleKey.CHAT,
      ModuleKey.FINANCE,
      ModuleKey.TASKS,
      ModuleKey.SHOPPING,
      ModuleKey.ANNOUNCEMENTS,
      ModuleKey.ACTIVITY,
    ],
    suggestedFields: [
      { label: "Ceremony Venue", section: "Venue & Schedule", fieldType: "TEXT" },
      { label: "Dress Code", section: "Guest Info", fieldType: "TEXT" },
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
    suggestedFields: [
      { label: "Meeting Spot", section: "Logistics", fieldType: "TEXT" },
      { label: "Rain Backup Plan", section: "Logistics", fieldType: "TEXTAREA" },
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
      ModuleKey.CHAT,
      ModuleKey.FINANCE,
      ModuleKey.TASKS,
      ModuleKey.POLLS,
      ModuleKey.ANNOUNCEMENTS,
      ModuleKey.ACTIVITY,
    ],
    suggestedFields: [
      { label: "Transportation Details", section: "Travel", fieldType: "TEXTAREA" },
      { label: "Accommodation Info", section: "Stay", fieldType: "TEXTAREA" },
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
      ModuleKey.CHAT,
      ModuleKey.FINANCE,
      ModuleKey.POLLS,
      ModuleKey.ANNOUNCEMENTS,
      ModuleKey.ACTIVITY,
    ],
    suggestedFields: [
      { label: "Reunion Group / Batch", section: "Details", fieldType: "TEXT" },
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
      ModuleKey.CHAT,
      ModuleKey.FINANCE,
      ModuleKey.TASKS,
      ModuleKey.ANNOUNCEMENTS,
      ModuleKey.ACTIVITY,
    ],
    suggestedFields: [
      { label: "Agenda / Keynote Link", section: "Program", fieldType: "URL" },
      { label: "Sponsor / Department", section: "Organization", fieldType: "TEXT" },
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
      ModuleKey.CHAT,
      ModuleKey.FINANCE,
      ModuleKey.TASKS,
      ModuleKey.SHOPPING,
      ModuleKey.POLLS,
      ModuleKey.ANNOUNCEMENTS,
      ModuleKey.ACTIVITY,
    ],
    suggestedFields: [
      { label: "Rules & Format", section: "Match Info", fieldType: "TEXTAREA" },
      { label: "Required Gear", section: "Equipment", fieldType: "TEXT" },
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
      ModuleKey.CHAT,
      ModuleKey.FINANCE,
      ModuleKey.TASKS,
      ModuleKey.ANNOUNCEMENTS,
      ModuleKey.ACTIVITY,
    ],
    suggestedFields: [
      { label: "Lineup / Artists", section: "Show Details", fieldType: "TEXTAREA" },
      { label: "Ticket Portal", section: "Tickets", fieldType: "URL" },
    ],
  },
];

export const CURRENCIES = ["USD", "EUR", "GBP", "CAD", "AUD", "BDT", "INR", "JPY"] as const;
