import { z } from "zod";
import {
  AnnouncementPriority,
  CustomFieldType,
  EventRoleType,
  EventStatus,
  EventVisibility,
  ExpenseSplitType,
  ModuleKey,
  RsvpStatus,
  TaskPriority,
  TaskStatus,
} from "@/generated/prisma/enums";
import { ALL_PERMISSIONS } from "@/lib/permission-constants";

export const createEventSchema = z.object({
  title: z.string().trim().min(2, "Event name must be at least 2 characters").max(120),
  description: z.string().trim().max(4000).optional().default(""),
  categorySlug: z.string().trim().optional(),
  customCategoryName: z.string().trim().max(60).optional(),
  coverImage: z.string().trim().url("Must be a valid URL").optional().or(z.literal("")),
  coverImagePublicId: z.string().trim().optional(),
  startDate: z.string().min(1, "Start date is required"),
  endDate: z.string().optional().or(z.literal("")),
  location: z.string().trim().max(200).optional().default(""),
  locationUrl: z.string().trim().url("Must be a valid URL").optional().or(z.literal("")),
  budget: z.coerce.number().min(0, "Budget cannot be negative").default(0),
  currency: z.string().trim().min(3).max(5).default("USD"),
  status: z.nativeEnum(EventStatus).default(EventStatus.PLANNING),
  visibility: z.nativeEnum(EventVisibility).default(EventVisibility.PUBLIC),
  enabledModules: z.array(z.nativeEnum(ModuleKey)).min(1),
});

export const updateEventSchema = z.object({
  title: z.string().trim().min(2).max(120),
  description: z.string().trim().max(4000).optional().default(""),
  customCategoryName: z.string().trim().max(60).optional().or(z.literal("")),
  coverImage: z.string().trim().url().optional().or(z.literal("")),
  coverImagePublicId: z.string().trim().optional().or(z.literal("")),
  startDate: z.string().min(1),
  endDate: z.string().optional().or(z.literal("")),
  location: z.string().trim().max(200).optional().default(""),
  locationUrl: z.string().trim().url().optional().or(z.literal("")),
  budget: z.coerce.number().min(0).default(0),
  currency: z.string().trim().min(3).max(5).default("USD"),
  status: z.nativeEnum(EventStatus),
  visibility: z.nativeEnum(EventVisibility).default(EventVisibility.PUBLIC),
});

export const createCustomFieldSchema = z.object({
  label: z.string().trim().min(1, "Label is required").max(80),
  fieldType: z.nativeEnum(CustomFieldType).default(CustomFieldType.TEXT),
  value: z.string().trim().max(2000).default(""),
  section: z.string().trim().min(1).max(60).default("General"),
});

export const updateCustomFieldSchema = z.object({
  id: z.string().min(1),
  label: z.string().trim().min(1).max(80),
  value: z.string().trim().max(2000).default(""),
  section: z.string().trim().min(1).max(60).default("General"),
});

export const createInvitationSchema = z.object({
  email: z.string().trim().email("Enter a valid email").optional().or(z.literal("")),
  role: z.enum([EventRoleType.ADMIN, EventRoleType.MANAGER, EventRoleType.MEMBER]).default(EventRoleType.MEMBER),
  permissions: z.array(z.enum(ALL_PERMISSIONS)).default([]),
  maxUses: z.coerce.number().int().min(1).max(1000).optional().nullable(),
  expiresInDays: z.coerce.number().int().min(1).max(365).optional().nullable(),
  note: z.string().trim().max(300).optional().default(""),
});

export const updateMemberRoleSchema = z.object({
  memberId: z.string().min(1),
  role: z.enum([EventRoleType.ADMIN, EventRoleType.MANAGER, EventRoleType.MEMBER]),
  permissions: z.array(z.enum(ALL_PERMISSIONS)).default([]),
});

export const updateRsvpSchema = z.object({
  rsvpStatus: z.nativeEnum(RsvpStatus),
  nickname: z.string().trim().max(60).optional().default(""),
  notes: z.string().trim().max(300).optional().default(""),
});

export const createPaymentSchema = z.object({
  amount: z.coerce.number().positive("Amount must be greater than 0"),
  method: z.string().trim().min(1).max(60).default("Bank Transfer"),
  reference: z.string().trim().max(120).optional().default(""),
  notes: z.string().trim().max(500).optional().default(""),
  receiptUrl: z.string().trim().url().optional().or(z.literal("")),
  receiptPublicId: z.string().trim().optional().or(z.literal("")),
});

export const verifyPaymentSchema = z.object({
  paymentId: z.string().min(1),
  decision: z.enum(["VERIFIED", "REJECTED"]),
  rejectionReason: z.string().trim().max(300).optional().default(""),
});

export const createExpenseSchema = z.object({
  title: z.string().trim().min(2, "Title is required").max(120),
  description: z.string().trim().max(500).optional().default(""),
  category: z.string().trim().min(1).max(60).default("General"),
  amount: z.coerce.number().positive("Amount must be greater than 0"),
  paidById: z.string().optional().or(z.literal("")),
  splitType: z.nativeEnum(ExpenseSplitType).default(ExpenseSplitType.EQUAL),
  receiptUrl: z.string().trim().url().optional().or(z.literal("")),
  receiptPublicId: z.string().trim().optional().or(z.literal("")),
  incurredAt: z.string().optional(),
});

export const createTaskSchema = z.object({
  title: z.string().trim().min(2, "Task title is required").max(160),
  description: z.string().trim().max(2000).optional().default(""),
  status: z.nativeEnum(TaskStatus).default(TaskStatus.TODO),
  priority: z.nativeEnum(TaskPriority).default(TaskPriority.MEDIUM),
  dueDate: z.string().optional().or(z.literal("")),
  assigneeId: z.string().optional().or(z.literal("")),
});

export const updateTaskSchema = z.object({
  taskId: z.string().min(1),
  title: z.string().trim().min(2).max(160).optional(),
  description: z.string().trim().max(2000).optional(),
  status: z.nativeEnum(TaskStatus).optional(),
  priority: z.nativeEnum(TaskPriority).optional(),
  dueDate: z.string().optional().nullable(),
  assigneeId: z.string().optional().nullable(),
});

export const createShoppingItemSchema = z.object({
  name: z.string().trim().min(1, "Item name is required").max(140),
  category: z.string().trim().min(1).max(60).default("Supplies"),
  quantity: z.coerce.number().positive().default(1),
  unit: z.string().trim().min(1).max(30).default("pcs"),
  estimatedCost: z.coerce.number().min(0).default(0),
  assignedToId: z.string().optional().or(z.literal("")),
  notes: z.string().trim().max(400).optional().default(""),
});

export const updateShoppingItemSchema = z.object({
  itemId: z.string().min(1),
  purchased: z.boolean().optional(),
  actualCost: z.coerce.number().min(0).optional().nullable(),
  assignedToId: z.string().optional().nullable(),
});

export const createPollSchema = z.object({
  question: z.string().trim().min(3, "Question is required").max(240),
  description: z.string().trim().max(600).optional().default(""),
  allowMultiple: z.boolean().default(false),
  closesAt: z.string().optional().or(z.literal("")),
  options: z.array(z.string().trim().min(1).max(140)).min(2, "Provide at least 2 options").max(12),
});

export const votePollSchema = z.object({
  pollId: z.string().min(1),
  optionIds: z.array(z.string().min(1)).min(1, "Select at least one option"),
});

export const createAnnouncementSchema = z.object({
  title: z.string().trim().min(2, "Title is required").max(160),
  content: z.string().trim().min(2, "Content is required").max(5000),
  isPinned: z.boolean().default(false),
  priority: z.nativeEnum(AnnouncementPriority).default(AnnouncementPriority.NORMAL),
});

export const BLOOD_GROUPS = [
  "A+",
  "A-",
  "B+",
  "B-",
  "AB+",
  "AB-",
  "O+",
  "O-",
] as const;

export const updateProfileSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(100),
  phone: z.string().trim().max(30).optional().default(""),
  dateOfBirth: z.string().trim().optional().default(""),
  bloodGroup: z.enum(BLOOD_GROUPS).optional().or(z.literal("")),
  presentAddress: z.string().trim().max(500).optional().default(""),
  permanentAddress: z.string().trim().max(500).optional().default(""),
  emergencyContact: z.string().trim().max(120).optional().default(""),
  bio: z.string().trim().max(500).optional().default(""),
  image: z.string().trim().url("Must be a valid URL").optional().or(z.literal("")),
  imagePublicId: z.string().trim().optional().or(z.literal("")),
});
