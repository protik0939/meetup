"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, Globe, Loader2, Lock, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { createEventAction } from "@/lib/actions/events";
import {
  CURRENCIES,
  DEFAULT_CATEGORY_TEMPLATES,
  MODULE_DEFINITIONS,
} from "@/lib/constants";
import { EventVisibility, ModuleKey } from "@/generated/prisma/enums";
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

export interface CategoryChoice {
  slug: string;
  name: string;
  icon: string;
  description: string | null;
  defaultModules: ModuleKey[];
  isSystem: boolean;
}

export function CreateEventForm({
  categories,
  defaultStartDate,
}: {
  categories: CategoryChoice[];
  defaultStartDate: string;
}) {
  const router = useRouter();
  const [submitting, setSubmitting] = React.useState(false);

  const [selectedCategory, setSelectedCategory] = React.useState<string>(
    categories[0]?.slug ?? "bbq-party",
  );
  const [customCategoryName, setCustomCategoryName] = React.useState("");
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [coverImage, setCoverImage] = React.useState("");
  const [coverImagePublicId, setCoverImagePublicId] = React.useState("");
  const [startDate, setStartDate] = React.useState(defaultStartDate);
  const [endDate, setEndDate] = React.useState("");
  const [location, setLocation] = React.useState("");
  const [locationUrl, setLocationUrl] = React.useState("");
  const [budget, setBudget] = React.useState("0");
  const [currency, setCurrency] = React.useState("USD");
  const [visibility, setVisibility] = React.useState<EventVisibility>(
    EventVisibility.PUBLIC,
  );

  const [enabledModules, setEnabledModules] = React.useState<ModuleKey[]>(
    categories[0]?.defaultModules?.length
      ? categories[0].defaultModules
      : DEFAULT_CATEGORY_TEMPLATES[0].defaultModules,
  );

  function handleSelectCategory(slug: string) {
    setSelectedCategory(slug);
    if (slug === "custom") {
      setEnabledModules(MODULE_DEFINITIONS.map((m) => m.key));
      return;
    }
    const found = categories.find((c) => c.slug === slug);
    if (found?.defaultModules?.length) {
      setEnabledModules(found.defaultModules);
    }
  }

  function toggleModule(key: ModuleKey, checked: boolean) {
    if (key === ModuleKey.DASHBOARD || key === ModuleKey.MEMBERS) return;
    setEnabledModules((prev) =>
      checked
        ? Array.from(new Set([...prev, key]))
        : prev.filter((k) => k !== key),
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (selectedCategory === "custom" && !customCategoryName.trim()) {
      toast.error("Enter a name for your custom event category.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await createEventAction({
        title,
        description,
        categorySlug: selectedCategory,
        customCategoryName:
          selectedCategory === "custom" ? customCategoryName : undefined,
        coverImage,
        coverImagePublicId,
        startDate,
        endDate: endDate || undefined,
        location,
        locationUrl,
        budget: Number(budget) || 0,
        currency,
        status: "PLANNING",
        visibility,
        enabledModules,
      });

      if (!res.ok || !res.data) {
        toast.error(res.ok ? "Failed to create event" : res.error);
        return;
      }

      toast.success("Event workspace created!");
      router.push(`/events/${res.data.eventId}`);
      router.refresh();
    } catch {
      toast.error("Unexpected error while creating event.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <div className="mb-6">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Dashboard
        </Link>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl">
          Create a New Event Workspace
        </h1>
        <p className="mt-1 text-sm text-zinc-400">
          Pick an event template or define your own category, customize active
          modules, and invite collaborators.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Step 1: Category Selection */}
        <Card className="bg-[#13151b]">
          <CardHeader>
            <CardTitle>1. Event Category</CardTitle>
            <CardDescription>
              Selecting a category pre-configures recommended modules and custom
              detail fields.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
              {categories.map((cat) => {
                const active = selectedCategory === cat.slug;
                return (
                  <button
                    key={cat.slug}
                    type="button"
                    onClick={() => handleSelectCategory(cat.slug)}
                    className={`flex flex-col items-start gap-2 rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
                      active
                        ? "border-orange-500 bg-orange-500/12 text-white shadow-sm"
                        : "border-border bg-[#0f1116] text-zinc-300 hover:border-zinc-700"
                    }`}
                  >
                    <div className="flex w-full items-center justify-between">
                      <DynamicIcon
                        name={cat.icon}
                        className={`h-4 w-4 ${active ? "text-orange-400" : "text-zinc-400"}`}
                      />
                      {active && <Check className="h-3.5 w-3.5 text-orange-400" />}
                    </div>
                    <span className="text-xs font-semibold">{cat.name}</span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => handleSelectCategory("custom")}
                className={`flex flex-col items-start gap-2 rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
                  selectedCategory === "custom"
                    ? "border-orange-500 bg-orange-500/12 text-white shadow-sm"
                    : "border-dashed border-zinc-700 bg-[#0f1116] text-zinc-300 hover:border-orange-500/50"
                }`}
              >
                <div className="flex w-full items-center justify-between">
                  <Sparkles className="h-4 w-4 text-orange-400" />
                  {selectedCategory === "custom" && (
                    <Check className="h-3.5 w-3.5 text-orange-400" />
                  )}
                </div>
                <span className="text-xs font-semibold">+ Custom Type</span>
              </button>
            </div>

            {selectedCategory === "custom" && (
              <div className="space-y-1.5 pt-2">
                <Label htmlFor="customCategory">Custom Category Name</Label>
                <Input
                  id="customCategory"
                  placeholder="e.g., Hackathon, Book Club Retreat, Charity Gala..."
                  value={customCategoryName}
                  onChange={(e) => setCustomCategoryName(e.target.value)}
                  required
                />
              </div>
            )}
          </CardContent>
        </Card>

        {/* Step 2: Core Event Details */}
        <Card className="bg-[#13151b]">
          <CardHeader>
            <CardTitle>2. Event Details & Logistics</CardTitle>
            <CardDescription>
              Core schedule, venue, cover photo, and target budget.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label>Event Visibility *</Label>
              <div className="grid gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setVisibility(EventVisibility.PUBLIC)}
                  className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
                    visibility === EventVisibility.PUBLIC
                      ? "border-orange-500 bg-orange-500/12 text-white"
                      : "border-border bg-[#0f1116] text-zinc-300 hover:border-zinc-700"
                  }`}
                >
                  <Globe
                    className={`mt-0.5 h-4 w-4 shrink-0 ${
                      visibility === EventVisibility.PUBLIC
                        ? "text-orange-400"
                        : "text-zinc-400"
                    }`}
                  />
                  <div>
                    <p className="text-sm font-semibold">Public Event</p>
                    <p className="mt-0.5 text-xs text-zinc-400">
                      Visible to all users, open to join, and notifies everyone
                      on creation.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setVisibility(EventVisibility.PRIVATE)}
                  className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
                    visibility === EventVisibility.PRIVATE
                      ? "border-orange-500 bg-orange-500/12 text-white"
                      : "border-border bg-[#0f1116] text-zinc-300 hover:border-zinc-700"
                  }`}
                >
                  <Lock
                    className={`mt-0.5 h-4 w-4 shrink-0 ${
                      visibility === EventVisibility.PRIVATE
                        ? "text-orange-400"
                        : "text-zinc-400"
                    }`}
                  />
                  <div>
                    <p className="text-sm font-semibold">Private Event</p>
                    <p className="mt-0.5 text-xs text-zinc-400">
                      Hidden from public discovery; members can only join via
                      invitation link.
                    </p>
                  </div>
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="title">Event Name *</Label>
              <Input
                id="title"
                required
                minLength={2}
                placeholder="Summer Rooftop BBQ & Music Night"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="description">Description</Label>
              <Textarea
                id="description"
                placeholder="Share what this event is about, goals, expectations, or special notes..."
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
                label="Upload Cover Photo"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="startDate">Start Date & Time *</Label>
                <Input
                  id="startDate"
                  type="datetime-local"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="endDate">End Date & Time (Optional)</Label>
                <Input
                  id="endDate"
                  type="datetime-local"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="location">Location / Venue</Label>
                <Input
                  id="location"
                  placeholder="Lakeside Pavilion, Austin TX"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="locationUrl">Map / Meeting URL (Optional)</Label>
                <Input
                  id="locationUrl"
                  type="url"
                  placeholder="https://maps.google.com/..."
                  value={locationUrl}
                  onChange={(e) => setLocationUrl(e.target.value)}
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="budget">Planned Budget</Label>
                <Input
                  id="budget"
                  type="number"
                  min="0"
                  step="0.01"
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="currency">Currency</Label>
                <select
                  id="currency"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="flex h-10 w-full rounded-lg border border-input bg-[#0f1116] px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  {CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Step 3: Modular Workspace Selection */}
        <Card className="bg-[#13151b]">
          <CardHeader>
            <CardTitle>3. Workspace Modules</CardTitle>
            <CardDescription>
              Enable only the modules your event needs. You can toggle these at
              any time later in Event Settings.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            {MODULE_DEFINITIONS.map((mod) => {
              const checked =
                mod.required || enabledModules.includes(mod.key);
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
                          <span className="ml-2 text-[11px] font-normal text-zinc-500">
                            (Core)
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
                    disabled={mod.required}
                    onCheckedChange={(val) => toggleModule(mod.key, val)}
                  />
                </div>
              );
            })}
          </CardContent>
        </Card>

        <div className="flex items-center justify-end gap-3">
          <Button type="button" variant="outline" asChild>
            <Link href="/dashboard">Cancel</Link>
          </Button>
          <Button type="submit" size="lg" disabled={submitting}>
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Create Event Workspace
          </Button>
        </div>
      </form>
    </div>
  );
}
