import type { Card, CardColor } from "@yunoh/shared";
import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * Card art, drawn with CSS and SVG. Everything inside is sized in `em`, and the card's font size
 * is a tenth of its width (`--card-w`), so one variable scales the whole card.
 */

export const FACE_COLORS: Record<CardColor | "wild", { base: string; light: string; deep: string }> = {
  red: { base: "#e5322c", light: "#ff6a55", deep: "#8f1512" },
  yellow: { base: "#f6c21b", light: "#ffe266", deep: "#a26d00" },
  green: { base: "#27a74a", light: "#5fd67b", deep: "#11612a" },
  blue: { base: "#1e78dc", light: "#58a9ff", deep: "#0d3f86" },
  wild: { base: "#1a1824", light: "#3a3550", deep: "#000000" },
};

export const COLOR_HEX: Record<CardColor, string> = {
  red: FACE_COLORS.red.base,
  yellow: FACE_COLORS.yellow.base,
  green: FACE_COLORS.green.base,
  blue: FACE_COLORS.blue.base,
};

const WILD_CONIC = `conic-gradient(from -45deg, ${COLOR_HEX.red} 0 25%, ${COLOR_HEX.blue} 0 50%, ${COLOR_HEX.yellow} 0 75%, ${COLOR_HEX.green} 0)`;

interface CardShellProps {
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}

function CardShell({ className, style, children }: CardShellProps) {
  return (
    <div
      className={cn(
        "relative h-[calc(var(--card-w)*1.5)] w-(--card-w) shrink-0 rounded-[0.95em] bg-white p-[0.42em] text-[calc(var(--card-w)/10)] shadow-[0_0.25em_0.6em_rgba(0,0,0,0.35)] select-none",
        className,
      )}
      style={style}
    >
      {children}
    </div>
  );
}

export function PlayingCard({ card, className, style }: { card: Card; className?: string; style?: CSSProperties }) {
  const face = FACE_COLORS[card.color ?? "wild"];
  const vars = { "--face": face.base, "--face-light": face.light, "--face-deep": face.deep } as CSSProperties;

  return (
    <CardShell className={className} style={{ ...vars, ...style }}>
      <div
        className="relative size-full overflow-hidden rounded-[0.62em]"
        style={{
          background: "radial-gradient(circle at 28% 18%, var(--face-light), var(--face) 55%, var(--face-deep) 130%)",
        }}
      >
        {/* Diagonal sheen */}
        <div className="absolute inset-0 bg-[repeating-linear-gradient(135deg,rgba(255,255,255,0.07)_0_0.5em,transparent_0.5em_1.3em)]" />
        <Corner card={card} className="top-[0.35em] left-[0.45em]" />
        <Corner card={card} className="right-[0.45em] bottom-[0.35em] rotate-180" />
        <div className="absolute inset-0 grid place-items-center">
          <Center card={card} />
        </div>
      </div>
    </CardShell>
  );
}

/** The outlined white glyph shown in two corners. */
function Corner({ card, className }: { card: Card; className?: string }) {
  return (
    <div
      className={cn(
        "absolute font-display text-[1.75em] leading-none font-extrabold text-white italic [paint-order:stroke] [-webkit-text-stroke:0.14em_var(--face-deep)]",
        className,
      )}
    >
      {card.kind === "number" && <NumberGlyph value={card.value ?? 0} />}
      {card.kind === "draw2" && "+2"}
      {card.kind === "wild4" && "+4"}
      {card.kind === "skip" && <SkipIcon className="size-[0.9em]" stroke="white" outline="var(--face-deep)" />}
      {card.kind === "reverse" && <ReverseIcon className="size-[0.9em]" fill="white" outline="var(--face-deep)" />}
      {card.kind === "wild" && (
        <span className="block size-[0.8em] rounded-full ring-[0.08em] ring-white" style={{ background: WILD_CONIC }} />
      )}
    </div>
  );
}

function NumberGlyph({ value }: { value: number }) {
  // 6 and 9 are underlined so they read the same upside down.
  return (
    <span className={cn((value === 6 || value === 9) && "underline decoration-[0.08em] underline-offset-[0.08em]")}>
      {value}
    </span>
  );
}

/** The big white medallion in the middle with the card's symbol. */
function Center({ card }: { card: Card }) {
  const medallion =
    "grid size-[6.6em] -rotate-12 place-items-center rounded-full bg-white shadow-[inset_0_-0.3em_0_rgba(0,0,0,0.12),0_0_0_0.3em_rgba(255,255,255,0.25)]";

  if (card.kind === "wild") {
    return (
      <div className={cn(medallion, "p-[0.45em]")}>
        <div
          className="size-full rounded-full shadow-[inset_0_0_0_0.2em_rgba(0,0,0,0.15)]"
          style={{ background: WILD_CONIC }}
        />
      </div>
    );
  }
  if (card.kind === "wild4") {
    return (
      <div className={medallion}>
        <MiniCards colors={["red", "blue", "yellow", "green"]} />
      </div>
    );
  }
  if (card.kind === "draw2") {
    return (
      <div className={medallion}>
        <MiniCards colors={[card.color!, card.color!]} />
      </div>
    );
  }
  return (
    <div className={medallion}>
      <div className="rotate-12 text-(--face) drop-shadow-[0_0.12em_0_var(--face-deep)]">
        {card.kind === "number" && (
          <span className="font-display text-[4.6em] leading-none font-extrabold italic [paint-order:stroke] [-webkit-text-stroke:0.07em_var(--face-deep)]">
            <NumberGlyph value={card.value ?? 0} />
          </span>
        )}
        {card.kind === "skip" && <SkipIcon className="size-[4.4em]" stroke="var(--face)" outline="var(--face-deep)" />}
        {card.kind === "reverse" && (
          <ReverseIcon className="size-[4.4em]" fill="var(--face)" outline="var(--face-deep)" />
        )}
      </div>
    </div>
  );
}

/** Small overlapping cards: the picture on +2 and +4 cards. */
function MiniCards({ colors }: { colors: CardColor[] }) {
  const spread = colors.length === 2 ? 0.9 : 0.7;
  return (
    <div className="relative h-[3.6em] w-[2.4em] rotate-12">
      {colors.map((color, i) => {
        const offset = (i - (colors.length - 1) / 2) * spread;
        return (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: static decoration
            key={i}
            className="absolute inset-0 rounded-[0.3em] border-[0.18em] border-white shadow-[0_0.1em_0.25em_rgba(0,0,0,0.4)]"
            style={{
              background: COLOR_HEX[color],
              transform: `translate(${offset}em, ${-offset * 0.5}em) rotate(${offset * 8}deg)`,
            }}
          />
        );
      })}
    </div>
  );
}

export function SkipIcon({ className, stroke, outline }: { className?: string; stroke: string; outline: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden>
      <g strokeLinecap="round" fill="none">
        <circle cx="50" cy="50" r="34" stroke={outline} strokeWidth="24" />
        <line x1="27" y1="73" x2="73" y2="27" stroke={outline} strokeWidth="24" />
        <circle cx="50" cy="50" r="34" stroke={stroke} strokeWidth="13" />
        <line x1="27" y1="73" x2="73" y2="27" stroke={stroke} strokeWidth="13" />
      </g>
    </svg>
  );
}

const REVERSE_ARROW = "M18 60 V42 Q18 26 34 26 H58 V12 L84 36 L58 60 V46 H38 V60 Z";

export function ReverseIcon({ className, fill, outline }: { className?: string; fill: string; outline: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden>
      <g stroke={outline} strokeWidth="7" strokeLinejoin="round" fill={fill} style={{ paintOrder: "stroke" }}>
        <path d={REVERSE_ARROW} transform="translate(0 -6)" />
        <path d={REVERSE_ARROW} transform="rotate(180 50 50) translate(0 -6)" />
      </g>
    </svg>
  );
}

/** The back of a card: a dark face with the game's wordmark across it. */
export function CardBack({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <CardShell className={className} style={style}>
      <div className="relative size-full overflow-hidden rounded-[0.62em] bg-[radial-gradient(circle_at_50%_40%,#5a1518,#1a0507_75%)]">
        <div className="absolute inset-0 bg-[repeating-linear-gradient(45deg,rgba(255,255,255,0.05)_0_0.35em,transparent_0.35em_0.9em)]" />
        <div className="absolute inset-[0.5em] rounded-[0.45em] border-[0.12em] border-white/15" />
        <div className="absolute inset-0 grid place-items-center">
          <div className="-rotate-[28deg] rounded-[0.6em] bg-black/70 px-[0.45em] py-[0.15em] shadow-[0_0_0_0.15em_var(--color-sun)]">
            <span className="bg-gradient-to-r from-sun to-coral bg-clip-text font-display text-[2.1em] leading-none font-extrabold tracking-tight text-transparent italic">
              yunoh
            </span>
          </div>
        </div>
      </div>
    </CardShell>
  );
}
