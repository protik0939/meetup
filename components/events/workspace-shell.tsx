"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowLeft,
  LogOut,
  Menu,
  Settings,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { signOut } from "@/lib/auth-client";
import { clearAllOfflineCachesAndQueue } from "@/lib/offline-queue";
import { MODULE_DEFINITIONS } from "@/lib/constants";
import { Badge } from "@/components/ui/badge";
import { UserAvatar } from "@/components/ui/avatar";
import { BrandLogo } from "@/components/shared/brand-logo";
import { DynamicIcon } from "@/components/shared/category-icon";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { PwaInstallButton } from "@/components/pwa/pwa-install-button";
import type { EventRoleType, EventStatus, ModuleKey } from "@/generated/prisma/client";

export interface WorkspaceNavProps {
  event: {
    id: string;
    title: string;
    categoryName: string;
    categoryIcon: string;
    status: EventStatus;
  };
  user: {
    id: string;
    name: string;
    email: string;
    image?: string | null;
  };
  role: EventRoleType;
  enabledModules: ModuleKey[];
  canAccessSettings: boolean;
  unreadAnnouncements: number;
  unreadChatMessages: number;
  children: React.ReactNode;
}

export function WorkspaceShell({
  event,
  user,
  role,
  enabledModules,
  canAccessSettings,
  unreadAnnouncements,
  unreadChatMessages,
  children,
}: WorkspaceNavProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [clearedLocally, setClearedLocally] = React.useState(false);
  const [lastServerUnread, setLastServerUnread] =
    React.useState(unreadChatMessages);

  if (lastServerUnread !== unreadChatMessages) {
    setLastServerUnread(unreadChatMessages);
    setClearedLocally(false);
  }

  const chatUnread = clearedLocally ? 0 : unreadChatMessages;

  React.useEffect(() => {
    const handleChatRead = (ev: Event) => {
      const detail = (ev as CustomEvent<{ eventId?: string }>).detail;
      if (detail?.eventId === event.id) {
        setClearedLocally(true);
      }
    };
    window.addEventListener("meetuplex:chat-read", handleChatRead);
    return () =>
      window.removeEventListener("meetuplex:chat-read", handleChatRead);
  }, [event.id]);

  const enabledSet = new Set(enabledModules);
  const navItems = MODULE_DEFINITIONS.filter(
    (m) => m.required || enabledSet.has(m.key),
  ).map((m) => ({
    key: m.key,
    label: m.label,
    icon: m.icon,
    href: m.slug ? `/events/${event.id}/${m.slug}` : `/events/${event.id}`,
    badge:
      m.key === "ANNOUNCEMENTS" && unreadAnnouncements > 0
        ? unreadAnnouncements
        : m.key === "CHAT" && chatUnread > 0
          ? chatUnread
          : 0,
  }));

  async function handleSignOut() {
    await clearAllOfflineCachesAndQueue();
    await signOut();
    toast.success("Signed out");
    router.push("/login");
    router.refresh();
  }

  function isActive(href: string) {
    if (href === `/events/${event.id}`) {
      return pathname === href;
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between p-4">
      <div className="space-y-5">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <BrandLogo href="/dashboard" size="sm" />
            <div className="hidden items-center gap-1.5 lg:flex">
              <PwaInstallButton compact />
              <NotificationBell align="left" />
            </div>
          </div>

          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 transition-colors hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            All Events
          </Link>
        </div>

        {/* Event Identity Card */}
        <div className="rounded-xl border border-border bg-[#0f1116] p-3.5">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-orange-500/15 text-orange-400">
              <DynamicIcon name={event.categoryIcon} className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-white">
                {event.title}
              </p>
              <p className="truncate text-[11px] text-zinc-400">
                {event.categoryName} • {event.status}
              </p>
            </div>
          </div>
          <div className="mt-2.5 flex items-center justify-between border-t border-border/70 pt-2">
            <span className="text-[11px] text-zinc-500">Your Role</span>
            <Badge
              variant={
                role === "OWNER"
                  ? "default"
                  : role === "ADMIN" || role === "MANAGER"
                    ? "warning"
                    : "secondary"
              }
              className="px-2 py-0 text-[10px]"
            >
              {role}
            </Badge>
          </div>
        </div>

        {/* Dynamic Module Navigation */}
        <nav className="space-y-1">
          <p className="px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            Workspace
          </p>
          {navItems.map((item) => {
            const active = isActive(item.href);
            return (
              <Link
                key={item.key}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition-all ${
                  active
                    ? "bg-primary/15 text-orange-300 border border-orange-500/30"
                    : "text-zinc-400 hover:bg-secondary/70 hover:text-white border border-transparent"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <DynamicIcon
                    name={item.icon}
                    className={`h-4 w-4 ${active ? "text-orange-400" : "text-zinc-400"}`}
                  />
                  {item.label}
                </span>
                {item.badge > 0 && (
                  <span className="rounded-full bg-orange-500 px-2 py-0.5 text-[11px] font-bold text-zinc-950">
                    {item.badge > 99 ? "99+" : item.badge}
                  </span>
                )}
              </Link>
            );
          })}

          {canAccessSettings && (
            <Link
              href={`/events/${event.id}/settings`}
              onClick={() => setMobileOpen(false)}
              className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium transition-all ${
                isActive(`/events/${event.id}/settings`)
                  ? "bg-primary/15 text-orange-300 border border-orange-500/30"
                  : "text-zinc-400 hover:bg-secondary/70 hover:text-white border border-transparent"
              }`}
            >
              <Settings
                className={`h-4 w-4 ${
                  isActive(`/events/${event.id}/settings`)
                    ? "text-orange-400"
                    : "text-zinc-400"
                }`}
              />
              Event Settings
            </Link>
          )}
        </nav>
      </div>

      {/* Bottom Account Bar */}
      <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-[#0f1116] p-2.5">
        <Link
          href="/profile"
          onClick={() => setMobileOpen(false)}
          title="Edit Profile"
          className="flex min-w-0 flex-1 items-center gap-2.5 transition-opacity hover:opacity-85"
        >
          <UserAvatar
            name={user.name}
            email={user.email}
            image={user.image}
            size="sm"
          />
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-zinc-200">
              {user.name}
            </p>
            <p className="truncate text-[11px] text-zinc-500">{user.email}</p>
          </div>
        </Link>
        <button
          type="button"
          onClick={handleSignOut}
          title="Sign out"
          className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-secondary hover:text-red-400 cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#0b0c0f]">
      {/* Desktop Sidebar */}
      <aside className="hidden w-68 shrink-0 border-r border-border bg-[#111319] lg:block">
        <div className="sticky top-0 h-screen overflow-y-auto">
          {sidebarContent}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="fixed inset-y-0 left-0 z-10 w-72 border-r border-border bg-[#111319]">
            <div className="flex justify-end p-2">
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-secondary hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="h-[calc(100vh-44px)] overflow-y-auto">
              {sidebarContent}
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Top Header */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-border bg-[#0b0c0f]/90 px-4 backdrop-blur-md lg:hidden">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg border border-border bg-[#13151b] px-2.5 py-1.5 text-xs font-medium text-zinc-200"
          >
            <Menu className="h-4 w-4 text-orange-400" />
            Menu
          </button>
          <span className="max-w-[160px] truncate text-sm font-semibold text-white">
            {event.title}
          </span>
          <div className="flex items-center gap-1.5">
            <PwaInstallButton compact />
            <NotificationBell align="right" />
            <Badge className="hidden text-[10px] xs:inline-flex">{role}</Badge>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
