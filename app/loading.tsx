import { Loader2 } from "lucide-react";

export default function RootLoading() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0b0c0f]">
      <div className="flex items-center gap-2.5 rounded-2xl border border-border bg-[#13151b] px-5 py-3 text-sm text-zinc-300 shadow-lg">
        <Loader2 className="h-4 w-4 animate-spin text-orange-400" />
        Loading Meetuplex...
      </div>
    </div>
  );
}
