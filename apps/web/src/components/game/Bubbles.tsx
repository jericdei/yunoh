"use client";

import type { ChatMessage } from "@yunoh/shared";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { anchorRect } from "./anchors";
import { useGameEvent, useRoom } from "./RoomContext";

/** Keeps a bubble this far from the screen edges (half its max width, plus a margin). */
const EDGE_PX = 120;
const FLOAT_MS = 1_600;

interface Spot {
  /** Bubble's horizontal center, kept on screen. */
  x: number;
  /** The anchor's horizontal center, where the tail points. */
  tailX: number;
  /** Edge of the anchor the bubble sits against. */
  y: number;
  /** Anchors in the top half get the bubble below them, the rest above. */
  below: boolean;
}

interface Bubble extends Spot {
  playerId: string;
  messageId: number;
  text: string;
}

interface Float extends Spot {
  id: number;
  emoji: string;
  drift: number;
}

let floatSeq = 0;

/** Where a player is on screen: their seat (or lobby tile), or your own hand during a round. */
function spotFor(playerId: string, selfId: string): Spot | null {
  const rect = anchorRect(`seat:${playerId}`) ?? (playerId === selfId ? anchorRect("hand") : null);
  if (!rect || rect.width === 0) return null;
  const tailX = rect.left + rect.width / 2;
  const below = rect.top + rect.height / 2 < window.innerHeight / 2;
  const x = Math.min(Math.max(tailX, EDGE_PX), window.innerWidth - EDGE_PX);
  return { x, tailX, y: below ? rect.bottom : rect.top, below };
}

/** How long a chat bubble stays: long enough to read it. */
function readingTime(text: string): number {
  return Math.min(2_500 + text.length * 45, 7_000);
}

/**
 * Comic speech bubbles next to whoever just chatted, and reaction emojis bursting out of their
 * avatar. Purely decorative: the chat itself has every message.
 */
export function Bubbles() {
  const { chat, room } = useRoom();
  const selfId = room.selfId;
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const [floats, setFloats] = useState<Float[]>([]);

  // New chat messages (not the history sent on join) pop up as bubbles, one per player.
  const lastId = useRef<number | null>(null);
  useEffect(() => {
    const previous = lastId.current;
    lastId.current = chat.at(-1)?.id ?? 0;
    if (previous === null) return;
    const fresh = chat.filter((m) => m.id > previous);
    const latestPerPlayer = new Map<string, ChatMessage>();
    for (const message of fresh) latestPerPlayer.set(message.playerId, message);
    for (const message of latestPerPlayer.values()) {
      const spot = spotFor(message.playerId, selfId);
      if (!spot) continue;
      const bubble: Bubble = { ...spot, playerId: message.playerId, messageId: message.id, text: message.text };
      setBubbles((prev) => [...prev.filter((b) => b.playerId !== message.playerId), bubble]);
      setTimeout(() => setBubbles((prev) => prev.filter((b) => b.messageId !== message.id)), readingTime(message.text));
    }
  }, [chat, selfId]);

  useGameEvent((event) => {
    if (event.kind !== "reaction") return;
    const spot = spotFor(event.playerId, selfId);
    if (!spot) return;
    const float: Float = { ...spot, x: spot.tailX, id: floatSeq++, emoji: event.emoji, drift: Math.random() - 0.5 };
    setFloats((prev) => [...prev.slice(-30), float]);
    setTimeout(() => setFloats((prev) => prev.filter((f) => f.id !== float.id)), FLOAT_MS);
  });

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-30">
      <AnimatePresence>
        {bubbles.map((bubble) => (
          <motion.div
            key={bubble.messageId}
            initial={{ opacity: 0, scale: 0.5 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.8 }}
            transition={{ type: "spring", damping: 16, stiffness: 380 }}
            // Grows out of the tail, like it's being said.
            className="absolute"
            style={{
              left: bubble.x,
              top: bubble.below ? bubble.y + 10 : undefined,
              bottom: bubble.below ? undefined : `calc(100% - ${bubble.y - 10}px)`,
              transformOrigin: `${bubble.tailX - bubble.x}px ${bubble.below ? "0%" : "100%"}`,
            }}
          >
            <div className="relative w-max max-w-56 -translate-x-1/2 rounded-2xl border-2 border-felt-950 bg-white px-3 py-1.5 text-sm font-semibold text-felt-950 shadow-[3px_3px_0_0_rgba(5,19,15,0.8)]">
              <p className="line-clamp-3 break-words">{bubble.text}</p>
              {/* The tail, pointing at the speaker. */}
              <span
                className={
                  bubble.below
                    ? "absolute -top-[7px] size-3 rotate-45 border-t-2 border-l-2 border-felt-950 bg-white"
                    : "absolute -bottom-[7px] size-3 rotate-45 border-r-2 border-b-2 border-felt-950 bg-white"
                }
                style={{ left: `calc(50% + ${bubble.tailX - bubble.x}px - 6px)` }}
              />
            </div>
          </motion.div>
        ))}
      </AnimatePresence>

      {floats.map((float) => (
        <span
          key={float.id}
          className="absolute -translate-1/2"
          style={{ left: float.x, top: float.below ? float.y - 24 : float.y + 24 }}
        >
          <motion.span
            initial={{ opacity: 0, scale: 0.4, x: 0, y: 0 }}
            animate={{
              opacity: [0, 1, 1, 0],
              scale: [0.4, 1.4, 1.2, 1],
              x: float.drift * 70,
              // Up from your hand at the bottom, down into the table from the seats at the top.
              y: float.below ? 110 : -130,
            }}
            transition={{
              duration: FLOAT_MS / 1000,
              ease: "easeOut",
              opacity: { duration: FLOAT_MS / 1000, times: [0, 0.15, 0.7, 1] },
              scale: { duration: FLOAT_MS / 1000, times: [0, 0.15, 0.7, 1] },
            }}
            className="block text-4xl drop-shadow-[0_2px_3px_rgba(0,0,0,0.5)]"
          >
            {float.emoji}
          </motion.span>
        </span>
      ))}
    </div>
  );
}
