import type { Avatar } from "@yunoh/shared";
import { cn } from "@/lib/cn";

const SIZES = { sm: "size-9 text-lg", md: "size-12 text-2xl", lg: "size-24 text-5xl" } as const;

export function AvatarBadge({
  avatar,
  size = "md",
  className,
}: {
  avatar: Avatar;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "grid shrink-0 place-items-center rounded-2xl shadow-inner shadow-black/20 select-none",
        SIZES[size],
        className,
      )}
      style={{ backgroundColor: avatar.color }}
    >
      {avatar.emoji}
    </span>
  );
}
