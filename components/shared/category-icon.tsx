import {
  Activity,
  BarChart3,
  Briefcase,
  Cake,
  CheckSquare,
  Compass,
  Flame,
  Heart,
  LayoutDashboard,
  MapPin,
  Megaphone,
  MessageSquare,
  Music,
  ShoppingBag,
  Sparkles,
  Trees,
  Trophy,
  Users,
  Wallet,
} from "lucide-react";

const ICON_MAP = {
  Flame,
  Cake,
  Heart,
  Trees,
  Compass,
  Users,
  Briefcase,
  Trophy,
  Music,
  Sparkles,
  LayoutDashboard,
  MapPin,
  Wallet,
  CheckSquare,
  ShoppingBag,
  BarChart3,
  Megaphone,
  MessageSquare,
  Activity,
} as const;

export function DynamicIcon({
  name,
  className = "h-4 w-4",
}: {
  name?: string | null;
  className?: string;
}) {
  const IconComponent =
    (name && ICON_MAP[name as keyof typeof ICON_MAP]) || Sparkles;
  return <IconComponent className={className} />;
}
