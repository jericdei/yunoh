import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return (
    <input
      className={cn(
        "h-11 w-full rounded-2xl border border-white/10 bg-black/30 px-4 text-white placeholder:text-white/30",
        "transition outline-none focus:border-sun/60 focus:ring-4 focus:ring-sun/10",
        className,
      )}
      {...props}
    />
  );
}
