import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/utils";

export function BrandLogo({
  href = "/",
  size = "md",
  className,
}: {
  href?: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const imgSize = size === "sm" ? 24 : size === "lg" ? 38 : 34;
  const textSize =
    size === "sm"
      ? "text-sm"
      : size === "lg"
        ? "text-xl"
        : "text-lg";

  return (
    <Link
      href={href}
      className={cn("inline-flex items-center gap-2.5", className)}
    >
      <Image
        src="/Logo.png"
        alt="Meetuplex logo"
        width={imgSize}
        height={imgSize}
        className="shrink-0 rounded-lg object-contain"
        priority
      />
      <span className={cn("font-bold tracking-tight text-white", textSize)}>
        Meet<span className="text-orange-400">uplex</span>
      </span>
    </Link>
  );
}
