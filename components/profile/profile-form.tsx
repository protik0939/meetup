"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Droplets,
  Loader2,
  Lock,
  MapPin,
  Phone,
  Save,
  User as UserIcon,
} from "lucide-react";
import { toast } from "sonner";
import { updateProfileAction } from "@/lib/actions/profile";
import { runOfflineCapableAction } from "@/lib/offline-queue";
import { BLOOD_GROUPS } from "@/lib/validators";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
import { UserAvatar } from "@/components/ui/avatar";
import { ImageUpload } from "@/components/shared/image-upload";

export interface ProfileData {
  id: string;
  name: string;
  email: string;
  image: string;
  imagePublicId: string;
  phone: string;
  dateOfBirth: string;
  bloodGroup: string;
  presentAddress: string;
  permanentAddress: string;
  emergencyContact: string;
  bio: string;
  role: string;
  updatedAt?: string;
}

export function ProfileForm({ profile }: { profile: ProfileData }) {
  const router = useRouter();
  const [name, setName] = React.useState(profile.name);
  const [phone, setPhone] = React.useState(profile.phone);
  const [dateOfBirth, setDateOfBirth] = React.useState(profile.dateOfBirth);
  const [bloodGroup, setBloodGroup] = React.useState(profile.bloodGroup);
  const [presentAddress, setPresentAddress] = React.useState(
    profile.presentAddress,
  );
  const [permanentAddress, setPermanentAddress] = React.useState(
    profile.permanentAddress,
  );
  const [emergencyContact, setEmergencyContact] = React.useState(
    profile.emergencyContact,
  );
  const [bio, setBio] = React.useState(profile.bio);
  const [image, setImage] = React.useState(profile.image);
  const [imagePublicId, setImagePublicId] = React.useState(
    profile.imagePublicId,
  );
  const [saving, setSaving] = React.useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const payload = {
      name,
      phone,
      dateOfBirth,
      bloodGroup,
      presentAddress,
      permanentAddress,
      emergencyContact,
      bio,
      image,
      imagePublicId,
    };
    try {
      const res = await runOfflineCapableAction({
        onlineAction: () => updateProfileAction(payload),
        offline: {
          type: "profile.update",
          payload,
          label: "Update user profile",
          baseUpdatedAt: profile.updatedAt,
        },
      });

      if (!res.ok) {
        toast.error(res.error);
        return;
      }

      toast.success(
        res.queuedOffline
          ? "Profile saved offline — will sync when back online."
          : "Profile updated successfully!",
      );
      if (!res.queuedOffline) router.refresh();
    } catch {
      toast.error("Failed to save profile.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-8 sm:px-6">
      <div>
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 transition-colors hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Dashboard
        </Link>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl">
          My Profile
        </h1>
        <p className="mt-1 text-sm text-zinc-400">
          Manage your personal details, profile photo, blood group, and
          addresses across all Meetuplex events.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Profile Picture & Identity Card */}
        <Card className="bg-[#13151b]">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <UserIcon className="h-4 w-4 text-orange-400" />
              Profile Picture & Account
            </CardTitle>
            <CardDescription>
              Upload a profile picture or paste an image URL. Your signup email
              is permanent and cannot be modified.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
              <UserAvatar
                name={name}
                email={profile.email}
                image={image || null}
                size="lg"
                className="h-20 w-20 text-xl"
              />
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-lg font-semibold text-white">
                    {name || "Unnamed User"}
                  </p>
                  {profile.role === "SUPER_ADMIN" && (
                    <Badge>SUPER ADMIN</Badge>
                  )}
                  {bloodGroup && (
                    <Badge variant="destructive">
                      <Droplets className="h-3 w-3" />
                      {bloodGroup}
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-zinc-400">{profile.email}</p>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Update Profile Picture</Label>
              <ImageUpload
                value={image}
                onChange={(url, pubId) => {
                  setImage(url);
                  setImagePublicId(pubId ?? "");
                }}
                purpose="avatar"
                label="Upload Profile Picture"
              />
            </div>
          </CardContent>
        </Card>

        {/* Personal Information */}
        <Card className="bg-[#13151b]">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Phone className="h-4 w-4 text-orange-400" />
              Personal Information
            </CardTitle>
            <CardDescription>
              Contact number, date of birth, blood group, and emergency contact.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="name">Full Name *</Label>
                <Input
                  id="name"
                  required
                  minLength={2}
                  maxLength={100}
                  placeholder="Alex Rivera"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="email" className="flex items-center gap-1.5">
                  Email Address
                  <Lock className="h-3 w-3 text-zinc-500" />
                </Label>
                <Input
                  id="email"
                  type="email"
                  value={profile.email}
                  disabled
                  readOnly
                  className="cursor-not-allowed opacity-70"
                />
                <p className="text-[11px] text-zinc-500">
                  Auto-added during signup and cannot be edited.
                </p>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="phone">Phone Number</Label>
                <Input
                  id="phone"
                  type="tel"
                  placeholder="+1 555 012 3456"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="dob">Date of Birth</Label>
                <Input
                  id="dob"
                  type="date"
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="bloodGroup">Blood Group</Label>
                <select
                  id="bloodGroup"
                  value={bloodGroup}
                  onChange={(e) => setBloodGroup(e.target.value)}
                  className="flex h-10 w-full rounded-lg border border-input bg-[#0f1116] px-3 text-sm text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <option value="">Select blood group</option>
                  {BLOOD_GROUPS.map((bg) => (
                    <option key={bg} value={bg}>
                      {bg}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="emergencyContact">
                Emergency Contact (Optional)
              </Label>
              <Input
                id="emergencyContact"
                placeholder="Name & phone number (useful for tours & group trips)"
                value={emergencyContact}
                onChange={(e) => setEmergencyContact(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="bio">Short Bio / Notes (Optional)</Label>
              <Textarea
                id="bio"
                placeholder="Dietary preferences, interests, or a brief intro..."
                value={bio}
                onChange={(e) => setBio(e.target.value)}
              />
            </div>
          </CardContent>
        </Card>

        {/* Address Information */}
        <Card className="bg-[#13151b]">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <MapPin className="h-4 w-4 text-orange-400" />
              Addresses
            </CardTitle>
            <CardDescription>
              Keep your present and permanent addresses up to date.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="presentAddress">Present Address</Label>
              <Textarea
                id="presentAddress"
                placeholder="House/Apt, Street, City, State, Postal Code"
                value={presentAddress}
                onChange={(e) => setPresentAddress(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor="permanentAddress">Permanent Address</Label>
                <button
                  type="button"
                  onClick={() => setPermanentAddress(presentAddress)}
                  className="text-xs font-medium text-orange-400 hover:underline cursor-pointer"
                >
                  Copy from Present Address
                </button>
              </div>
              <Textarea
                id="permanentAddress"
                placeholder="House/Apt, Street, City, State, Postal Code"
                value={permanentAddress}
                onChange={(e) => setPermanentAddress(e.target.value)}
              />
            </div>
          </CardContent>
        </Card>

        <div className="flex flex-col-reverse justify-end gap-3 sm:flex-row">
          <Button type="button" variant="outline" asChild>
            <Link href="/dashboard">Cancel</Link>
          </Button>
          <Button type="submit" size="lg" disabled={saving}>
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            Save Profile
          </Button>
        </div>
      </form>
    </div>
  );
}
