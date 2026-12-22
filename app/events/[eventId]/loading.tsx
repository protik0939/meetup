export default function EventWorkspaceLoading() {
  return (
    <div className="space-y-4 py-6">
      <div className="h-40 w-full animate-pulse rounded-3xl border border-border bg-[#13151b]" />
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="h-28 animate-pulse rounded-2xl border border-border bg-[#13151b]" />
        <div className="h-28 animate-pulse rounded-2xl border border-border bg-[#13151b]" />
        <div className="h-28 animate-pulse rounded-2xl border border-border bg-[#13151b]" />
      </div>
    </div>
  );
}
