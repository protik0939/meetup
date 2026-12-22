"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOut, Plus } from "lucide-react";
import { toast } from "sonner";
import { signOut } from "@/lib/auth-client";
import { clearAllOfflineCachesAndQueue } from "@/lib/offline-queue";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/ui/avatar";
import { BrandLogo } from "@/components/shared/brand-logo";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { PwaInstallButton } from "@/components/pwa/pwa-install-button";

export function TopNavbar({
  user,
}: {
  user: {
    id: string;
    name: string;
    email: string;
    image?: string | null;
    role?: string | null;
  };
}) {
  const router = useRouter();

  async function handleSignOut() {
    await clearAllOfflineCachesAndQueue();
    await signOut();
    toast.success("Signed out");
    router.push("/login");
    router.refresh();
  }

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-[#0b0c0f]/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-6">
          <BrandLogo href="/dashboard" size="md" />

          <nav className="hidden items-center gap-1 sm:flex">
            <Link
              href="/dashboard"
              className="rounded-lg px-3 py-1.5 text-sm font-medium text-zinc-300 transition-colors hover:bg-secondary hover:text-white"
            >
              Personal Dashboard
            </Link>
            <Link
              href="/profile"
              className="rounded-lg px-3 py-1.5 text-sm font-medium text-zinc-300 transition-colors hover:bg-secondary hover:text-white"
            >
              My Profile
            </Link>
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <Button size="sm" asChild>
            <Link href="/events/new">
              <Plus className="h-4 w-4" />
              <span className="hidden sm:inline">Create Event</span>
              <span className="sm:hidden">New</span>
            </Link>
          </Button>

          <PwaInstallButton compact />
          <NotificationBell align="right" />

          <div className="flex items-center gap-2 rounded-full border border-border bg-[#13151b] py-1 pl-1.5 pr-2.5">
            <Link
              href="/profile"
              title="Edit Profile"
              className="flex items-center gap-2 transition-opacity hover:opacity-85"
            >
              <UserAvatar
                name={user.name}
                email={user.email}
                image={user.image}
                size="sm"
              />
              <span className="hidden max-w-[130px] truncate text-xs font-medium text-zinc-200 md:inline">
                {user.name}
              </span>
            </Link>
            {user.role === "SUPER_ADMIN" && (
              <Badge className="hidden px-2 py-0 text-[10px] sm:inline-flex">
                SUPER ADMIN
              </Badge>
            )}
            <button
              type="button"
              onClick={handleSignOut}
              title="Sign out"
              className="ml-0.5 rounded-md p-1 text-zinc-400 transition-colors hover:bg-secondary hover:text-red-400 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
