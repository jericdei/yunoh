"use client";

import { motion } from "motion/react";
import { useState } from "react";
import { CardBack } from "@/components/cards/PlayingCard";
import { type AnchorKey, anchorRect, center, markDealt } from "./anchors";
import { useGameEvent, useRoom } from "./RoomContext";

interface Flight {
  id: number;
  from: { x: number; y: number };
  to: { x: number; y: number };
  delay: number;
}

let flightSeq = 0;
/** Cards drawn by other players fly from the deck to their seat (a few at most, it's a hint). */
const MAX_PER_DRAW = 6;

export function FlyLayer() {
  const { room } = useRoom();
  const [flights, setFlights] = useState<Flight[]>([]);

  const launch = (target: AnchorKey, count: number, stagger: number, baseDelay = 0) => {
    const deck = anchorRect("deck");
    const seat = anchorRect(target);
    if (!deck || !seat) return;
    const from = center(deck);
    const to = center(seat);
    const added = Array.from({ length: Math.min(count, MAX_PER_DRAW) }, (_, i) => ({
      id: flightSeq++,
      from,
      to,
      delay: baseDelay + i * stagger,
    }));
    setFlights((prev) => [...prev, ...added]);
  };

  useGameEvent((event) => {
    if (event.kind === "deal") {
      markDealt();
      // The table mounts with the new state, just after this event: wait a frame for the deck.
      setTimeout(() => {
        const others = room.players.filter((p) => p.id !== room.selfId);
        others.forEach((p, seat) => {
          launch(`seat:${p.id}`, 3, 0.12, seat * 0.05);
        });
      }, 60);
    } else if (event.kind === "draw" && event.playerId !== room.selfId) {
      launch(`seat:${event.playerId}`, event.count, 0.08);
    }
  });

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-30 [--card-w:44px]">
      {flights.map((flight) => (
        <motion.div
          key={flight.id}
          className="absolute top-0 left-0"
          initial={{ x: flight.from.x - 22, y: flight.from.y - 33, rotate: 0, scale: 1.2, opacity: 1 }}
          animate={{ x: flight.to.x - 22, y: flight.to.y - 33, rotate: 200, scale: 0.5, opacity: [1, 1, 0] }}
          transition={{ duration: 0.55, delay: flight.delay, ease: [0.3, 0.7, 0.4, 1] }}
          onAnimationComplete={() => setFlights((prev) => prev.filter((f) => f.id !== flight.id))}
        >
          <CardBack />
        </motion.div>
      ))}
    </div>
  );
}
