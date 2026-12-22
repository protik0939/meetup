"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { signIn, signUp } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BrandLogo } from "@/components/shared/brand-logo";

export function AuthForm({
  mode,
  nextUrl = "/dashboard",
  prefillEmail = "",
}: {
  mode: "login" | "register";
  nextUrl?: string;
  prefillEmail?: string;
}) {
  const router = useRouter();
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState(prefillEmail);
  const [password, setPassword] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [unverifiedEmail, setUnverifiedEmail] = React.useState<string | null>(
    null,
  );

  const safeNext = nextUrl.startsWith("/") ? nextUrl : "/dashboard";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setUnverifiedEmail(null);
    try {
      if (mode === "register") {
        const res = await signUp.email({
          name: name.trim(),
          email: email.trim(),
          password,
          callbackURL: safeNext,
        });
        if (res.error) {
          toast.error(res.error.message ?? "Registration failed");
          return;
        }
        toast.success(
          "Account created! Check your email for the verification link.",
        );
        router.push(
          `/verify-email?email=${encodeURIComponent(email.trim())}&next=${encodeURIComponent(safeNext)}`,
        );
        router.refresh();
        return;
      } else {
        const res = await signIn.email({
          email: email.trim(),
          password,
          callbackURL: safeNext,
        });
        if (res.error) {
          const msg = (res.error.message ?? "").toLowerCase();
          const code = (res.error.code ?? "").toUpperCase();
          if (
            code === "EMAIL_NOT_VERIFIED" ||
            res.error.status === 403 ||
            msg.includes("verify") ||
            msg.includes("verified")
          ) {
            setUnverifiedEmail(email.trim());
            toast.error(
              "Please verify your email first. We sent a verification link to your inbox.",
            );
            return;
          }
          toast.error(res.error.message ?? "Invalid email or password");
          return;
        }
        toast.success("Welcome back!");
      }
      router.push(safeNext);
      router.refresh();
    } catch {
      toast.error("Authentication request failed. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#0b0c0f] px-4 py-12">
      <BrandLogo href="/" size="lg" className="mb-8" />

      <Card className="w-full max-w-md border-border/80 bg-[#13151b]">
        <CardHeader className="space-y-1.5">
          <CardTitle className="text-xl">
            {mode === "login" ? "Sign in to your account" : "Create your Meetuplex account"}
          </CardTitle>
          <CardDescription>
            {mode === "login"
              ? "Access your personal dashboard and collaborative event workspaces."
              : "Create unlimited events or join invited workspaces under one account."}
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "register" && (
              <div className="space-y-1.5">
                <Label htmlFor="name">Full Name</Label>
                <Input
                  id="name"
                  required
                  minLength={2}
                  placeholder="Alex Rivera"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="email">Email Address</Label>
              <Input
                id="email"
                type="email"
                required
                placeholder="alex@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                required
                minLength={8}
                placeholder="At least 8 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            {unverifiedEmail && (
              <div className="space-y-2 rounded-xl border border-orange-500/35 bg-orange-500/10 p-3.5 text-xs text-orange-200">
                <p className="font-semibold text-orange-300">
                  Email verification required
                </p>
                <p className="text-zinc-300">
                  Your account ({unverifiedEmail}) is not verified yet. Check
                  your inbox for the verification link.
                </p>
                <Link
                  href={`/verify-email?email=${encodeURIComponent(unverifiedEmail)}&next=${encodeURIComponent(safeNext)}`}
                  className="inline-block font-semibold text-orange-400 underline"
                >
                  Open verification page / Resend email
                </Link>
              </div>
            )}

            <Button type="submit" className="w-full" disabled={loading}>
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {mode === "login" ? "Sign In" : "Create Account"}
            </Button>
          </form>

          <div className="mt-6 text-center text-sm text-zinc-400">
            {mode === "login" ? (
              <>
                New to Meetuplex?{" "}
                <Link
                  href={`/register${safeNext !== "/dashboard" ? `?next=${encodeURIComponent(safeNext)}` : ""}`}
                  className="font-medium text-orange-400 hover:underline"
                >
                  Create an account
                </Link>
              </>
            ) : (
              <>
                Already have an account?{" "}
                <Link
                  href={`/login${safeNext !== "/dashboard" ? `?next=${encodeURIComponent(safeNext)}` : ""}`}
                  className="font-medium text-orange-400 hover:underline"
                >
                  Sign in
                </Link>
              </>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
