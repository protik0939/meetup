"use client";

import * as React from "react";

const SPLASH_SESSION_KEY = "meetuplex:pwa-splash-shown";

export function PwaSplashScreen() {
  const [phase, setPhase] = React.useState<"visible" | "fading" | "hidden">(
    "visible",
  );
  const containerRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const isStandaloneMedia =
      window.matchMedia("(display-mode: standalone)").matches ||
      window.matchMedia("(display-mode: fullscreen)").matches ||
      window.matchMedia("(display-mode: minimal-ui)").matches;
    const isIosStandalone = Boolean(
      (window.navigator as Navigator & { standalone?: boolean }).standalone,
    );

    let fadeTimer: ReturnType<typeof setTimeout> | null = null;
    let hideTimer: ReturnType<typeof setTimeout> | null = null;

    if (!isStandaloneMedia && !isIosStandalone) {
      hideTimer = setTimeout(() => setPhase("hidden"), 0);
      return () => {
        if (hideTimer) clearTimeout(hideTimer);
      };
    }

    if (isIosStandalone && containerRef.current) {
      containerRef.current.dataset.iosStandalone = "true";
    }

    // Only animate once per PWA app launch session
    try {
      if (sessionStorage.getItem(SPLASH_SESSION_KEY) === "1") {
        hideTimer = setTimeout(() => setPhase("hidden"), 0);
        return () => {
          if (hideTimer) clearTimeout(hideTimer);
        };
      }
      sessionStorage.setItem(SPLASH_SESSION_KEY, "1");
    } catch {
      // ignore storage errors
    }

    const startFadeOut = () => {
      if (fadeTimer) clearTimeout(fadeTimer);
      fadeTimer = setTimeout(() => {
        setPhase("fading");
        hideTimer = setTimeout(() => {
          setPhase("hidden");
        }, 380);
      }, 650);
    };

    if (document.readyState === "complete") {
      startFadeOut();
    } else {
      window.addEventListener("load", startFadeOut, { once: true });
      // Safety fallback in case load takes too long on slow offline/3G networks
      fadeTimer = setTimeout(() => {
        setPhase("fading");
        hideTimer = setTimeout(() => setPhase("hidden"), 380);
      }, 2200);
    }

    return () => {
      window.removeEventListener("load", startFadeOut);
      if (fadeTimer) clearTimeout(fadeTimer);
      if (hideTimer) clearTimeout(hideTimer);
    };
  }, []);

  if (phase === "hidden") return null;

  return (
    <div
      ref={containerRef}
      role="status"
      aria-label="Loading Meetuplex"
      className={`pwa-launch-splash fixed inset-0 z-[100] flex-col items-center justify-center bg-[#0b0c0f] px-6 transition-all duration-300 ease-out ${
        phase === "fading"
          ? "pointer-events-none scale-[1.02] opacity-0"
          : "opacity-100"
      }`}
    >
      {/* Ambient Orange Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute h-64 w-64 rounded-full bg-orange-500/15 blur-3xl"
      />

      {/* Logo + Spinning Accent Ring */}
      <div className="relative flex h-28 w-28 items-center justify-center">
        <div
          aria-hidden="true"
          className="pwa-splash-ring absolute inset-0 rounded-full border-2 border-orange-500/15 border-t-orange-500 border-r-orange-400/70"
        />
        <div className="flex h-22 w-22 items-center justify-center rounded-3xl border border-orange-500/25 bg-[#13151b] shadow-2xl shadow-orange-500/10">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/Logo.png"
            alt="Meetuplex"
            className="h-13 w-13 object-contain"
          />
        </div>
      </div>

      {/* Brand Wordmark */}
      <h1 className="mt-6 text-2xl font-bold tracking-tight text-white">
        Meet<span className="text-orange-400">uplex</span>
      </h1>
      <p className="mt-1 text-xs text-zinc-400">
        Universal Event Management
      </p>

      {/* Indeterminate Orange Loading Bar */}
      <div className="mt-7 h-1.5 w-44 overflow-hidden rounded-full bg-zinc-800/90">
        <div className="pwa-splash-bar-indicator h-full w-1/2 rounded-full bg-gradient-to-r from-orange-500/40 via-orange-400 to-orange-500" />
      </div>

      {/* Animated Dots + Status Text */}
      <div className="mt-3.5 flex items-center gap-2 text-[11px] font-medium text-zinc-400">
        <span className="inline-flex items-center gap-1" aria-hidden="true">
          <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-orange-400 [animation-delay:0ms]" />
          <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-orange-400 [animation-delay:150ms]" />
          <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-orange-400 [animation-delay:300ms]" />
        </span>
        <span>Starting app...</span>
      </div>
    </div>
  );
}
