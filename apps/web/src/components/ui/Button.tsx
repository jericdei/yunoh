import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

const VARIANTS = {
  primary: "bg-sun text-felt-950 shadow-[0_5px_0_0_var(--color-sun-deep)] hover:brightness-110",
  accent: "bg-ocean text-white shadow-[0_5px_0_0_#1b5bb5] hover:brightness-110",
  secondary: "bg-white/10 text-white shadow-[0_5px_0_0_rgba(0,0,0,0.35)] hover:bg-white/15",
  ghost: "text-white/70 hover:bg-white/10 hover:text-white",
} as const;

const SIZES = {
  sm: "h-9 rounded-xl px-3 text-sm",
  md: "h-11 rounded-2xl px-5 text-base",
  lg: "h-14 rounded-2xl px-7 text-lg",
  icon: "size-10 rounded-xl",
} as const;

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof VARIANTS;
  size?: keyof typeof SIZES;
}

export function Button({ variant = "primary", size = "md", className, type = "button", ...props }: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        "inline-flex cursor-pointer items-center justify-center gap-2 font-display font-bold transition",
        "active:translate-y-[3px] active:shadow-none disabled:pointer-events-none disabled:opacity-40",
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      {...props}
    />
  );
}
