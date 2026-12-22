export default function ProfileLoading() {
  return (
    <div className="min-h-screen bg-[#0b0c0f]">
      <div className="h-16 border-b border-border bg-[#111319]" />
      <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
        <div className="h-10 w-48 animate-pulse rounded-xl bg-[#13151b]" />
        <div className="h-44 animate-pulse rounded-2xl border border-border bg-[#13151b]" />
        <div className="h-64 animate-pulse rounded-2xl border border-border bg-[#13151b]" />
      </div>
    </div>
  );
}
