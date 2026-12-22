"use client";

import * as React from "react";
import { Clock } from "lucide-react";

function computeRemaining(targetIso: string) {
  const diff = new Date(targetIso).getTime() - Date.now();
  if (diff <= 0) {
    return { past: true, days: 0, hours: 0, minutes: 0, seconds: 0 };
  }
  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return { past: false, days, hours, minutes, seconds };
}

export function CountdownBanner({ startDate }: { startDate: string }) {
  const [time, setTime] = React.useState(() => computeRemaining(startDate));

  React.useEffect(() => {
    const id = setInterval(() => {
      setTime(computeRemaining(startDate));
    }, 1000);
    return () => clearInterval(id);
  }, [startDate]);

  if (time.past) {
    return (
      <div className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/12 px-3.5 py-2 text-xs font-medium text-emerald-300">
        <Clock className="h-3.5 w-3.5" />
        Event time reached
      </div>
    );
  }

  const boxes = [
    { label: "Days", value: time.days },
    { label: "Hrs", value: time.hours },
    { label: "Min", value: time.minutes },
    { label: "Sec", value: time.seconds },
  ];

  return (
    <div className="flex items-center gap-2">
      {boxes.map((b) => (
        <div
          key={b.label}
          className="flex min-w-[54px] flex-col items-center rounded-xl border border-orange-500/25 bg-[#0f1116]/90 px-2.5 py-1.5 backdrop-blur-xs"
        >
          <span className="font-mono text-base font-bold text-orange-400">
            {String(b.value).padStart(2, "0")}
          </span>
          <span className="text-[10px] uppercase tracking-wider text-zinc-400">
            {b.label}
          </span>
        </div>
      ))}
    </div>
  );
}
