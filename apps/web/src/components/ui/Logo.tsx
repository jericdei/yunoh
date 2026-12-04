import { cn } from "@/lib/cn";

export function Logo({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "relative inline-flex items-center gap-[0.15em] font-display font-extrabold tracking-tight italic",
        className,
      )}
    >
      <span aria-hidden className="relative inline-block h-[0.9em] w-[0.6em]">
        <span className="absolute inset-0 -rotate-12 rounded-[0.1em] border-[0.05em] border-white bg-[#1e78dc]" />
        <span className="absolute inset-0 translate-x-[0.18em] rotate-6 rounded-[0.1em] border-[0.05em] border-white bg-[#e5322c]" />
      </span>
      <span className="bg-gradient-to-r from-sun via-[#ff9a3c] to-coral bg-clip-text pr-[0.1em] text-transparent">
        yunoh
      </span>
    </span>
  );
}
