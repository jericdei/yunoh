"use client";

import type { PlayerInfo } from "@yunoh/shared";
import { Trophy } from "lucide-react";
import { motion } from "motion/react";
import { AvatarBadge } from "@/components/ui/AvatarBadge";
import { Button } from "@/components/ui/Button";
import { Panel } from "@/components/ui/Panel";
import { useCountdown } from "@/hooks/useCountdown";
import { cn } from "@/lib/cn";
import { Confetti } from "./Confetti";
import { useRoom } from "./RoomContext";
import { MEDALS, placeLabel } from "./Seats";

/** Standings by total score, with shared ranks for ties. */
function useStandings() {
  const { room } = useRoom();
  const sorted = [...room.players].sort((a, b) => b.score - a.score);
  return sorted.map((player) => ({ player, rank: sorted.findIndex((p) => p.score === player.score) + 1 }));
}

/** Between rounds: who went out in which order, what they scored, and the running totals. */
export function RoundResults() {
  const { room, isHost, send } = useRoom();
  const { seconds } = useCountdown(room.timer);
  const result = room.lastRound;
  const standings = useStandings();
  const playerById = new Map(room.players.map((p) => [p.id, p]));

  return (
    <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-3 pb-6">
      <div className="mx-auto max-w-lg space-y-4 pt-2">
        <div className="text-center">
          <p className="text-sm font-bold tracking-[0.2em] text-white/50 uppercase">
            Round {room.round} of {room.settings.rounds}
          </p>
          <h2 className="font-display text-4xl font-extrabold">Round over!</h2>
        </div>

        <Panel className="divide-y divide-white/5 p-2">
          {result?.placements.map((placement, i) => {
            const player = playerById.get(placement.playerId);
            const isLast = i === result.placements.length - 1;
            return (
              <motion.div
                key={placement.playerId}
                initial={{ opacity: 0, x: -30 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: i * 0.12 }}
                className="flex items-center gap-3 px-2 py-2.5"
              >
                <span className="w-8 text-center text-2xl">
                  {isLast ? "🃏" : (MEDALS[placement.place - 1] ?? placeLabel(placement.place))}
                </span>
                {player && <AvatarBadge avatar={player.avatar} size="sm" />}
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{placement.name}</p>
                  <p className="text-xs text-white/50">
                    {isLast
                      ? `Stuck with ${placement.cardsLeft} card${placement.cardsLeft === 1 ? "" : "s"}`
                      : `${placeLabel(placement.place)} out`}
                  </p>
                </div>
                <span
                  className={cn(
                    "font-display text-lg font-extrabold",
                    placement.points > 0 ? "text-sun" : "text-white/30",
                  )}
                >
                  +{placement.points}
                </span>
              </motion.div>
            );
          })}
        </Panel>

        <Scoreboard standings={standings} />

        <div className="flex flex-col items-center gap-2">
          <p className="text-sm text-white/50">Next round in {seconds}s</p>
          {isHost && <Button onClick={() => send({ type: "nextRound" })}>Deal the next round now</Button>}
        </div>
      </div>
    </div>
  );
}

function Scoreboard({ standings }: { standings: { player: PlayerInfo; rank: number }[] }) {
  return (
    <Panel className="space-y-1 p-3">
      <p className="px-1 text-xs font-bold tracking-widest text-white/50 uppercase">Total</p>
      {standings.map(({ player, rank }) => (
        <motion.div layout key={player.id} className="flex items-center gap-3 rounded-xl px-2 py-1.5">
          <span className="w-5 text-center text-sm font-bold text-white/50">{rank}</span>
          <span className="text-lg">{player.avatar.emoji}</span>
          <span className="min-w-0 flex-1 truncate text-sm font-semibold">{player.name}</span>
          <span className="font-display font-extrabold tabular-nums">{player.score}</span>
        </motion.div>
      ))}
    </Panel>
  );
}

/** After the final round: crown the champion. */
export function Champion() {
  const { room, isHost, send, self } = useRoom();
  const { seconds } = useCountdown(room.timer);
  const standings = useStandings();
  const champions = standings.filter((s) => s.rank === 1).map((s) => s.player);
  const isChampion = champions.some((p) => p.id === self.id);

  return (
    <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-3 pb-6">
      <Confetti />
      <div className="mx-auto max-w-lg space-y-5 pt-4 text-center">
        <motion.div
          initial={{ scale: 0, rotate: -30 }}
          animate={{ scale: 1, rotate: 0 }}
          transition={{ type: "spring", stiffness: 200, damping: 12 }}
          className="mx-auto grid size-20 place-items-center rounded-full bg-amber-300/15 ring-4 ring-amber-300/40"
        >
          <Trophy className="size-10 text-amber-300" />
        </motion.div>
        <div>
          <p className="text-sm font-bold tracking-[0.2em] text-white/50 uppercase">
            {champions.length > 1 ? "Champions" : "Champion"}
          </p>
          <div className="mt-3 flex flex-wrap justify-center gap-6">
            {champions.map((player, i) => (
              <motion.div
                key={player.id}
                initial={{ y: 40, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ delay: 0.3 + i * 0.15 }}
                className="flex flex-col items-center gap-2"
              >
                <div className="relative">
                  <span className="absolute -top-7 left-1/2 -translate-x-1/2 text-4xl">👑</span>
                  <AvatarBadge avatar={player.avatar} size="lg" className="animate-wiggle ring-4 ring-amber-300" />
                </div>
                <p className="font-display text-3xl font-extrabold">{player.name}</p>
                <p className="font-display text-lg font-bold text-amber-300">{player.score} pts</p>
              </motion.div>
            ))}
          </div>
          {isChampion && <p className="mt-3 font-display text-xl font-bold text-sun">That's you! 🎉</p>}
        </div>

        <Scoreboard standings={standings} />

        <div className="flex flex-col items-center gap-2">
          {isHost ? (
            <Button size="lg" onClick={() => send({ type: "lobby" })}>
              Back to the lobby
            </Button>
          ) : (
            <p className="text-sm text-white/50">Waiting for the host…</p>
          )}
          <p className="text-xs text-white/40">Back to the lobby in {seconds}s</p>
        </div>
      </div>
    </div>
  );
}
