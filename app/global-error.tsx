"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangle, Home, RefreshCw } from "lucide-react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  React.useEffect(() => {
    console.error("[Meetuplex Global Error]", error);
  }, [error]);

  return (
    <html lang="en" className="dark h-full antialiased">
      <body className="flex min-h-screen flex-col items-center justify-center bg-[#0b0c0f] px-4 py-12 font-sans text-zinc-100">
        <div className="flex w-full max-w-md flex-col items-center">
          <div className="mb-8 flex items-center gap-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/Logo.png"
              alt="Meetuplex"
              className="h-9 w-9 object-contain"
            />
            <span className="text-xl font-bold tracking-tight text-white">
              Meet<span className="text-orange-400">uplex</span>
            </span>
          </div>

          <div className="w-full rounded-3xl border border-[#242731] bg-[#13151b] p-7 text-center shadow-2xl sm:p-9">
            <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-red-500/25 bg-red-500/12 text-red-400">
              <AlertTriangle className="h-8 w-8" />
            </div>

            <span className="inline-flex items-center rounded-full border border-red-500/30 bg-red-500/10 px-3 py-0.5 text-xs font-semibold tracking-wider text-red-300">
              APPLICATION ERROR
            </span>

            <h1 className="mt-4 text-2xl font-bold tracking-tight text-white">
              Something went wrong
            </h1>

            <p className="mt-2.5 text-sm leading-relaxed text-zinc-400">
              A critical error occurred while rendering the app. Please retry or
              reload to recover your session.
            </p>

            {error.digest && (
              <div className="mt-4 rounded-xl border border-[#242731] bg-[#0f1116] px-3 py-2 font-mono text-[11px] text-zinc-400">
                Error Reference:{" "}
                <span className="text-zinc-200">{error.digest}</span>
              </div>
            )}

            <div className="mt-7 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
              <button
                type="button"
                onClick={() => reset()}
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-orange-500 px-4 text-sm font-semibold text-zinc-950 transition-colors hover:bg-orange-400 cursor-pointer sm:w-auto"
              >
                <RefreshCw className="h-4 w-4" />
                Try Again
              </button>
              <Link
                href="/dashboard"
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-[#242731] bg-[#191c24] px-4 text-sm font-medium text-zinc-200 transition-colors hover:bg-[#222631] sm:w-auto"
              >
                <Home className="h-4 w-4" />
                Return to Dashboard
              </Link>
            </div>
          </div>
        </div>
      </body>
    </html>
  );
}
