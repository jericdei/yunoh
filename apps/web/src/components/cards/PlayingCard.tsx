import { type CardColor, type CardFace, drawPenalty } from "@yunoh/shared";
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
  // The dark side (Flip mode).
  pink: { base: "#e8338f", light: "#ff74b8", deep: "#7d0f48" },
  teal: { base: "#10a99a", light: "#4fe0cf", deep: "#06564e" },
  orange: { base: "#f2711c", light: "#ffa25c", deep: "#8a3504" },
  purple: { base: "#7d3fd8", light: "#ad7bff", deep: "#3c147a" },
  wild: { base: "#1a1824", light: "#3a3550", deep: "#000000" },
};

export const COLOR_HEX = Object.fromEntries(
  Object.entries(FACE_COLORS).map(([color, face]) => [color, face.base]),
) as Record<CardColor, string>;

const conic = (colors: [CardColor, CardColor, CardColor, CardColor]) =>
  `conic-gradient(from -45deg, ${COLOR_HEX[colors[0]]} 0 25%, ${COLOR_HEX[colors[1]]} 0 50%, ${COLOR_HEX[colors[2]]} 0 75%, ${COLOR_HEX[colors[3]]} 0)`;
const WILD_CONIC = conic(["red", "blue", "yellow", "green"]);
const DARK_WILD_CONIC = conic(["pink", "purple", "orange", "teal"]);
/** The frame and medallion of dark-side cards. */
const DARK_INK = "#16121e";

interface CardShellProps {
  className?: string;
  style?: CSSProperties;
  /** Dark-side cards (Flip mode) have a black frame. */
  dark?: boolean;
  children: ReactNode;
}

function CardShell({ className, style, dark, children }: CardShellProps) {
  return (
    <div
      className={cn(
        "relative h-[calc(var(--card-w)*1.5)] w-(--card-w) shrink-0 rounded-[0.95em] p-[0.42em] text-[calc(var(--card-w)/10)] shadow-[0_0.25em_0.6em_rgba(0,0,0,0.35)] select-none",
        dark ? "bg-[#16121e] ring-1 ring-white/25 ring-inset" : "bg-white",
        className,
      )}
      style={style}
    >
      {children}
    </div>
  );
}

export function PlayingCard({ card, className, style }: { card: CardFace; className?: string; style?: CSSProperties }) {
  const face = FACE_COLORS[card.color ?? "wild"];
  const vars = {
    "--face": face.base,
    "--face-light": face.light,
    "--face-deep": face.deep,
    "--wild": card.dark ? DARK_WILD_CONIC : WILD_CONIC,
  } as CSSProperties;

  return (
    <CardShell className={className} style={{ ...vars, ...style }} dark={card.dark}>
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
function Corner({ card, className }: { card: CardFace; className?: string }) {
  return (
    <div
      className={cn(
        "absolute font-display text-[1.75em] leading-none font-extrabold text-white italic [paint-order:stroke] [-webkit-text-stroke:0.14em_var(--face-deep)]",
        className,
      )}
    >
      {card.kind === "number" && <NumberGlyph value={card.value ?? 0} />}
      {card.kind === "draw1" && "+1"}
      {(card.kind === "draw2" || card.kind === "wild2") && "+2"}
      {(card.kind === "wild4" || card.kind === "draw4" || card.kind === "wildReverse4") && "+4"}
      {card.kind === "wild6" && "+6"}
      {card.kind === "wild10" && <span className="text-[0.85em]">+10</span>}
      {card.kind === "wildRoulette" && "?"}
      {card.kind === "discardAll" && (
        <DiscardAllIcon className="size-[0.95em]" fill="white" outline="var(--face-deep)" />
      )}
      {card.kind === "draw5" && "+5"}
      {card.kind === "skip" && <SkipIcon className="size-[0.9em]" stroke="white" outline="var(--face-deep)" />}
      {card.kind === "skipAll" && <SkipAllIcon className="size-[0.9em]" stroke="white" outline="var(--face-deep)" />}
      {card.kind === "reverse" && <ReverseIcon className="size-[0.9em]" fill="white" outline="var(--face-deep)" />}
      {card.kind === "flip" && (
        <FlipIcon className="size-[0.95em]" fill="white" other={DARK_INK} outline="var(--face-deep)" />
      )}
      {card.kind === "wild" && (
        <span
          className="block size-[0.8em] rounded-full ring-[0.08em] ring-white"
          style={{ background: "var(--wild)" }}
        />
      )}
      {card.kind === "wildColor" && (
        <span className="flex items-center">
          +
          <span
            className="ml-[0.05em] block size-[0.6em] rounded-full ring-[0.08em] ring-white"
            style={{ background: "var(--wild)" }}
          />
        </span>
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

/** The big medallion in the middle with the card's symbol: white, or black on the dark side. */
function Center({ card }: { card: CardFace }) {
  const medallion = cn(
    "grid size-[6.6em] -rotate-12 place-items-center rounded-full shadow-[inset_0_-0.3em_0_rgba(0,0,0,0.12),0_0_0_0.3em_rgba(255,255,255,0.25)]",
    card.dark ? "bg-[#16121e]" : "bg-white",
  );

  if (card.kind === "wild" || card.kind === "wildColor") {
    return (
      <div className={cn(medallion, "p-[0.45em]")}>
        <div
          className="grid size-full place-items-center rounded-full shadow-[inset_0_0_0_0.2em_rgba(0,0,0,0.15)]"
          style={{ background: "var(--wild)" }}
        >
          {card.kind === "wildColor" && (
            <span className="rotate-12 font-display text-[3.4em] leading-none font-extrabold text-white italic [paint-order:stroke] [-webkit-text-stroke:0.1em_#000]">
              +?
            </span>
          )}
        </div>
      </div>
    );
  }
  if (card.kind === "wildReverse4" || card.kind === "wild10" || card.kind === "wildRoulette") {
    return (
      <div className={cn(medallion, "p-[0.45em]")}>
        <div
          className="grid size-full place-items-center rounded-full shadow-[inset_0_0_0_0.2em_rgba(0,0,0,0.15)]"
          style={{ background: "var(--wild)" }}
        >
          <div className="rotate-12">
            {card.kind === "wildReverse4" && <ReverseIcon className="size-[4em]" fill="white" outline="#000" />}
            {card.kind !== "wildReverse4" && (
              <span className="font-display text-[3.2em] leading-none font-extrabold text-white italic [paint-order:stroke] [-webkit-text-stroke:0.1em_#000]">
                {card.kind === "wild10" ? "+10" : "?"}
              </span>
            )}
          </div>
        </div>
      </div>
    );
  }
  if (card.kind === "wild6") {
    return (
      <div className={medallion}>
        <MiniCards colors={["red", "blue", "yellow", "green", "red", "blue"]} />
      </div>
    );
  }
  if (card.kind === "discardAll") {
    return (
      <div className={medallion}>
        <div className="rotate-12 text-(--face)">
          <DiscardAllIcon className="size-[4.6em]" fill="var(--face)" outline="var(--face-deep)" />
        </div>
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
  if (card.kind === "wild2") {
    return (
      <div className={medallion}>
        <MiniCards colors={["yellow", "blue"]} />
      </div>
    );
  }
  if (card.kind === "draw1" || card.kind === "draw2" || card.kind === "draw4" || card.kind === "draw5") {
    const count = drawPenalty(card);
    return (
      <div className={medallion}>
        <MiniCards colors={Array.from({ length: count }, () => card.color!)} />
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
        {card.kind === "skipAll" && (
          <SkipAllIcon className="size-[4.6em]" stroke="var(--face)" outline="var(--face-deep)" />
        )}
        {card.kind === "flip" && (
          <FlipIcon
            className="size-[4.6em]"
            fill="var(--face)"
            other={card.dark ? "white" : DARK_INK}
            outline="var(--face-deep)"
          />
        )}
        {card.kind === "reverse" && (
          <ReverseIcon className="size-[4.4em]" fill="var(--face)" outline="var(--face-deep)" />
        )}
      </div>
    </div>
  );
}

/** Small overlapping cards: the picture on +2 and +4 cards. */
function MiniCards({ colors }: { colors: CardColor[] }) {
  const spread = colors.length === 1 ? 0 : colors.length === 2 ? 0.9 : colors.length === 4 ? 0.7 : 0.45;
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

/** Skip Everyone: the skip sign inside a ring of arrows going all the way round. */
export function SkipAllIcon({ className, stroke, outline }: { className?: string; stroke: string; outline: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden>
      <g strokeLinecap="round" fill="none">
        <circle cx="50" cy="50" r="22" stroke={outline} strokeWidth="18" />
        <line x1="35" y1="65" x2="65" y2="35" stroke={outline} strokeWidth="18" />
        <circle cx="50" cy="50" r="44" stroke={outline} strokeWidth="14" strokeDasharray="38 31" />
        <circle cx="50" cy="50" r="22" stroke={stroke} strokeWidth="9" />
        <line x1="35" y1="65" x2="65" y2="35" stroke={stroke} strokeWidth="9" />
        <circle cx="50" cy="50" r="44" stroke={stroke} strokeWidth="6" strokeDasharray="38 31" />
      </g>
    </svg>
  );
}

/** Discard All: a fan of cards dropping down together. */
export function DiscardAllIcon({ className, fill, outline }: { className?: string; fill: string; outline: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden>
      <g stroke={outline} strokeWidth="6" strokeLinejoin="round" style={{ paintOrder: "stroke" }}>
        <rect x="14" y="14" width="30" height="44" rx="6" fill={fill} transform="rotate(-18 29 36)" />
        <rect x="35" y="10" width="30" height="44" rx="6" fill={fill} />
        <rect x="56" y="14" width="30" height="44" rx="6" fill={fill} transform="rotate(18 71 36)" />
        <path d="M38 64 H62 V74 H74 L50 94 L26 74 H38 Z" fill={fill} />
      </g>
    </svg>
  );
}

/** Flip: a light card and a dark card, one turning over the other. */
export function FlipIcon({
  className,
  fill,
  other,
  outline,
}: {
  className?: string;
  fill: string;
  other: string;
  outline: string;
}) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden>
      <g stroke={outline} strokeWidth="7" strokeLinejoin="round" style={{ paintOrder: "stroke" }}>
        <rect x="16" y="26" width="36" height="54" rx="7" fill={other} transform="rotate(-16 34 53)" />
        <rect x="48" y="26" width="36" height="54" rx="7" fill={fill} transform="rotate(16 66 53)" />
        <path d="M24 20 Q50 0 76 16 L80 8 L86 28 L66 28 L72 21 Q50 9 30 25 Z" fill={fill} />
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
