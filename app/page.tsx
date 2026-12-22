import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  Briefcase,
  Cake,
  CheckSquare,
  Compass,
  Flame,
  Heart,
  Layers,
  Megaphone,
  Music,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Trees,
  Trophy,
  Users,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { BrandLogo } from "@/components/shared/brand-logo";
import { PwaInstallButton } from "@/components/pwa/pwa-install-button";

const EVENT_TYPES = [
  { name: "BBQ Parties", icon: Flame },
  { name: "Birthdays", icon: Cake },
  { name: "Weddings", icon: Heart },
  { name: "Picnics", icon: Trees },
  { name: "Tours & Trips", icon: Compass },
  { name: "Reunions", icon: Users },
  { name: "Corporate", icon: Briefcase },
  { name: "Sports", icon: Trophy },
  { name: "Concerts", icon: Music },
  { name: "Custom Types", icon: Sparkles },
];

const PLATFORM_FEATURES = [
  {
    title: "Modular Workspaces",
    description:
      "Toggle Finance, Tasks, Shopping Lists, Polls, and Announcements per event. Add custom fields for menus, itineraries, or venues.",
    icon: Layers,
  },
  {
    title: "Granular Role Permissions",
    description:
      "Promote co-hosts to Admins or assign Managers strictly to specific modules like Finance or Shopping—enforced server-side.",
    icon: ShieldCheck,
  },
  {
    title: "Transparent Group Finance",
    description:
      "Collect contributions with receipt uploads, verify payments, track expenses, and compute automatic per-member cost splits.",
    icon: Wallet,
  },
  {
    title: "Tasks & Shopping Coordination",
    description:
      "Assign tasks with priorities and deadlines alongside collaborative shopping lists with estimated vs. actual spend.",
    icon: ShoppingBag,
  },
  {
    title: "Live Polls & Announcements",
    description:
      "Run single or multi-choice group polls with deadlines, pin urgent notices, and track read status across attendees.",
    icon: BarChart3,
  },
  {
    title: "Smart Invitation Links",
    description:
      "Generate shareable invite links with expiration windows, usage caps, pre-assigned roles, and full inviter attribution.",
    icon: Megaphone,
  },
];

export default function LandingPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#0b0c0f]">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 border-b border-border/70 bg-[#0b0c0f]/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <BrandLogo href="/" size="md" />

          <div className="flex items-center gap-2.5">
            <PwaInstallButton />
            <Button variant="ghost" size="sm" asChild>
              <Link href="/login">Sign In</Link>
            </Button>
            <Button size="sm" asChild>
              <Link href="/register">
                Get Started
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main className="flex-1">
        <section className="relative overflow-hidden py-20 sm:py-28">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(249,115,22,0.16),transparent_60%)]" />
          <div className="mx-auto max-w-6xl px-4 text-center sm:px-6 lg:px-8">
            <Badge className="mb-6 px-3.5 py-1 text-xs">
              <Sparkles className="h-3.5 w-3.5 text-orange-400" />
              Universal Multi-User Event Operating System
            </Badge>

            <h1 className="mx-auto max-w-4xl text-4xl font-bold tracking-tight text-white sm:text-6xl lg:leading-[1.1]">
              One workspace to plan, fund, and run{" "}
              <span className="bg-gradient-to-r from-orange-400 via-amber-300 to-orange-500 bg-clip-text text-transparent">
                any event together
              </span>
            </h1>

            <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-zinc-400 sm:text-lg">
              From weekend BBQs and mountain trips to weddings and corporate
              offsites—enable only the modules you need, invite your crew, split
              expenses fairly, and keep every detail organized.
            </p>

            <div className="mt-9 flex flex-wrap items-center justify-center gap-4">
              <Button size="lg" asChild>
                <Link href="/register">
                  Create Your First Event
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button size="lg" variant="outline" asChild>
                <Link href="/dashboard">Open Dashboard</Link>
              </Button>
            </div>

            {/* Event Type Pills */}
            <div className="mx-auto mt-14 max-w-4xl">
              <p className="mb-4 text-xs font-medium uppercase tracking-widest text-zinc-500">
                Built for every gathering — plus custom event types
              </p>
              <div className="flex flex-wrap justify-center gap-2.5">
                {EVENT_TYPES.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.name}
                      className="inline-flex items-center gap-2 rounded-full border border-border bg-[#13151b] px-3.5 py-1.5 text-xs font-medium text-zinc-300"
                    >
                      <Icon className="h-3.5 w-3.5 text-orange-400" />
                      {item.name}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Feature Grid */}
        <section className="border-t border-border/60 bg-[#0e1015] py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-2xl text-center">
              <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Composable modules. Strict permissions.
              </h2>
              <p className="mt-3 text-sm text-zinc-400 sm:text-base">
                Every event gets its own isolated workspace with dynamic
                navigation tailored to its category.
              </p>
            </div>

            <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {PLATFORM_FEATURES.map((feat) => {
                const Icon = feat.icon;
                return (
                  <div
                    key={feat.title}
                    className="group rounded-2xl border border-border bg-card p-6 transition-all hover:border-orange-500/40"
                  >
                    <div className="mb-4 inline-flex h-10 w-10 items-center justify-center rounded-xl border border-orange-500/25 bg-orange-500/10 text-orange-400">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="text-base font-semibold text-white">
                      {feat.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-zinc-400">
                      {feat.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Bottom CTA */}
        <section className="border-t border-border/60 py-16">
          <div className="mx-auto max-w-4xl px-4 text-center sm:px-6">
            <div className="rounded-3xl border border-orange-500/25 bg-gradient-to-br from-[#171412] via-[#13151a] to-[#13151a] p-8 sm:p-12">
              <CheckSquare className="mx-auto mb-4 h-8 w-8 text-orange-400" />
              <h2 className="text-2xl font-bold text-white sm:text-3xl">
                Ready to organize your next event?
              </h2>
              <p className="mx-auto mt-3 max-w-xl text-sm text-zinc-400">
                Create an account in seconds, launch unlimited events, or join an
                existing team through an invitation link.
              </p>
              <div className="mt-7 flex justify-center gap-3">
                <Button size="lg" asChild>
                  <Link href="/register">
                    Launch Workspace
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border/60 py-6 text-center text-xs text-zinc-500">
        Meetuplex Universal Event Management Platform
      </footer>
    </div>
  );
}
