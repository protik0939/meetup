"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { Bell, Clock, Loader2, Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  createCustomFieldAction,
  deleteCustomFieldAction,
  deleteEventAction,
  toggleEventModuleAction,
  updateCustomFieldAction,
  updateEventAction,
} from "@/lib/actions/events";
import {
  createEventReminderAction,
  deleteEventReminderAction,
} from "@/lib/actions/reminders";
import { runOfflineCapableAction } from "@/lib/offline-queue";
import { CURRENCIES, MODULE_DEFINITIONS } from "@/lib/constants";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { DynamicIcon } from "@/components/shared/category-icon";
import { ImageUpload } from "@/components/shared/image-upload";
import type {
  CustomFieldType,
  EventStatus,
  EventVisibility,
  ModuleKey,
} from "@/generated/prisma/client";

export interface CustomFieldRecord {
  id: string;
  label: string;
  fieldType: CustomFieldType;
  value: string;
  section: string;
}

export interface EventReminderRecord {
  id: string;
  title: string;
  description: string;
  imageUrl: string;
  scheduledAt: string;
  sentAt: string | null;
}

const HOUR_SLOTS = Array.from({ length: 24 }, (_, hour) => {
  const period = hour < 12 ? "AM" : "PM";
  const displayHour = hour === 0 ? 12 : hour > 12 ? hour - 12 : hour;
  const label24 = String(hour).padStart(2, "0") + ":00";
  return {
    value: hour,
    label: `${displayHour}:00 ${period} (${label24})`,
  };
});

export function EventSettingsClient({
  event,
  enabledModules,
  customFields,
  reminders = [],
  canUpdateEvent,
  canManageModules,
  canDeleteEvent,
}: {
  event: {
    id: string;
    title: string;
    description: string;
    customCategoryName: string;
    coverImage: string;
    coverImagePublicId: string;
    startDate: string;
    endDate: string;
    location: string;
    locationUrl: string;
    budget: number;
    currency: string;
    status: EventStatus;
    visibility: EventVisibility;
    updatedAt?: string;
  };
  enabledModules: ModuleKey[];
  customFields: CustomFieldRecord[];
  reminders?: EventReminderRecord[];
  canUpdateEvent: boolean;
  canManageModules: boolean;
  canDeleteEvent: boolean;
}) {
  const router = useRouter();

  // General Details Form
  const [title, setTitle] = React.useState(event.title);
  const [description, setDescription] = React.useState(event.description);
  const [customCategoryName, setCustomCategoryName] = React.useState(
    event.customCategoryName,
  );
  const [coverImage, setCoverImage] = React.useState(event.coverImage);
  const [coverImagePublicId, setCoverImagePublicId] = React.useState(
    event.coverImagePublicId,
  );
  const [startDate, setStartDate] = React.useState(
    event.startDate.slice(0, 16),
  );
  const [endDate, setEndDate] = React.useState(
    event.endDate ? event.endDate.slice(0, 16) : "",
  );
  const [location, setLocation] = React.useState(event.location);
  const [locationUrl, setLocationUrl] = React.useState(event.locationUrl);
  const [budget, setBudget] = React.useState(String(event.budget));
  const [currency, setCurrency] = React.useState(event.currency);
  const [status, setStatus] = React.useState<EventStatus>(event.status);
  const [visibility, setVisibility] = React.useState<EventVisibility>(
    event.visibility,
  );
  const [savingEvent, setSavingEvent] = React.useState(false);

  // Custom Fields Drafts (per-field edits merged with server props)
  const [fieldEdits, setFieldEdits] = React.useState<
    Record<string, Partial<CustomFieldRecord>>
  >({});
  const [newLabel, setNewLabel] = React.useState("");
  const [newSection, setNewSection] = React.useState("General");
  const [newType, setNewType] = React.useState<CustomFieldType>("TEXT");
  const [newValue, setNewValue] = React.useState("");
  const [addingField, setAddingField] = React.useState(false);

  // Custom Reminder Scheduler State
  const [remTitle, setRemTitle] = React.useState(`Reminder: ${event.title}`);
  const [remDesc, setRemDesc] = React.useState("");
  const [remDate, setRemDate] = React.useState(event.startDate.slice(0, 10));
  const [remHour, setRemHour] = React.useState("9");
  const [remImageUrl, setRemImageUrl] = React.useState("");
  const [remImagePubId, setRemImagePubId] = React.useState("");
  const [addingReminder, setAddingReminder] = React.useState(false);

  // Delete confirmation & optimistic busy states
  const [deleteConfirm, setDeleteConfirm] = React.useState("");
  const [deleting, setDeleting] = React.useState(false);
  const [moduleOverrides, setModuleOverrides] = React.useState<
    Partial<Record<ModuleKey, boolean>>
  >({});
  const [togglingModule, setTogglingModule] = React.useState<ModuleKey | null>(
    null,
  );
  const [savingFieldId, setSavingFieldId] = React.useState<string | null>(null);
  const [deletingFieldId, setDeletingFieldId] = React.useState<string | null>(
    null,
  );
  const [deletedFieldIds, setDeletedFieldIds] = React.useState<
    Record<string, boolean>
  >({});
  const [deletingReminderId, setDeletingReminderId] = React.useState<
    string | null
  >(null);
  const [deletedReminderIds, setDeletedReminderIds] = React.useState<
    Record<string, boolean>
  >({});

  const fieldDrafts = React.useMemo(
    () =>
      customFields
        .filter((f) => !deletedFieldIds[f.id])
        .map((f) => ({
          ...f,
          ...(fieldEdits[f.id] ?? {}),
        })),
    [customFields, fieldEdits, deletedFieldIds],
  );

  const visibleReminders = React.useMemo(
    () => reminders.filter((r) => !deletedReminderIds[r.id]),
    [reminders, deletedReminderIds],
  );

  function updateFieldDraft(id: string, patch: Partial<CustomFieldRecord>) {
    setFieldEdits((prev) => ({
      ...prev,
      [id]: { ...(prev[id] ?? {}), ...patch },
    }));
  }

  async function handleSaveEvent(e: React.FormEvent) {
    e.preventDefault();
    if (savingEvent) return;
    setSavingEvent(true);
    const payload = {
      title,
      description,
      customCategoryName,
      coverImage,
      coverImagePublicId,
      startDate,
      endDate: endDate || "",
      location,
      locationUrl,
      budget: Number(budget) || 0,
      currency,
      status,
      visibility,
    };
    const res = await runOfflineCapableAction({
      onlineAction: () => updateEventAction(event.id, payload),
      offline: {
        type: "event.update",
        eventId: event.id,
        payload,
        label: `Update event "${title}"`,
        baseUpdatedAt: event.updatedAt,
      },
    });
    setSavingEvent(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(
      res.queuedOffline
        ? "Event changes saved offline — will sync when online."
        : "Event details saved",
    );
    if (!res.queuedOffline) router.refresh();
  }

  async function handleToggleModule(key: ModuleKey, next: boolean) {
    if (togglingModule === key) return;
    const prev = moduleOverrides[key];
    setModuleOverrides((s) => ({ ...s, [key]: next }));
    setTogglingModule(key);

    const res = await toggleEventModuleAction(event.id, key, next);

    setTogglingModule(null);
    if (!res.ok) {
      setModuleOverrides((s) => {
        const copy = { ...s };
        if (prev !== undefined) copy[key] = prev;
        else delete copy[key];
        return copy;
      });
      toast.error(res.error);
      return;
    }
    toast.success(`${key.toLowerCase()} module ${next ? "enabled" : "disabled"}`);
    router.refresh();
  }

  async function handleAddCustomField(e: React.FormEvent) {
    e.preventDefault();
    setAddingField(true);
    const res = await createCustomFieldAction(event.id, {
      label: newLabel,
      section: newSection,
      fieldType: newType,
      value: newValue,
    });
    setAddingField(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Custom field added");
    setNewLabel("");
    setNewValue("");
    router.refresh();
  }

  async function handleSaveField(field: CustomFieldRecord) {
    if (savingFieldId) return;
    setSavingFieldId(field.id);
    const res = await updateCustomFieldAction(event.id, {
      id: field.id,
      label: field.label,
      section: field.section,
      value: field.value,
    });
    setSavingFieldId(null);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(`Saved "${field.label}"`);
    router.refresh();
  }

  async function handleDeleteField(id: string) {
    if (deletingFieldId) return;
    setDeletedFieldIds((s) => ({ ...s, [id]: true }));
    setDeletingFieldId(id);
    const res = await deleteCustomFieldAction(event.id, id);
    setDeletingFieldId(null);
    if (!res.ok) {
      setDeletedFieldIds((s) => {
        const next = { ...s };
        delete next[id];
        return next;
      });
      toast.error(res.error);
      return;
    }
    toast.success("Custom field removed");
    router.refresh();
  }

  async function handleCreateReminder(e: React.FormEvent) {
    e.preventDefault();
    if (!remDate) {
      toast.error("Choose a reminder date.");
      return;
    }
    const [year, month, day] = remDate.split("-").map(Number);
    const scheduled = new Date(year, month - 1, day, Number(remHour), 0, 0, 0);

    setAddingReminder(true);
    const res = await createEventReminderAction(event.id, {
      title: remTitle,
      description: remDesc,
      scheduledAt: scheduled.toISOString(),
      imageUrl: remImageUrl,
      imagePublicId: remImagePubId,
    });
    setAddingReminder(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Custom push reminder scheduled!");
    setRemDesc("");
    setRemImageUrl("");
    setRemImagePubId("");
    router.refresh();
  }

  async function handleDeleteReminder(reminderId: string) {
    if (deletingReminderId) return;
    setDeletedReminderIds((s) => ({ ...s, [reminderId]: true }));
    setDeletingReminderId(reminderId);
    const res = await deleteEventReminderAction(event.id, reminderId);
    setDeletingReminderId(null);
    if (!res.ok) {
      setDeletedReminderIds((s) => {
        const next = { ...s };
        delete next[reminderId];
        return next;
      });
      toast.error(res.error);
      return;
    }
    toast.success("Scheduled reminder removed");
    router.refresh();
  }

  async function handleDeleteEvent() {
    if (deleteConfirm !== event.title) {
      toast.error("Type the exact event title to confirm deletion.");
      return;
    }
    setDeleting(true);
    const res = await deleteEventAction(event.id);
    setDeleting(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success("Event permanently deleted");
    router.push("/dashboard");
    router.refresh();
  }

  const enabledSet = new Set(enabledModules);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-white">
          Event Settings & Customization
        </h1>
        <p className="mt-1 text-sm text-zinc-400">
          Configure event metadata, toggle workspace modules, and manage
          category-specific custom fields.
        </p>
      </div>

      {/* Modular Workspace Configuration */}
      {canManageModules && (
        <Card className="bg-[#13151b]">
          <CardHeader>
            <CardTitle>Enabled Workspace Modules</CardTitle>
            <CardDescription>
              Turn features on or off dynamically. Navigation updates
              immediately for all members.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            {MODULE_DEFINITIONS.map((mod) => {
              const checked =
                mod.required ||
                (moduleOverrides[mod.key] ?? enabledSet.has(mod.key));
              return (
                <div
                  key={mod.key}
                  className="flex items-start justify-between gap-3 rounded-xl border border-border bg-[#0f1116] p-4"
                >
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-orange-500/12 text-orange-400">
                      <DynamicIcon name={mod.icon} className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="text-sm font-medium text-white">
                        {mod.label}
                        {mod.required && (
                          <span className="ml-1.5 text-[11px] text-zinc-500">
                            (Required)
                          </span>
                        )}
                      </p>
                      <p className="mt-0.5 text-xs text-zinc-400">
                        {mod.description}
                      </p>
                    </div>
                  </div>
                  <Switch
                    checked={checked}
                    disabled={mod.required || togglingModule === mod.key}
                    onCheckedChange={(val) => handleToggleModule(mod.key, val)}
                  />
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {/* General Event Details */}
      {canUpdateEvent && (
        <Card className="bg-[#13151b]">
          <CardHeader>
            <CardTitle>General Event Information</CardTitle>
            <CardDescription>
              Update title, schedule, location, cover image, budget, and status.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveEvent} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label>Event Title *</Label>
                  <Input
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Event Status</Label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as EventStatus)}
                    className="flex h-10 w-full rounded-lg border border-input bg-[#0f1116] px-3 text-sm text-white"
                  >
                    <option value="DRAFT">Draft</option>
                    <option value="PLANNING">Planning</option>
                    <option value="ACTIVE">Active / Ongoing</option>
                    <option value="COMPLETED">Completed</option>
                    <option value="CANCELLED">Cancelled</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label>Visibility</Label>
                  <select
                    value={visibility}
                    onChange={(e) =>
                      setVisibility(e.target.value as EventVisibility)
                    }
                    className="flex h-10 w-full rounded-lg border border-input bg-[#0f1116] px-3 text-sm text-white"
                  >
                    <option value="PUBLIC">Public (Discoverable)</option>
                    <option value="PRIVATE">Private (Invite Link Only)</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label>Custom Category Label (Optional Override)</Label>
                <Input
                  placeholder="Leave blank to use default category name"
                  value={customCategoryName}
                  onChange={(e) => setCustomCategoryName(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label>Description</Label>
                <Textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label>Cover Image</Label>
                <ImageUpload
                  value={coverImage}
                  onChange={(url, pubId) => {
                    setCoverImage(url);
                    setCoverImagePublicId(pubId ?? "");
                  }}
                  purpose="cover"
                  eventId={event.id}
                  label="Upload Event Cover"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Start Date & Time</Label>
                  <Input
                    type="datetime-local"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>End Date & Time</Label>
                  <Input
                    type="datetime-local"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Location</Label>
                  <Input
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Map / Venue Link</Label>
                  <Input
                    type="url"
                    value={locationUrl}
                    onChange={(e) => setLocationUrl(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Planned Budget</Label>
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    value={budget}
                    onChange={(e) => setBudget(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Currency</Label>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    className="flex h-10 w-full rounded-lg border border-input bg-[#0f1116] px-3 text-sm text-white"
                  >
                    {CURRENCIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <Button type="submit" disabled={savingEvent}>
                  {savingEvent ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  Save Event Details
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Custom Event Fields Editor */}
      {canUpdateEvent && (
        <Card className="bg-[#13151b]">
          <CardHeader>
            <CardTitle>Custom Event Fields</CardTitle>
            <CardDescription>
              Store structured event-specific details (menus, hotel bookings,
              itineraries, dress codes, gift registries, etc.).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {fieldDrafts.length > 0 && (
              <div className="space-y-3">
                {fieldDrafts.map((field) => (
                  <div
                    key={field.id}
                    className="space-y-2 rounded-xl border border-border bg-[#0f1116] p-4"
                  >
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1">
                        <Label>Section</Label>
                        <Input
                          value={field.section}
                          onChange={(e) =>
                            updateFieldDraft(field.id, {
                              section: e.target.value,
                            })
                          }
                        />
                      </div>
                      <div className="space-y-1">
                        <Label>Field Label</Label>
                        <Input
                          value={field.label}
                          onChange={(e) =>
                            updateFieldDraft(field.id, {
                              label: e.target.value,
                            })
                          }
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <Label>Value</Label>
                      {field.fieldType === "TEXTAREA" ? (
                        <Textarea
                          value={field.value}
                          onChange={(e) =>
                            updateFieldDraft(field.id, {
                              value: e.target.value,
                            })
                          }
                        />
                      ) : (
                        <Input
                          type={field.fieldType === "URL" ? "url" : "text"}
                          value={field.value}
                          onChange={(e) =>
                            updateFieldDraft(field.id, {
                              value: e.target.value,
                            })
                          }
                        />
                      )}
                    </div>

                    <div className="flex justify-end gap-2 pt-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={savingFieldId === field.id}
                        onClick={() => handleSaveField(field)}
                      >
                        {savingFieldId === field.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Save className="h-3.5 w-3.5" />
                        )}
                        Save Field
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={deletingFieldId === field.id}
                        className="text-red-400 hover:bg-red-500/15"
                        onClick={() => handleDeleteField(field.id)}
                      >
                        {deletingFieldId === field.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                        Remove
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Add New Field Form */}
            <form
              onSubmit={handleAddCustomField}
              className="space-y-3 rounded-xl border border-dashed border-zinc-700 bg-[#0f1116] p-4"
            >
              <p className="text-xs font-semibold uppercase tracking-wider text-orange-400">
                + Add New Custom Field
              </p>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <Label>Section</Label>
                  <Input
                    placeholder="Travel, Menu, Rules..."
                    value={newSection}
                    onChange={(e) => setNewSection(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Label *</Label>
                  <Input
                    required
                    placeholder="Hotel Check-in Info"
                    value={newLabel}
                    onChange={(e) => setNewLabel(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Field Type</Label>
                  <select
                    value={newType}
                    onChange={(e) =>
                      setNewType(e.target.value as CustomFieldType)
                    }
                    className="flex h-10 w-full rounded-lg border border-input bg-[#13151b] px-3 text-sm text-white"
                  >
                    <option value="TEXT">Short Text</option>
                    <option value="TEXTAREA">Paragraph / Multi-line</option>
                    <option value="URL">External Link (URL)</option>
                  </select>
                </div>
              </div>
              <div className="space-y-1">
                <Label>Initial Value</Label>
                <Input
                  placeholder="Enter details or URL..."
                  value={newValue}
                  onChange={(e) => setNewValue(e.target.value)}
                />
              </div>
              <div className="flex justify-end">
                <Button type="submit" size="sm" disabled={addingField}>
                  {addingField ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" />
                  )}
                  Add Custom Field
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Custom Scheduled Push Reminders (Hourly Cron) */}
      {canUpdateEvent && (
        <Card className="bg-[#13151b]">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-orange-400" />
              Scheduled Push Reminders (Hourly)
            </CardTitle>
            <CardDescription>
              Schedule custom push notifications with your own title,
              description, and image at any exact 1-hour slot before the event.
              Delivered automatically to all members with RSVP status
              &ldquo;Going&rdquo;.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {visibleReminders.length > 0 && (
              <div className="space-y-3">
                {visibleReminders.map((rem) => (
                  <div
                    key={rem.id}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-[#0f1116] p-4 sm:flex-row sm:items-center"
                  >
                    <div className="flex items-start gap-3">
                      {rem.imageUrl && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={rem.imageUrl}
                          alt={rem.title}
                          className="h-14 w-14 shrink-0 rounded-lg border border-border object-cover"
                        />
                      )}
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-white">
                            {rem.title}
                          </span>
                          <Badge variant={rem.sentAt ? "success" : "warning"}>
                            {rem.sentAt ? "Sent" : "Scheduled"}
                          </Badge>
                        </div>
                        <p className="text-xs text-zinc-300">
                          {rem.description}
                        </p>
                        <p className="inline-flex items-center gap-1 text-[11px] text-orange-300">
                          <Clock className="h-3 w-3" />
                          {format(
                            new Date(rem.scheduledAt),
                            "EEE, MMM d, yyyy • h:00 a",
                          )}
                        </p>
                      </div>
                    </div>

                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={deletingReminderId === rem.id}
                      className="self-end text-red-400 hover:bg-red-500/15 sm:self-center"
                      onClick={() => handleDeleteReminder(rem.id)}
                    >
                      {deletingReminderId === rem.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                      Remove
                    </Button>
                  </div>
                ))}
              </div>
            )}

            <form
              onSubmit={handleCreateReminder}
              className="space-y-4 rounded-xl border border-dashed border-zinc-700 bg-[#0f1116] p-4"
            >
              <p className="text-xs font-semibold uppercase tracking-wider text-orange-400">
                + Schedule New Push Reminder
              </p>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Notification Title *</Label>
                  <Input
                    required
                    minLength={2}
                    maxLength={120}
                    placeholder="Doors open in 2 hours!"
                    value={remTitle}
                    onChange={(e) => setRemTitle(e.target.value)}
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1.5">
                    <Label>Reminder Date *</Label>
                    <Input
                      type="date"
                      required
                      max={event.startDate.slice(0, 10)}
                      value={remDate}
                      onChange={(e) => setRemDate(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Hour Slot *</Label>
                    <select
                      value={remHour}
                      onChange={(e) => setRemHour(e.target.value)}
                      className="flex h-10 w-full rounded-lg border border-input bg-[#13151b] px-2.5 text-sm text-white"
                    >
                      {HOUR_SLOTS.map((slot) => (
                        <option key={slot.value} value={slot.value}>
                          {slot.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label>Notification Description *</Label>
                <Textarea
                  required
                  minLength={2}
                  maxLength={500}
                  placeholder="Don't forget to bring your jacket and check the parking map before leaving!"
                  value={remDesc}
                  onChange={(e) => setRemDesc(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label>Notification Banner Image (Optional)</Label>
                <ImageUpload
                  value={remImageUrl}
                  onChange={(url, pubId) => {
                    setRemImageUrl(url);
                    setRemImagePubId(pubId ?? "");
                  }}
                  purpose="cover"
                  eventId={event.id}
                  label="Upload Reminder Image"
                />
              </div>

              <div className="flex justify-end">
                <Button type="submit" size="sm" disabled={addingReminder}>
                  {addingReminder ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" />
                  )}
                  Schedule Reminder
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Owner Danger Zone */}
      {canDeleteEvent && (
        <Card className="border-red-500/35 bg-[#161113]">
          <CardHeader>
            <CardTitle className="text-red-400">Danger Zone</CardTitle>
            <CardDescription>
              Permanently delete this event workspace and all associated
              members, financial records, tasks, and polls.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1.5">
              <Label>
                Type <span className="text-white">{event.title}</span> to
                confirm
              </Label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  placeholder={event.title}
                  value={deleteConfirm}
                  onChange={(e) => setDeleteConfirm(e.target.value)}
                />
                <Button
                  type="button"
                  variant="destructive"
                  disabled={deleting || deleteConfirm !== event.title}
                  onClick={handleDeleteEvent}
                >
                  {deleting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Trash2 className="h-4 w-4" />
                  )}
                  Delete Event
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
