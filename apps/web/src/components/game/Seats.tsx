"use client";

import { type CardFace, describeCard, type PlayerInfo } from "@yunoh/shared";
import { X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { CardBack, PlayingCard } from "@/components/cards/PlayingCard";
import { AvatarBadge } from "@/components/ui/AvatarBadge";
import { useCountdown } from "@/hooks/useCountdown";
import { cn } from "@/lib/cn";
import { anchorRef } from "./anchors";
import { useGameEvent, useRoom } from "./RoomContext";

export const MEDALS = ["🥇", "🥈", "🥉"];

export function placeLabel(place: number): string {
  const suffix =
    place % 10 === 1 && place !== 11
      ? "st"
      : place % 10 === 2 && place !== 12
        ? "nd"
        : place % 10 === 3 && place !== 13
          ? "rd"
          : "th";
  return `${place}${suffix}`;
}

/** Everyone else at the table, in turn order starting after you. Scrolls sideways when crowded. */
export function Seats() {
  const { room } = useRoom();
  const selfIndex = room.players.findIndex((p) => p.id === room.selfId);
  const others = [...room.players.slice(selfIndex + 1), ...room.players.slice(0, selfIndex)];

  return (
    <div className="no-scrollbar flex justify-center-safe gap-1.5 overflow-x-auto px-2 pt-2 pb-1 sm:gap-3">
      {others.map((player) => (
        <Seat key={player.id} player={player} />
      ))}
    </div>
  );
}

function Seat({ player }: { player: PlayerInfo }) {
  const { room, send, isActive, isHost } = useRoom();
  const table = room.table;
  const leaders = leaderIds(room.players);
  const isTurn = table?.turnId === player.id;
  const canCatch = player.isCatchable && isActive;
  const [flash, setFlash] = useState<string | null>(null);

  useGameEvent((event) => {
    if (event.kind === "skip" && event.playerId === player.id) setFlash("🚫");
    else if (event.kind === "draw" && event.playerId === player.id && event.penalty) setFlash(`+${event.count}`);
    else return;
    setTimeout(() => setFlash(null), 1100);
  });

  // At a big table the row scrolls: keep whoever's turn it is in view. Only the row moves
  // (`scrollIntoView` would also pan every scrollable ancestor, shifting the whole screen).
  const seatRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const seat = seatRef.current;
    const row = seat?.parentElement;
    if (!isTurn || !seat || !row || row.scrollWidth <= row.clientWidth) return;
    const offset = seat.getBoundingClientRect().left - row.getBoundingClientRect().left;
    row.scrollTo({ left: row.scrollLeft + offset - (row.clientWidth - seat.offsetWidth) / 2, behavior: "smooth" });
  }, [isTurn]);

  return (
    <div ref={seatRef} className="relative flex w-[4.6rem] shrink-0 flex-col items-center gap-1 sm:w-24">
      {isHost && (
        <button
          type="button"
          onClick={() => {
            if (window.confirm(`Kick ${player.name} from the room? Their cards go back in the deck.`)) {
              send({ type: "kick", playerId: player.id });
            }
          }}
          aria-label={`Kick ${player.name}`}
          title={`Kick ${player.name}`}
          className="absolute -top-1 right-0 z-10 grid size-5 place-items-center rounded-full bg-felt-800 text-white/50 ring-1 ring-white/15 transition hover:bg-coral hover:text-white sm:right-2"
        >
          <X className="size-3" />
        </button>
      )}
      {/* Wraps the seat button so the dealer badge can live outside it: a disabled button gets no taps or tooltips. */}
      <div className="relative">
        <button
          type="button"
          ref={anchorRef(`seat:${player.id}`)}
          disabled={!canCatch}
          onClick={() => send({ type: "catch", playerId: player.id })}
          aria-label={canCatch ? `Catch ${player.name}` : player.name}
          className={cn(
            "relative rounded-2xl transition",
            canCatch && "animate-shake cursor-pointer",
            (player.isAway || player.place !== null || !player.inRound) && "opacity-45",
          )}
        >
          {isTurn && <TurnRing />}
          <AvatarBadge avatar={player.avatar} size="md" className={cn(isTurn && "ring-4 ring-sun")} />
          {player.place !== null && (
            <span className="absolute -right-2 -bottom-1 text-xl drop-shadow">{MEDALS[player.place - 1] ?? "🏁"}</span>
          )}
          <AnimatePresence>
            {canCatch && (
              <motion.span
                initial={{ scale: 0, y: 6 }}
                animate={{ scale: 1, y: 0 }}
                exit={{ scale: 0 }}
                className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-coral px-2 py-0.5 font-display text-[11px] font-extrabold whitespace-nowrap text-white shadow-lg ring-2 ring-felt-950"
              >
                CATCH!
              </motion.span>
            )}
            {flash && (
              <motion.span
                key={flash}
                initial={{ scale: 0.4, opacity: 0, y: 0 }}
                animate={{ scale: 1.2, opacity: 1, y: -6 }}
                exit={{ opacity: 0, y: -24 }}
                className="pointer-events-none absolute inset-0 grid place-items-center font-display text-2xl font-extrabold text-white drop-shadow-[0_2px_2px_rgba(0,0,0,0.8)]"
              >
                {flash}
              </motion.span>
            )}
          </AnimatePresence>
        </button>
        {table?.dealerId === player.id && <DealerBadge className="absolute -top-1.5 -left-1.5" />}
      </div>
      <span className={cn("max-w-full truncate text-xs font-semibold", isTurn ? "text-sun" : "text-white/80")}>
        {player.name}
      </span>
      <Score score={player.score} leading={leaders.has(player.id)} />
      {player.inRound && player.place === null && !player.isEliminated ? (
        <MiniHand count={player.cardCount} called={player.hasCalled} backs={player.backs} />
      ) : (
        <span className="h-6 text-[11px] text-white/45">
          {player.place !== null ? `${placeLabel(player.place)} place` : player.isEliminated ? "💀 out" : "next round"}
        </span>
      )}
    </div>
  );
}

/** Who has the top score (ties share it). Nobody leads at 0. */
export function leaderIds(players: readonly PlayerInfo[]): Set<string> {
  const top = Math.max(0, ...players.map((p) => p.score));
  return new Set(top > 0 ? players.filter((p) => p.score === top).map((p) => p.id) : []);
}

/** A player's total over the rounds so far, with a crown for whoever's leading. */
export function Score({ score, leading, className }: { score: number; leading: boolean; className?: string }) {
  return (
    <span
      title={leading ? `${score} points, leading` : `${score} points`}
      className={cn(
        "-mt-0.5 flex items-center gap-0.5 text-[11px] font-bold tabular-nums",
        leading ? "text-sun" : "text-white/55",
        className,
      )}
    >
      {leading && (
        <span role="img" aria-label="Leading">
          👑
        </span>
      )}
      {score} pts
    </span>
  );
}

/** The "D" on the dealer's avatar. Hover or tap it to see what it means. */
export function DealerBadge({ className }: { className?: string }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!shown) return;
    const timer = setTimeout(() => setShown(false), 1_800);
    return () => clearTimeout(timer);
  }, [shown]);

  return (
    <span className={cn("z-10", className)}>
      <button
        type="button"
        onClick={() => setShown(true)}
        title="Dealer: the player to their left starts the round"
        aria-label="Dealer: the player to their left starts the round"
        className="grid size-5 cursor-help place-items-center rounded-full bg-white text-[10px] font-extrabold text-felt-950 shadow"
      >
        D
      </button>
      <AnimatePresence>
        {shown && (
          <motion.span
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="pointer-events-none absolute top-full left-0 mt-1 rounded-md bg-white px-1.5 py-0.5 text-[10px] font-bold whitespace-nowrap text-felt-950 shadow-lg"
          >
            Dealer
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  );
}

/**
 * A tiny fan of card backs with the count on top. In Flip mode the backs are the other side of
 * their cards, which everyone but them can see: hover (or long-press) for the full list.
 */
function MiniHand({ count, called, backs }: { count: number; called: boolean; backs: CardFace[] | null }) {
  const shown = Math.min(count, backs ? 7 : 5);
  return (
    <div
      className="relative flex h-6 items-center justify-center [--card-w:14px]"
      title={backs ? `Other side: ${backs.map(describeCard).join(", ")}` : undefined}
    >
      {Array.from({ length: shown }, (_, i) => (
        <motion.div
          // biome-ignore lint/suspicious/noArrayIndexKey: identical backs
          key={i}
          initial={{ scale: 0 }}
          animate={{ scale: 1, rotate: (i - (shown - 1) / 2) * 10 }}
          className="-ml-1.5 first:ml-0"
        >
          {backs?.[i] ? (
            <PlayingCard card={backs[i]} className="shadow-none!" />
          ) : (
            <CardBack className="shadow-none!" />
          )}
        </motion.div>
      ))}
      <span
        className={cn(
          "absolute -right-5 rounded-full px-1.5 text-[11px] font-extrabold",
          count === 1 ? "bg-coral text-white" : "bg-felt-800 text-white/80",
        )}
      >
        {count}
      </span>
      {called && count === 1 && (
        <span className="absolute -bottom-3.5 rounded bg-[#e5322c] px-1 font-display text-[9px] font-extrabold tracking-wide text-white">
          YUNOH!
        </span>
      )}
    </div>
  );
}

/**
 * The track of the turn countdown: a rounded square around the avatar (48px, `rounded-2xl`), 6px
 * out, so it follows the avatar's shape. Starts at the top center and runs clockwise.
 */
const TURN_TRACK =
  "M30 1.5 H38 A20.5 20.5 0 0 1 58.5 22 V38 A20.5 20.5 0 0 1 38 58.5 H22 A20.5 20.5 0 0 1 1.5 38 V22 A20.5 20.5 0 0 1 22 1.5 Z";

/** Countdown ring around the avatar of whoever's turn it is. */
function TurnRing() {
  const { room } = useRoom();
  const { progress } = useCountdown(room.timer);
  if (!room.timer) return null;
  return (
    <svg aria-hidden viewBox="0 0 60 60" className="absolute -inset-1.5 size-[calc(100%+0.75rem)]">
      <path d={TURN_TRACK} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="3" />
      <path
        d={TURN_TRACK}
        pathLength={100}
        fill="none"
        stroke={progress < 0.25 ? "var(--color-coral)" : "var(--color-sun)"}
        strokeWidth="3"
        strokeLinecap="round"
        strokeDasharray={100}
        strokeDashoffset={100 * (1 - progress)}
        className="transition-[stroke-dashoffset] duration-1000 ease-linear"
      />
    </svg>
  );
}
