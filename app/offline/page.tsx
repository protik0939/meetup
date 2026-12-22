"use client";

import Link from "next/link";
import { RefreshCw, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BrandLogo } from "@/components/shared/brand-logo";

export default function OfflinePage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#0b0c0f] px-4 py-12 text-center">
      <BrandLogo href="/" size="lg" className="mb-8" />

      <div className="w-full max-w-md rounded-3xl border border-border bg-[#13151b] p-8 shadow-xl">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-orange-500/30 bg-orange-500/15 text-orange-400">
          <WifiOff className="h-7 w-7" />
        </div>
        <h1 className="text-xl font-bold text-white">You&apos;re Offline</h1>
        <p className="mt-2 text-sm leading-relaxed text-zinc-400">
          This page hasn&apos;t been cached on your device yet. Any pages
          you&apos;ve visited remain available offline, and any changes you make
          will sync automatically once you&apos;re back online.
        </p>

        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
          <Button onClick={() => window.location.reload()}>
            <RefreshCw className="h-4 w-4" />
            Try Again
          </Button>
          <Button variant="outline" asChild>
            <Link href="/dashboard">Open Cached Dashboard</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
