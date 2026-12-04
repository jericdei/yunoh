"use client";

import { motion } from "motion/react";
import { cn } from "@/lib/cn";

/**
 * The big red buzzer. Live when you're about to go down to one card (or forgot to and nobody
 * caught you yet). Shows "safe" once you've called.
 */
export function Buzzer({
  enabled,
  urgent,
  safe,
  onPress,
}: {
  enabled: boolean;
  urgent: boolean;
  safe: boolean;
  onPress: () => void;
}) {
  return (
    <motion.button
      type="button"
      onClick={onPress}
      disabled={!enabled}
      whileTap={enabled ? { scale: 0.85, y: 4 } : undefined}
      aria-label="Call YUNOH"
      className={cn(
        "relative grid size-[4.5rem] shrink-0 place-items-center rounded-full font-display font-extrabold italic transition sm:size-20",
        safe
          ? "bg-[radial-gradient(circle_at_35%_30%,#a6f56b,#27a74a_55%,#11612a)] text-white shadow-[0_6px_0_0_#0b4a1f]"
          : "bg-[radial-gradient(circle_at_35%_30%,#ff7b6b,#e5322c_55%,#a1150f)] text-white shadow-[0_6px_0_0_#7f1010]",
        enabled ? "animate-buzz cursor-pointer" : !safe && "opacity-35 grayscale-[0.6]",
        urgent && "ring-4 ring-coral ring-offset-2 ring-offset-felt-950",
      )}
    >
      <span className="absolute inset-1.5 rounded-full border-2 border-white/30" />
      <span
        className={cn(
          "leading-none [text-shadow:0_2px_0_rgba(0,0,0,0.35)]",
          safe ? "text-base" : "text-[0.95rem] sm:text-lg",
        )}
      >
        {safe ? "SAFE ✓" : "YUNOH!"}
      </span>
    </motion.button>
  );
}
