import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/permissions";
import { AuthForm } from "@/components/auth/auth-form";

async function RegisterContent({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; email?: string }>;
}) {
  const params = await searchParams;
  const session = await getSession();
  const nextUrl = params.next?.startsWith("/") ? params.next : "/dashboard";

  if (session?.user?.emailVerified) {
    redirect(nextUrl);
  }

  return (
    <AuthForm
      mode="register"
      nextUrl={nextUrl}
      prefillEmail={params.email ?? ""}
    />
  );
}

export default function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; email?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#0b0c0f] text-sm text-zinc-400">
          Loading registration...
        </div>
      }
    >
      <RegisterContent searchParams={searchParams} />
    </Suspense>
  );
}
