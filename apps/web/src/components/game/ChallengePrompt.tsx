"use client";

import { motion } from "motion/react";
import { COLOR_HEX } from "@/components/cards/PlayingCard";
import { Button } from "@/components/ui/Button";
import { playerName, useRoom } from "./RoomContext";

/**
 * Facing a lone Wild +4: instead of a bare "Challenge" button, ask the actual question. Sits over
 * the piles (not the hand, so stacking a +4 is still possible) and doesn't move the layout.
 */
export function ChallengePrompt({ onTake }: { onTake: () => void }) {
  const { room, send } = useRoom();
  const challenge = room.table?.challenge;
  if (!challenge) return null;
  const name = playerName(room, challenge.playerId);
  const { color } = challenge;
  const canStack = room.settings.stackDrawFour && room.table!.hand.some((card) => card.kind === "wild4");

  return (
    <motion.div
      role="dialog"
      aria-label={`Challenge ${name}'s Wild +4?`}
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9 }}
      className="absolute inset-0 z-20 grid place-items-center bg-felt-950/60 p-3 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-sm space-y-2 rounded-3xl bg-felt-800 p-3 text-center shadow-2xl ring-1 ring-white/15 sm:space-y-2.5 sm:p-4">
        <p className="text-xs font-bold tracking-wide text-white/55 uppercase">{name} played a Wild +4</p>
        <p className="font-display text-lg leading-snug font-extrabold sm:text-xl">
          {color ? (
            <>
              Does {name} have a{" "}
              <span className="whitespace-nowrap">
                <span
                  aria-hidden
                  className="mr-1 inline-block size-4 rounded-[5px] align-[-2px] ring-2 ring-white"
                  style={{ backgroundColor: COLOR_HEX[color] }}
                />
                <span style={{ color: COLOR_HEX[color] }}>{color}</span>
              </span>{" "}
              card?
            </>
          ) : (
            <>Does {name} have a card of the color that was in play before their +4?</>
          )}
        </p>
        <p className="text-xs leading-snug text-white/60">
          A +4 is only allowed without one. Right: {name} draws 4. Wrong: you draw 6.
        </p>
        <div className="grid grid-cols-2 gap-2">
          <Button size="sm" variant="accent" onClick={() => send({ type: "challenge" })}>
            Yes, challenge!
          </Button>
          <Button size="sm" variant="secondary" onClick={onTake}>
            No, take +4
          </Button>
        </div>
        {canStack && <p className="text-xs text-white/50">Or stack your own +4 from your hand.</p>}
      </div>
    </motion.div>
  );
}
