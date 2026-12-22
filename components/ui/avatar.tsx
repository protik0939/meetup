import * as React from "react";
import { cn, getInitials } from "@/lib/utils";

export function UserAvatar({
  name,
  email,
  image,
  size = "md",
  className,
}: {
  name?: string | null;
  email?: string | null;
  image?: string | null;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const sizeClass =
    size === "sm"
      ? "h-7 w-7 text-xs"
      : size === "lg"
        ? "h-12 w-12 text-base"
        : "h-9 w-9 text-xs";

  return (
    <div
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-orange-500/25 bg-gradient-to-br from-orange-500/20 to-zinc-800 font-semibold text-orange-300",
        sizeClass,
        className,
      )}
    >
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={image}
          alt={name ?? "User"}
          className="h-full w-full object-cover"
        />
      ) : (
        <span>{getInitials(name, email)}</span>
      )}
    </div>
  );
}
