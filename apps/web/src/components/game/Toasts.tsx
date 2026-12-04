"use client";

import type { Tone } from "@yunoh/shared";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { playerName, useGameEvent, useRoom } from "./RoomContext";

interface Toast {
  id: number;
  text: string;
  tone: Tone;
}

const TONES: Record<Tone, string> = {
  info: "bg-felt-800/95 text-white/85",
  success: "bg-sun text-felt-950",
  warning: "bg-amber-400 text-felt-950",
  danger: "bg-rose-500/90 text-white",
};

let toastSeq = 0;

/** Small notes about what happened: joins, leaves, timeouts, refused moves. */
export function Toasts() {
  const { room } = useRoom();
  const [toasts, setToasts] = useState<Toast[]>([]);

  const push = (text: string, tone: Tone) => {
    const toast = { id: toastSeq++, text, tone };
    setToasts((prev) => [...prev.slice(-2), toast]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== toast.id)), 2800);
  };

  useGameEvent((event) => {
    if (event.kind === "notice") push(event.text, event.tone);
    else if (event.kind === "timeout") {
      push(
        event.playerId === room.selfId
          ? "Time's up! The game moved for you."
          : `${playerName(room, event.playerId)} ran out of time`,
        "info",
      );
    } else if (event.kind === "shuffle") push("Reshuffling the discard pile…", "info");
    else if (event.kind === "deal") push(`Round ${event.round}: shuffle up and deal!`, "success");
  });

  return (
    <div className="pointer-events-none fixed inset-x-0 top-14 z-40 flex flex-col items-center gap-1.5 px-4">
      <AnimatePresence>
        {toasts.map((toast) => (
          <motion.p
            key={toast.id}
            layout
            initial={{ opacity: 0, y: -10, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            className={cn("rounded-full px-4 py-1.5 text-center text-sm font-semibold shadow-lg", TONES[toast.tone])}
          >
            {toast.text}
          </motion.p>
        ))}
      </AnimatePresence>
    </div>
  );
}
