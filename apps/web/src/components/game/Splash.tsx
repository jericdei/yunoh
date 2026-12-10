"use client";

import type { GameEvent } from "@yunoh/shared";
import { AnimatePresence, motion } from "motion/react";
import { useRef, useState } from "react";
import { COLOR_HEX } from "@/components/cards/PlayingCard";
import { playerName, useGameEvent, useRoom } from "./RoomContext";
import { MEDALS, placeLabel } from "./Seats";

interface SplashContent {
  id: number;
  title: string;
  subtitle: string;
  style: "call" | "caught" | "finish" | "challenge" | "color" | "flip";
  color?: string;
}

/** The big moments, shouted across the middle of the screen. */
export function Splash() {
  const { room } = useRoom();
  const [content, setContent] = useState<SplashContent | null>(null);
  const seq = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const show = (next: Omit<SplashContent, "id">, ms = 1400) => {
    clearTimeout(timer.current);
    setContent({ ...next, id: ++seq.current });
    timer.current = setTimeout(() => setContent(null), ms);
  };

  useGameEvent((event) => {
    const name = (id: string) => playerName(room, id);
    switch (event.kind) {
      case "call":
        return show({
          title: "YUNOH!",
          subtitle:
            event.playerId === room.selfId ? "You're down to one card" : `${name(event.playerId)} is down to one card`,
          style: "call",
        });
      case "caught":
        return show(
          {
            title: "CAUGHT!",
            subtitle: `${name(event.byId)} caught ${event.playerId === room.selfId ? "you" : name(event.playerId)}: +2 cards`,
            style: "caught",
          },
          1800,
        );
      case "finish":
        return show(
          {
            title: `${MEDALS[event.place - 1] ?? "🏁"} ${placeLabel(event.place)}!`,
            subtitle: event.playerId === room.selfId ? "You're out!" : `${name(event.playerId)} is out!`,
            style: "finish",
          },
          1800,
        );
      case "challenge":
        return show(
          {
            title: event.success ? "BUSTED!" : "NICE TRY!",
            subtitle: challengeOutcome(event, name),
            style: "challenge",
          },
          2000,
        );
      case "flip":
        return show(
          {
            title: "FLIP!",
            subtitle: `${name(event.playerId)} turned everything to the ${event.side} side`,
            style: "flip",
            color: event.side === "dark" ? "#ad7bff" : "#ffe266",
          },
          1600,
        );
      case "mercy":
        return show(
          {
            title: "NO MERCY!",
            subtitle:
              event.playerId === room.selfId
                ? "25 cards: you're out this round"
                : `${name(event.playerId)} hit 25 cards and is out`,
            style: "caught",
          },
          2000,
        );
      case "swap":
        return show({
          title: "SWAP!",
          subtitle: `${name(event.playerId)} swapped hands with ${event.targetId === room.selfId ? "you" : name(event.targetId)}`,
          style: "challenge",
        });
      case "rotate":
        return show({
          title: "PASS IT ON!",
          subtitle: "Every hand moved to the next player",
          style: "challenge",
        });
      case "color":
        return show({
          title: event.color.toUpperCase(),
          subtitle: `${name(event.playerId)} picked`,
          style: "color",
          color: COLOR_HEX[event.color],
        });
    }
  });

  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-0 z-30 grid place-items-center">
      <AnimatePresence>
        {content && (
          <motion.div
            key={content.id}
            className="text-center"
            initial={{ scale: 0.2, rotate: -15, opacity: 0 }}
            animate={{ scale: 1, rotate: -6, opacity: 1 }}
            exit={{ scale: 1.4, opacity: 0, transition: { duration: 0.25 } }}
            transition={{ type: "spring", stiffness: 300, damping: 14 }}
          >
            <p
              className={
                content.style === "call"
                  ? "font-display text-7xl font-extrabold text-sun italic [paint-order:stroke] [-webkit-text-stroke:10px_#b3140f] drop-shadow-[0_8px_0_rgba(0,0,0,0.4)] sm:text-8xl"
                  : content.style === "caught"
                    ? "font-display text-6xl font-extrabold text-coral italic [paint-order:stroke] [-webkit-text-stroke:8px_#05130f] sm:text-7xl"
                    : "font-display text-5xl font-extrabold text-white italic [paint-order:stroke] [-webkit-text-stroke:8px_#05130f] sm:text-6xl"
              }
              style={content.color ? { color: content.color } : undefined}
            >
              {content.title}
            </p>
            <p className="mt-2 inline-block rounded-full bg-felt-950/85 px-4 py-1.5 text-sm font-bold ring-1 ring-white/10">
              {content.subtitle}
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function challengeOutcome(event: Extract<GameEvent, { kind: "challenge" }>, name: (id: string) => string): string {
  const card = event.card ?? "wild4";
  const label = card === "wild2" ? "Wild +2" : card === "wildColor" ? "Wild Draw Color" : "+4";
  if (card === "wildColor") {
    return event.success
      ? `${name(event.targetId)} bluffed the ${label} and draws until the color`
      : `The ${label} was fair: ${name(event.challengerId)} draws until the color, plus 2`;
  }
  const penalty = card === "wild2" ? 2 : 4;
  return event.success
    ? `${name(event.targetId)} bluffed the ${label} and draws ${penalty}`
    : `The ${label} was fair: ${name(event.challengerId)} draws ${penalty + 2}`;
}
