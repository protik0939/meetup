import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/permissions";
import { VerifyEmailCard } from "@/components/auth/verify-email-card";

async function VerifyEmailContent({
  searchParams,
}: {
  searchParams: Promise<{ email?: string; next?: string }>;
}) {
  const params = await searchParams;
  const session = await getSession();
  const nextUrl = params.next?.startsWith("/") ? params.next : "/dashboard";

  if (session?.user?.emailVerified) {
    redirect(nextUrl);
  }

  return (
    <VerifyEmailCard
      initialEmail={params.email || session?.user?.email || ""}
      nextUrl={nextUrl}
      isSignedIn={Boolean(session?.user)}
    />
  );
}

export default function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string; next?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#0b0c0f] text-sm text-zinc-400">
          Loading verification status...
        </div>
      }
    >
      <VerifyEmailContent searchParams={searchParams} />
    </Suspense>
  );
}
