"use client";

import type { Card, CardColor, CardFace } from "@yunoh/shared";
import { AnimatePresence, motion, useAnimate } from "motion/react";
import { useLayoutEffect } from "react";
import { CardBack, COLOR_HEX, PlayingCard } from "@/components/cards/PlayingCard";
import { cn } from "@/lib/cn";
import { anchorRect, anchorRef, jitter, offsetBetween, takePlayedFrom } from "./anchors";
import { useRoom } from "./RoomContext";

/** The middle of the table: draw pile, discard pile, the active color and the direction of play. */
export function Piles({ onDraw, canDraw }: { onDraw: () => void; canDraw: boolean }) {
  const { room } = useRoom();
  const table = room.table!;
  const color = table.color ? COLOR_HEX[table.color] : "#ffffff";

  return (
    <div className="relative grid place-items-center [--card-w:clamp(68px,min(21vw,14dvh),124px)]">
      <DirectionRing direction={table.direction} color={color} />
      <div className="relative flex items-center gap-[calc(var(--card-w)*0.35)]">
        <DrawPile
          count={table.drawPile}
          pending={table.pendingColor ? "+?" : table.pendingDraw > 0 ? `+${table.pendingDraw}` : null}
          back={table.drawPileBack}
          canDraw={canDraw}
          onDraw={onDraw}
        />
        <DiscardPile cards={table.discard} color={table.color} />
      </div>
    </div>
  );
}

function DirectionRing({ direction, color }: { direction: 1 | -1; color: string }) {
  return (
    <div
      aria-hidden
      className={cn(
        "pointer-events-none absolute size-[calc(var(--card-w)*3.1)] opacity-50 transition-colors duration-500",
        direction === 1 ? "animate-spin-slow" : "animate-spin-slow-reverse",
      )}
      style={{ color }}
    >
      <svg aria-hidden viewBox="0 0 100 100" className="size-full">
        <circle cx="50" cy="50" r="46" fill="none" stroke="currentColor" strokeWidth="1.2" strokeDasharray="5 4" />
        {[0, 90, 180, 270].map((angle) => (
          <path
            key={angle}
            d={direction === 1 ? "M50 0.5 l5 3.5 l-5 3.5 z" : "M50 0.5 l-5 3.5 l5 3.5 z"}
            fill="currentColor"
            transform={`rotate(${angle} 50 50)`}
          />
        ))}
      </svg>
    </div>
  );
}

function DrawPile({
  count,
  pending,
  back,
  canDraw,
  onDraw,
}: {
  count: number;
  /** The penalty waiting for the current player ("+2", or "+?" for a Wild Draw Color). */
  pending: string | null;
  /** Flip mode: the other side of the top card, which faces up on the pile. */
  back: CardFace | null;
  canDraw: boolean;
  onDraw: () => void;
}) {
  const layers = Math.min(4, Math.ceil(count / 15));
  return (
    <button
      type="button"
      ref={anchorRef("deck")}
      onClick={onDraw}
      disabled={!canDraw}
      aria-label={pending ? `Take the ${pending} penalty` : "Draw a card"}
      className={cn("group relative transition", canDraw ? "cursor-pointer" : "cursor-default")}
    >
      {Array.from({ length: layers }, (_, i) => (
        <CardBack
          // biome-ignore lint/suspicious/noArrayIndexKey: static stack
          key={i}
          className="absolute! top-0 left-0"
          style={{ transform: `translate(${-i * 2}px, ${i * 2}px)` }}
        />
      ))}
      <motion.div
        animate={canDraw ? { y: [0, -6, 0] } : { y: 0 }}
        transition={canDraw ? { repeat: Number.POSITIVE_INFINITY, duration: 1.4, ease: "easeInOut" } : undefined}
        className={cn("relative rounded-[calc(var(--card-w)/10)]", canDraw && "ring-4 ring-sun/80")}
      >
        {back ? <PlayingCard card={back} /> : <CardBack />}
      </motion.div>
      <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-felt-900 px-2 py-0.5 text-[11px] font-bold text-white/70 ring-1 ring-white/10">
        {count}
      </span>
      <AnimatePresence>
        {pending && (
          <motion.span
            key={pending}
            initial={{ scale: 0, rotate: -30 }}
            animate={{ scale: 1, rotate: -12 }}
            exit={{ scale: 0 }}
            className="absolute -top-3 -right-3 grid size-12 place-items-center rounded-full bg-coral font-display text-xl font-extrabold text-white shadow-lg ring-4 ring-felt-950"
          >
            {pending}
          </motion.span>
        )}
      </AnimatePresence>
    </button>
  );
}

function DiscardPile({ cards, color }: { cards: Card[]; color: CardColor | null }) {
  const glow = color ? COLOR_HEX[color] : "transparent";
  return (
    <div ref={anchorRef("discard")} className="relative h-[calc(var(--card-w)*1.5)] w-(--card-w)">
      <div
        className="absolute -inset-3 rounded-[calc(var(--card-w)/6)] opacity-70 blur-xl transition-colors duration-500"
        style={{ backgroundColor: glow }}
      />
      {cards.map((card, i) => (
        <DiscardCard key={card.id} card={card} isTop={i === cards.length - 1} />
      ))}
      {color && cards.at(-1)?.color === null && (
        <motion.span
          key={color}
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          className="absolute -right-3 -bottom-3 size-8 rounded-full ring-4 ring-white"
          style={{ backgroundColor: glow }}
          title={`Color: ${color}`}
        />
      )}
    </div>
  );
}

/** A card on the discard pile. The newest one flies in from whoever played it. */
function DiscardCard({ card, isTop }: { card: Card; isTop: boolean }) {
  const { bus, room } = useRoom();
  const [scope, animate] = useAnimate<HTMLDivElement>();
  const rotate = (jitter(card.id) - 0.5) * 40;
  const x = (jitter(card.id, 1) - 0.5) * 14;
  const y = (jitter(card.id, 2) - 0.5) * 14;

  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once, when the card lands
  useLayoutEffect(() => {
    if (!isTop || !scope.current) return;
    const target = scope.current.getBoundingClientRect();
    const playerId = bus.cardOrigins.get(card.id);
    const from =
      takePlayedFrom(card.id) ??
      (playerId && playerId !== room.selfId ? anchorRect(`seat:${playerId}`) : null) ??
      (playerId === room.selfId ? anchorRect("hand") : null);
    if (!from) {
      void animate(scope.current, { scale: [1.15, 1], opacity: [0, 1] }, { duration: 0.25 });
      return;
    }
    const offset = offsetBetween(from, target);
    void animate(
      scope.current,
      { x: [offset.x, 0], y: [offset.y, 0], rotate: [rotate - 200, rotate], scale: [0.6, 1.12, 1] },
      { duration: 0.5, ease: [0.2, 0.8, 0.3, 1] },
    );
  }, []);

  return (
    <div className="absolute inset-0" style={{ transform: `translate(${x}px, ${y}px)` }}>
      <motion.div ref={scope} style={{ rotate }}>
        <PlayingCard card={card} />
      </motion.div>
    </div>
  );
}
