"use client";

import type { PlayerInfo } from "@yunoh/shared";
import { motion } from "motion/react";
import { AvatarBadge } from "@/components/ui/AvatarBadge";

/** No Mercy 7: pick whose hand to swap yours with. */
export function SwapPicker({
  players,
  onPick,
  onCancel,
}: {
  players: PlayerInfo[];
  onPick: (playerId: string) => void;
  onCancel: () => void;
}) {
  return (
    <motion.div
      className="fixed inset-0 z-40 grid place-items-center bg-felt-950/70 p-6 backdrop-blur-sm"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onCancel}
    >
      <motion.div
        className="w-full max-w-sm space-y-4 text-center"
        initial={{ scale: 0.8 }}
        animate={{ scale: 1 }}
        exit={{ scale: 0.8 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div>
          <p className="font-display text-2xl font-extrabold">Swap hands with…</p>
          <p className="text-sm text-white/60">Your 7 trades your hand for theirs.</p>
        </div>
        <ul className="no-scrollbar grid max-h-[60dvh] grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3">
          {players.map((player) => (
            <li key={player.id}>
              <button
                type="button"
                onClick={() => onPick(player.id)}
                className="flex w-full cursor-pointer flex-col items-center gap-1 rounded-2xl bg-white/5 p-3 ring-1 ring-white/10 transition hover:bg-white/10 hover:ring-sun active:scale-95"
              >
                <AvatarBadge avatar={player.avatar} size="md" />
                <span className="max-w-full truncate text-sm font-semibold">{player.name}</span>
                <span className="text-xs font-bold text-white/55">
                  {player.cardCount} card{player.cardCount === 1 ? "" : "s"}
                </span>
              </button>
            </li>
          ))}
        </ul>
        <button type="button" onClick={onCancel} className="text-sm font-semibold text-white/60 hover:text-white">
          Cancel
        </button>
      </motion.div>
    </motion.div>
  );
}
