"use client";

import { type Card, compareCards } from "@yunoh/shared";
import { AnimatePresence, motion, useAnimate } from "motion/react";
import { type CSSProperties, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { PlayingCard } from "@/components/cards/PlayingCard";
import { cn } from "@/lib/cn";
import { anchorRect, anchorRef, isDealing, offsetBetween, rememberPlayedFrom } from "./anchors";

interface HandProps {
  cards: Card[];
  /** Ids of cards that can be played right now (empty when it's not your turn). */
  playable: Set<string>;
  /** Whether to dim the rest: only while it's your turn. */
  highlight: boolean;
  selected: Set<string>;
  /** The card lifted by a first tap, waiting for a second tap to be played. */
  raised: string | null;
  drawnCardId: string | null;
  onTap: (card: Card) => void;
}

/** Your cards, fanned out along the bottom. Overlap tightens as the hand grows. */
export function Hand({ cards, playable, highlight, selected, raised, drawnCardId, onTap }: HandProps) {
  const sorted = useMemo(() => [...cards].sort(compareCards), [cards]);
  const containerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(360);
  const [height, setHeight] = useState(800);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const update = () => {
      setWidth(element.clientWidth);
      setHeight(window.innerHeight);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    window.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
    };
  }, []);

  const cardWidth = Math.round(Math.max(58, Math.min(width * 0.2, height * 0.13, 112)));
  const count = sorted.length;
  // Leave room for the outer cards, which tilt outwards.
  const available = width - cardWidth * 1.3 - 16;
  // Distance between card left edges: generous for small hands, tighter for big ones, then scroll.
  const step = count > 1 ? Math.max(22, Math.min(cardWidth * 0.72, available / (count - 1))) : 0;
  const middle = (count - 1) / 2;
  const tilt = Math.min(4, 36 / Math.max(count, 1));
  /** How far the outer cards sink below the middle ones. */
  const droop = (i: number) => Math.min(18, Math.abs(i - middle) * tilt * 1.2);
  // Tall enough for the lift on top, the droop and tilt overhang at the bottom: nothing gets clipped.
  const handHeight = 24 + cardWidth * 1.5 + droop(0) + cardWidth * 0.14 + 6;

  return (
    <div
      ref={(element) => {
        containerRef.current = element;
        anchorRef("hand")(element);
      }}
      className="no-scrollbar relative w-full overflow-x-auto overflow-y-visible"
      style={{ "--card-w": `${cardWidth}px` } as CSSProperties}
    >
      <div
        className="relative mx-auto"
        style={{ width: cardWidth + step * Math.max(count - 1, 0) + 8, height: handHeight, minWidth: "100%" }}
      >
        <div
          className="absolute top-6 left-1/2"
          style={{ width: cardWidth + step * Math.max(count - 1, 0), transform: "translateX(-50%)" }}
        >
          <AnimatePresence initial={false}>
            {sorted.map((card, i) => {
              const canPlay = playable.has(card.id);
              const isSelected = selected.has(card.id);
              const isRaised = card.id === raised;
              const offset = i - middle;
              return (
                <motion.div
                  key={card.id}
                  className="absolute top-0"
                  // A lifted card comes to the front, so it's shown whole even in a tight fan.
                  style={{ zIndex: isRaised ? count : i, transformOrigin: "50% 140%" }}
                  initial={false}
                  animate={{
                    left: i * step,
                    rotate: offset * tilt,
                    y: droop(i) - (isSelected || isRaised ? 26 : canPlay && highlight ? 10 : 0),
                  }}
                  exit={{ opacity: 0, scale: 0.6, transition: { duration: 0.12 } }}
                  transition={{ type: "spring", stiffness: 380, damping: 30 }}
                >
                  <HandCard
                    card={card}
                    index={i}
                    dim={highlight && !canPlay}
                    glow={card.id === drawnCardId}
                    selected={isSelected || isRaised}
                    onTap={onTap}
                  />
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}

function HandCard({
  card,
  index,
  dim,
  glow,
  selected,
  onTap,
}: {
  card: Card;
  index: number;
  dim: boolean;
  glow: boolean;
  selected: boolean;
  onTap: (card: Card) => void;
}) {
  const [scope, animate] = useAnimate<HTMLButtonElement>();

  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once, when the card arrives
  useLayoutEffect(() => {
    const element = scope.current;
    const deck = anchorRect("deck");
    if (!element || !deck) return;
    const offset = offsetBetween(deck, element.getBoundingClientRect());
    const delay = isDealing() ? index * 0.07 : 0;
    element.style.opacity = "0";
    void animate(
      element,
      { x: [offset.x, 0], y: [offset.y, 0], rotate: [-25, 0], scale: [0.7, 1], opacity: [1, 1], rotateY: [180, 0] },
      { duration: 0.5, delay, ease: [0.2, 0.8, 0.3, 1] },
    );
  }, []);

  return (
    <button
      ref={scope}
      type="button"
      onClick={(event) => {
        rememberPlayedFrom(card.id, event.currentTarget.getBoundingClientRect());
        onTap(card);
      }}
      className={cn(
        "block cursor-pointer rounded-[calc(var(--card-w)/10)] transition-[filter,box-shadow] duration-200 [perspective:600px]",
        dim && "brightness-[0.55] saturate-[0.7]",
        glow && "shadow-[0_0_0_4px_var(--color-sun),0_0_24px_var(--color-sun)]",
        selected && "shadow-[0_0_0_4px_white,0_0_20px_white]",
      )}
    >
      <PlayingCard card={card} />
    </button>
  );
}
