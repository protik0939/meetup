import { Suspense } from "react";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/permissions";
import { TopNavbar } from "@/components/shared/top-navbar";
import {
  ProfileForm,
  type ProfileData,
} from "@/components/profile/profile-form";

async function ProfilePageContent() {
  const session = await requireSession("/login?next=/profile");
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
  });

  if (!user) return null;

  const profileData: ProfileData = {
    id: user.id,
    name: user.name,
    email: user.email,
    image: user.image ?? "",
    imagePublicId: user.imagePublicId ?? "",
    phone: user.phone ?? "",
    dateOfBirth: user.dateOfBirth
      ? user.dateOfBirth.toISOString().slice(0, 10)
      : "",
    bloodGroup: user.bloodGroup ?? "",
    presentAddress: user.presentAddress ?? "",
    permanentAddress: user.permanentAddress ?? "",
    emergencyContact: user.emergencyContact ?? "",
    bio: user.bio ?? "",
    role: user.role,
    updatedAt: user.updatedAt.toISOString(),
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#0b0c0f]">
      <TopNavbar
        user={{
          id: user.id,
          name: user.name,
          email: user.email,
          image: user.image,
          role: user.role,
        }}
      />
      <main className="flex-1">
        <ProfileForm profile={profileData} />
      </main>
    </div>
  );
}

export default function ProfilePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#0b0c0f] text-sm text-zinc-400">
          Loading profile...
        </div>
      }
    >
      <ProfilePageContent />
    </Suspense>
  );
}
