"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangle, LayoutDashboard, RefreshCw } from "lucide-react";
import { BrandLogo } from "@/components/shared/brand-logo";
import { Button } from "@/components/ui/button";

export default function GlobalRouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  React.useEffect(() => {
    console.error("[Meetuplex Route Error]", error);
  }, [error]);

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#0b0c0f] px-4 py-12 text-zinc-100">
      {/* Subtle Ambient Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/3 h-80 w-80 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-500/10 blur-3xl"
      />

      <div className="relative z-10 flex w-full max-w-md flex-col items-center">
        <div className="mb-8">
          <BrandLogo href="/" size="md" />
        </div>

        <div className="w-full rounded-3xl border border-border bg-[#13151b] p-7 text-center shadow-2xl sm:p-9">
          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-red-500/25 bg-red-500/12 text-red-400">
            <AlertTriangle className="h-8 w-8" />
          </div>

          <span className="inline-flex items-center rounded-full border border-red-500/30 bg-red-500/10 px-3 py-0.5 text-xs font-semibold tracking-wider text-red-300">
            SOMETHING WENT WRONG
          </span>

          <h1 className="mt-4 text-2xl font-bold tracking-tight text-white">
            Unexpected application error
          </h1>

          <p className="mt-2.5 text-sm leading-relaxed text-zinc-400">
            We ran into a hiccup loading this view. You can retry immediately or
            head back to your dashboard.
          </p>

          {error.digest && (
            <div className="mt-4 rounded-xl border border-border bg-[#0f1116] px-3 py-2 text-[11px] font-mono text-zinc-400">
              Error Reference: <span className="text-zinc-200">{error.digest}</span>
            </div>
          )}

          <div className="mt-7 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
            <Button
              type="button"
              onClick={() => reset()}
              className="w-full sm:w-auto"
            >
              <RefreshCw className="h-4 w-4" />
              Try Again
            </Button>
            <Button variant="outline" asChild className="w-full sm:w-auto">
              <Link href="/dashboard">
                <LayoutDashboard className="h-4 w-4" />
                Go to Dashboard
              </Link>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
