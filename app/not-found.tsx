import Link from "next/link";
import { ArrowLeft, Compass, Home, LayoutDashboard } from "lucide-react";
import { BrandLogo } from "@/components/shared/brand-logo";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#0b0c0f] px-4 py-12 text-zinc-100">
      {/* Subtle Ambient Orange Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/3 h-80 w-80 -translate-x-1/2 -translate-y-1/2 rounded-full bg-orange-500/12 blur-3xl"
      />

      <div className="relative z-10 flex w-full max-w-md flex-col items-center">
        <div className="mb-8">
          <BrandLogo href="/" size="md" />
        </div>

        <div className="w-full rounded-3xl border border-border bg-[#13151b] p-7 text-center shadow-2xl sm:p-9">
          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-orange-500/25 bg-orange-500/12 text-orange-400">
            <Compass className="h-8 w-8" />
          </div>

          <span className="inline-flex items-center rounded-full border border-orange-500/30 bg-orange-500/10 px-3 py-0.5 text-xs font-semibold tracking-wider text-orange-300">
            ERROR 404
          </span>

          <h1 className="mt-4 text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Page not found
          </h1>

          <p className="mt-2.5 text-sm leading-relaxed text-zinc-400">
            The event, workspace, or page you&apos;re looking for doesn&apos;t
            exist, has been removed, or the link may be outdated.
          </p>

          <div className="mt-7 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
            <Button asChild className="w-full sm:w-auto">
              <Link href="/dashboard">
                <LayoutDashboard className="h-4 w-4" />
                Go to Dashboard
              </Link>
            </Button>
            <Button variant="outline" asChild className="w-full sm:w-auto">
              <Link href="/">
                <Home className="h-4 w-4" />
                Back to Home
              </Link>
            </Button>
          </div>
        </div>

        <Link
          href="/dashboard"
          className="mt-6 inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 transition-colors hover:text-zinc-300"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Return to your events
        </Link>
      </div>
    </div>
  );
}
