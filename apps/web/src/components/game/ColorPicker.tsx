"use client";

import type { CardColor } from "@yunoh/shared";
import { motion } from "motion/react";
import { COLOR_HEX } from "@/components/cards/PlayingCard";

/** Four big wedges to pick the color of a wild card (the colors of the side in play). */
export function ColorPicker({
  colors,
  title = "Pick a color",
  hint,
  onPick,
  onCancel,
}: {
  colors: readonly CardColor[];
  title?: string;
  hint?: string;
  onPick: (color: CardColor) => void;
  onCancel?: () => void;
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
        className="space-y-4 text-center"
        initial={{ scale: 0.6, rotate: -90 }}
        animate={{ scale: 1, rotate: 0 }}
        exit={{ scale: 0.6, rotate: 90 }}
        transition={{ type: "spring", stiffness: 260, damping: 20 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div>
          <p className="font-display text-2xl font-extrabold">{title}</p>
          {hint && <p className="text-sm text-white/60">{hint}</p>}
        </div>
        <div className="grid size-64 grid-cols-2 gap-2 overflow-hidden rounded-full p-2 ring-8 ring-white sm:size-72">
          {colors.map((color, i) => (
            <motion.button
              key={color}
              type="button"
              aria-label={color}
              onClick={() => onPick(color)}
              whileHover={{ scale: 1.06 }}
              whileTap={{ scale: 0.92 }}
              className="cursor-pointer shadow-[inset_0_-8px_0_rgba(0,0,0,0.2)]"
              style={{
                backgroundColor: COLOR_HEX[color],
                borderRadius: ["100% 0 0 0", "0 100% 0 0", "0 0 0 100%", "0 0 100% 0"][i],
              }}
            />
          ))}
        </div>
        {onCancel && (
          <button type="button" onClick={onCancel} className="text-sm font-semibold text-white/60 hover:text-white">
            Cancel
          </button>
        )}
      </motion.div>
    </motion.div>
  );
}
