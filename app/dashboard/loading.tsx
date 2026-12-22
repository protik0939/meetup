export default function DashboardLoading() {
  return (
    <div className="min-h-screen bg-[#0b0c0f]">
      <div className="h-16 border-b border-border bg-[#111319]" />
      <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <div className="h-10 w-64 animate-pulse rounded-xl bg-[#13151b]" />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-24 animate-pulse rounded-2xl border border-border bg-[#13151b]"
            />
          ))}
        </div>
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="grid gap-4 sm:grid-cols-2 lg:col-span-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-60 animate-pulse rounded-2xl border border-border bg-[#13151b]"
              />
            ))}
          </div>
          <div className="h-80 animate-pulse rounded-2xl border border-border bg-[#13151b]" />
        </div>
      </div>
    </div>
  );
}
