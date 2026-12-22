"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2, Loader2, Mail, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { authClient, signOut } from "@/lib/auth-client";
import { clearAllOfflineCachesAndQueue } from "@/lib/offline-queue";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BrandLogo } from "@/components/shared/brand-logo";

export function VerifyEmailCard({
  initialEmail = "",
  nextUrl = "/dashboard",
  isSignedIn = false,
}: {
  initialEmail?: string;
  nextUrl?: string;
  isSignedIn?: boolean;
}) {
  const router = useRouter();
  const [email, setEmail] = React.useState(initialEmail);
  const [sending, setSending] = React.useState(false);
  const [cooldown, setCooldown] = React.useState(0);
  const [resent, setResent] = React.useState(false);

  const safeNext = nextUrl.startsWith("/") ? nextUrl : "/dashboard";

  React.useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  async function handleResend(e: React.FormEvent) {
    e.preventDefault();
    const targetEmail = email.trim();
    if (!targetEmail) {
      toast.error("Enter your email address to resend the verification link.");
      return;
    }

    setSending(true);
    try {
      const res = await authClient.sendVerificationEmail({
        email: targetEmail,
        callbackURL: safeNext,
      });

      if (res.error) {
        toast.error(
          res.error.message ?? "Could not send verification email right now.",
        );
        return;
      }

      setResent(true);
      setCooldown(30);
      toast.success("Verification email sent! Please check your inbox.");
    } catch {
      toast.error("Network error while sending verification email.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#0b0c0f] px-4 py-12">
      <BrandLogo href="/" size="lg" className="mb-8" />

      <Card className="w-full max-w-md border-border/80 bg-[#13151b]">
        <CardHeader className="space-y-2 text-center">
          <div className="mx-auto mb-1 flex h-12 w-12 items-center justify-center rounded-2xl border border-orange-500/30 bg-orange-500/15 text-orange-400">
            <Mail className="h-6 w-6" />
          </div>
          <CardTitle className="text-xl">Verify your email address</CardTitle>
          <CardDescription>
            We sent a verification link to your inbox. You must verify your
            email before accessing Meetuplex.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-5">
          {email && (
            <div className="rounded-xl border border-border bg-[#0f1116] p-3.5 text-center">
              <p className="text-xs text-zinc-400">Verification link sent to</p>
              <p className="mt-0.5 break-all text-sm font-semibold text-orange-300">
                {email}
              </p>
            </div>
          )}

          {resent && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              A fresh verification link has been sent. Check your inbox or spam
              folder.
            </div>
          )}

          <form onSubmit={handleResend} className="space-y-3">
            {!initialEmail && (
              <div className="space-y-1.5">
                <Label htmlFor="verify-email">Email Address</Label>
                <Input
                  id="verify-email"
                  type="email"
                  required
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
            )}

            <Button
              type="submit"
              variant="secondary"
              className="w-full"
              disabled={sending || cooldown > 0}
            >
              {sending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              {cooldown > 0
                ? `Resend available in ${cooldown}s`
                : "Resend Verification Email"}
            </Button>
          </form>

          <div className="flex flex-col items-center gap-2 border-t border-border pt-4 text-xs text-zinc-400">
            <Link
              href={`/login${safeNext !== "/dashboard" ? `?next=${encodeURIComponent(safeNext)}` : ""}`}
              className="inline-flex items-center gap-1.5 font-medium text-orange-400 hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Already verified? Back to Sign In
            </Link>

            {isSignedIn && (
              <button
                type="button"
                onClick={async () => {
                  await clearAllOfflineCachesAndQueue();
                  await signOut();
                  router.push("/login");
                  router.refresh();
                }}
                className="text-zinc-500 hover:text-zinc-300 cursor-pointer"
              >
                Sign out and use a different account
              </button>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
