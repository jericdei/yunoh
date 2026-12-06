"use client";

import { REACTION_COOLDOWN_MS, REACTIONS, type Reaction } from "@yunoh/shared";
import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";
import { useRoom } from "./RoomContext";

/**
 * Quick reactions, always on screen under the table (above the chat dock on phones). One at a
 * time: after sending, the whole row rests for `REACTION_COOLDOWN_MS` while a bar drains.
 */
export function ReactionBar() {
  const { send } = useRoom();
  /** The emoji just sent, while the cooldown runs. */
  const [cooling, setCooling] = useState<{ emoji: Reaction; id: number } | null>(null);

  useEffect(() => {
    if (!cooling) return;
    const handle = setTimeout(() => setCooling(null), REACTION_COOLDOWN_MS);
    return () => clearTimeout(handle);
  }, [cooling]);

  const react = (emoji: Reaction) => {
    if (cooling) return;
    send({ type: "react", emoji });
    setCooling({ emoji, id: Date.now() });
  };

  return (
    <div className="relative flex shrink-0 justify-center gap-0.5 border-t border-white/10 px-2 py-1 sm:gap-1 lg:px-3 lg:py-1.5">
      {REACTIONS.map((emoji) => (
        <button
          key={emoji}
          type="button"
          onClick={() => react(emoji)}
          disabled={cooling !== null}
          aria-label={`React ${emoji}`}
          className={cn(
            "grid h-10 max-w-11 flex-1 place-items-center rounded-xl text-xl transition sm:size-11 sm:flex-none sm:text-2xl",
            "enabled:hover:scale-115 enabled:hover:bg-white/10 enabled:active:scale-90",
            cooling && (cooling.emoji === emoji ? "scale-110 bg-white/10" : "opacity-35 grayscale"),
          )}
        >
          {emoji}
        </button>
      ))}
      {cooling && (
        <motion.span
          key={cooling.id}
          aria-hidden
          initial={{ scaleX: 1 }}
          animate={{ scaleX: 0 }}
          transition={{ duration: REACTION_COOLDOWN_MS / 1000, ease: "linear" }}
          className="absolute inset-x-3 bottom-0 h-0.5 origin-left rounded-full bg-sun/70"
        />
      )}
    </div>
  );
}
