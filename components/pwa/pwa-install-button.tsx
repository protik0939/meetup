"use client";

import * as React from "react";
import { Download, Share } from "lucide-react";
import { toast } from "sonner";
import { usePwa } from "@/components/pwa/pwa-provider";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";

export function PwaInstallButton({ compact = false }: { compact?: boolean }) {
  const { isInstalled, isIos, canPromptInstall, promptInstall } = usePwa();
  const [guideOpen, setGuideOpen] = React.useState(false);

  if (isInstalled) return null;

  async function handleClick() {
    const outcome = await promptInstall();
    if (outcome === "accepted") {
      toast.success("Installing Meetuplex app...");
    } else if (outcome === "ios" || outcome === "unavailable") {
      setGuideOpen(true);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        title="Install Meetuplex App"
        aria-label="Install Meetuplex App"
        className={
          compact
            ? "flex h-9 w-9 items-center justify-center rounded-xl border border-orange-500/35 bg-orange-500/12 text-orange-300 transition-colors hover:bg-orange-500/20 hover:text-orange-200 cursor-pointer"
            : "inline-flex h-9 items-center gap-1.5 rounded-xl border border-orange-500/35 bg-orange-500/12 px-3 text-xs font-medium text-orange-300 transition-colors hover:bg-orange-500/20 hover:text-orange-200 cursor-pointer"
        }
      >
        <Download className="h-4 w-4 shrink-0" />
        {!compact && <span className="hidden md:inline">Install App</span>}
      </button>

      <Modal
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        title="Install Meetuplex App"
        description="Use Meetuplex like a native app with full offline access and push notifications."
      >
        <div className="space-y-4 text-sm text-zinc-300">
          {isIos ? (
            <ol className="list-decimal space-y-2 pl-5 text-xs leading-relaxed text-zinc-300">
              <li>
                Tap the <Share className="mx-0.5 inline h-3.5 w-3.5 text-orange-400" />{" "}
                <strong>Share</strong> button in Safari&apos;s toolbar.
              </li>
              <li>
                Scroll down and tap <strong>Add to Home Screen</strong>.
              </li>
              <li>
                Tap <strong>Add</strong> in the top-right corner to install{" "}
                <strong>Meetuplex</strong>.
              </li>
            </ol>
          ) : canPromptInstall ? (
            <p className="text-xs text-zinc-400">
              Click the button below to install Meetuplex directly on your device.
            </p>
          ) : (
            <ol className="list-decimal space-y-2 pl-5 text-xs leading-relaxed text-zinc-300">
              <li>
                Open your browser menu (<strong>⋮</strong> in Chrome / Edge) or
                look for the install icon in the address bar.
              </li>
              <li>
                Select <strong>Install Meetuplex</strong> or{" "}
                <strong>Add to Home Screen</strong>.
              </li>
              <li>
                Once installed, Meetuplex opens in full-screen app mode and caches
                pages for offline usage.
              </li>
            </ol>
          )}

          <div className="flex justify-end pt-2">
            <Button size="sm" onClick={() => setGuideOpen(false)}>
              Got it
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
