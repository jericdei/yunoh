"use client";

import type { Card } from "@yunoh/shared";
import { motion } from "motion/react";
import { CardBack, PlayingCard } from "@/components/cards/PlayingCard";

const SHOWCASE: Card[] = [
  { id: "s1", kind: "number", color: "red", value: 7 },
  { id: "s2", kind: "skip", color: "yellow", value: null },
  { id: "s3", kind: "wild4", color: null, value: null },
  { id: "s4", kind: "reverse", color: "green", value: null },
  { id: "s5", kind: "draw2", color: "blue", value: null },
];

/** A fan of cards dealt onto the home screen. */
export function CardFan() {
  const middle = (SHOWCASE.length - 1) / 2;
  return (
    <div className="relative flex h-44 items-end justify-center [--card-w:84px] sm:h-52 sm:justify-start sm:pl-10 sm:[--card-w:100px]">
      <motion.div
        className="absolute bottom-2 left-1/2 -ml-28 sm:left-0 sm:ml-0"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0, rotate: -18 }}
      >
        <CardBack />
      </motion.div>
      {SHOWCASE.map((card, i) => (
        <motion.div
          key={card.id}
          className="-ml-12 first:ml-0 sm:-ml-14"
          style={{ transformOrigin: "50% 120%" }}
          initial={{ opacity: 0, y: 80, rotate: 0, x: -120 }}
          animate={{ opacity: 1, y: Math.abs(i - middle) * 8, rotate: (i - middle) * 9, x: 0 }}
          whileHover={{ y: -18, transition: { duration: 0.15 } }}
          transition={{ delay: 0.15 + i * 0.09, type: "spring", stiffness: 220, damping: 18 }}
        >
          <PlayingCard card={card} />
        </motion.div>
      ))}
    </div>
  );
}
