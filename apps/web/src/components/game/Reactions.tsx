"use client";

import { REACTIONS, type Reaction } from "@yunoh/shared";
import { SmilePlus } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { useRoom } from "./RoomContext";

/**
 * Quick reactions below `lg`: a top-bar button opening a row of emojis (from `lg` up they're
 * always on screen in `ReactionBar`). It stays open so you can spam a few;
 * tap outside or press Escape to close it.
 */
export function Reactions() {
  const { send } = useRoom();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative lg:hidden">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="React"
        aria-expanded={open}
        title="React"
        className={cn(
          "rounded-xl p-2 transition hover:bg-white/10 hover:text-white",
          open ? "bg-white/10 text-white" : "text-white/70",
        )}
      >
        <SmilePlus className="size-5" />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.95 }}
            className="absolute top-full right-0 z-50 mt-1 grid w-max origin-top-right grid-cols-4 gap-0.5 rounded-2xl bg-felt-800 p-1.5 shadow-xl ring-1 ring-white/10 sm:flex"
          >
            <ReactionButtons onReact={(emoji) => send({ type: "react", emoji })} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** From `lg` up: the emojis, always there, under the table. */
export function ReactionBar() {
  const { send } = useRoom();
  return (
    <div className="hidden shrink-0 justify-center gap-1 border-t border-white/10 px-3 py-1.5 lg:flex">
      <ReactionButtons onReact={(emoji) => send({ type: "react", emoji })} />
    </div>
  );
}

function ReactionButtons({ onReact }: { onReact: (emoji: Reaction) => void }) {
  return REACTIONS.map((emoji) => (
    <button
      key={emoji}
      type="button"
      onClick={() => onReact(emoji)}
      aria-label={`React ${emoji}`}
      className="grid size-11 place-items-center rounded-xl text-2xl transition hover:scale-115 hover:bg-white/10 active:scale-90"
    >
      {emoji}
    </button>
  ));
}
