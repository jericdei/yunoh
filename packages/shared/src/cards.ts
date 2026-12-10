/**
 * The deck and the rules every client and the server agree on. The server is the only one that
 * enforces them; clients use the same helpers to highlight which cards can be played.
 */

/** The classic deck's colors, which are also the light side's in Flip mode. */
export const CARD_COLORS = ["red", "yellow", "green", "blue"] as const;
/** The dark side's colors (Flip mode). */
export const DARK_COLORS = ["pink", "teal", "orange", "purple"] as const;
export const ALL_COLORS = [...CARD_COLORS, ...DARK_COLORS] as const;
export type CardColor = (typeof ALL_COLORS)[number];

export type GameMode = "classic" | "flip" | "noMercy";
/** Which side of the double-sided Flip cards is in play. Classic games are always on "light". */
export type Side = "light" | "dark";

export const colorsOf = (side: Side): readonly CardColor[] => (side === "dark" ? DARK_COLORS : CARD_COLORS);

export type CardKind =
  | "number"
  | "skip"
  | "reverse"
  | "draw2"
  | "wild"
  | "wild4"
  // Flip mode, light side
  | "draw1"
  | "flip"
  | "wild2"
  // Flip mode, dark side
  | "draw5"
  | "skipAll"
  | "wildColor"
  // No Mercy mode (with skip, reverse, draw2 and skipAll)
  | "draw4"
  | "discardAll"
  | "wildReverse4"
  | "wild6"
  | "wild10"
  | "wildRoulette";

/** No Mercy: holding this many cards knocks you out of the round. */
export const MERCY_LIMIT = 25;

/** What one side of a card shows. */
export interface CardFace {
  kind: CardKind;
  /** `null` for wild cards: their color is chosen when they're played. */
  color: CardColor | null;
  /** 0–9 for number cards, `null` otherwise. */
  value: number | null;
  /** A dark-side face (Flip mode). */
  dark?: boolean;
}

export interface Card extends CardFace {
  /** Unique within a deck, so a card can be followed as it moves between piles. */
  id: string;
  /**
   * Flip mode: the other side of the card. Only the server and the players who can see that side
   * (everyone but the holder) get it.
   */
  back?: CardFace;
}

/** The rule toggles a host can change. */
export interface HouseRules {
  mode: GameMode;
  /** +2 can be answered with another +2 (never on top of a +4). */
  stackDrawTwo: boolean;
  /** +4 can be answered with another +4 (and can top a +2 chain). */
  stackDrawFour: boolean;
  /** Several identical number cards (same color and number) can be played at once. */
  multiDrop: boolean;
}

/** Everything a card has to match against. */
export interface PlayContext {
  top: Card;
  /** The active color (a wild's chosen color, otherwise the top card's color). */
  color: CardColor | null;
  /** Cards the current player has to draw unless they stack. */
  pendingDraw: number;
  /** Facing a Wild Draw Color: draw until you get the active color (no stacking). */
  pendingColor: boolean;
  rules: HouseRules;
}

/**
 * The standard 108-card deck: per color one 0, two of 1–9, two of each action; 4 wilds and 4 wild +4s.
 * Big tables play with several decks shuffled together (card ids stay unique).
 */
export function createDeck(decks = 1): Card[] {
  const cards: Card[] = [];
  let n = 0;
  const add = (kind: CardKind, color: CardColor | null, value: number | null = null) =>
    cards.push({ id: `c${n++}`, kind, color, value });

  for (let deck = 0; deck < decks; deck++) addDeck(add);
  return cards;
}

function addDeck(add: (kind: CardKind, color: CardColor | null, value?: number | null) => void): void {
  for (const color of CARD_COLORS) {
    add("number", color, 0);
    for (let copy = 0; copy < 2; copy++) {
      for (let value = 1; value <= 9; value++) add("number", color, value);
      add("skip", color);
      add("reverse", color);
      add("draw2", color);
    }
  }
  for (let i = 0; i < 4; i++) {
    add("wild", null);
    add("wild4", null);
  }
}

/**
 * The Flip deck: 112 double-sided cards. Light side: per color two of 1–9, two Draw One, two
 * Reverse, two Skip and two Flip; 4 Wilds and 4 Wild Draw Two. Dark side: per color two of 1–9,
 * two Draw Five, two Reverse, two Skip Everyone and two Flip; 4 Wilds and 4 Wild Draw Color.
 * Which dark face is on the back of which light face is shuffled too.
 */
export function createFlipDeck(decks = 1, random: () => number = Math.random): Card[] {
  const cards: Card[] = [];
  let n = 0;
  for (let deck = 0; deck < decks; deck++) {
    const light = flipSide(CARD_COLORS, ["draw1", "reverse", "skip", "flip"], "wild2", false);
    const dark = flipSide(DARK_COLORS, ["draw5", "reverse", "skipAll", "flip"], "wildColor", true);
    for (let i = dark.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [dark[i], dark[j]] = [dark[j]!, dark[i]!];
    }
    for (const [i, face] of light.entries()) cards.push({ id: `c${n++}`, ...face, back: dark[i]! });
  }
  return cards;
}

function flipSide(colors: readonly CardColor[], actions: CardKind[], wildDraw: CardKind, dark: boolean): CardFace[] {
  const faces: CardFace[] = [];
  const add = (kind: CardKind, color: CardColor | null, value: number | null = null) =>
    faces.push(dark ? { kind, color, value, dark } : { kind, color, value });
  for (const color of colors) {
    for (let copy = 0; copy < 2; copy++) {
      for (let value = 1; value <= 9; value++) add("number", color, value);
      for (const kind of actions) add(kind, color);
    }
  }
  for (let i = 0; i < 4; i++) {
    add("wild", null);
    add(wildDraw, null);
  }
  return faces;
}

/**
 * The No Mercy deck: 168 cards. Per color two of 0–9, three each of +2, Skip, Reverse and
 * Discard All, two each of +4 and Skip Everyone; 8 Wild Reverse +4, 4 Wild +6, 4 Wild +10 and
 * 8 Wild Color Roulette. There are no plain Wilds.
 */
export function createNoMercyDeck(decks = 1): Card[] {
  const cards: Card[] = [];
  let n = 0;
  const add = (kind: CardKind, color: CardColor | null, value: number | null = null) =>
    cards.push({ id: `c${n++}`, kind, color, value });
  for (let deck = 0; deck < decks; deck++) {
    for (const color of CARD_COLORS) {
      for (let copy = 0; copy < 2; copy++) {
        for (let value = 0; value <= 9; value++) add("number", color, value);
        add("draw4", color);
        add("skipAll", color);
      }
      for (let copy = 0; copy < 3; copy++) {
        add("draw2", color);
        add("skip", color);
        add("reverse", color);
        add("discardAll", color);
      }
    }
    for (let i = 0; i < 4; i++) {
      add("wild6", null);
      add("wild10", null);
    }
    for (let i = 0; i < 8; i++) {
      add("wildReverse4", null);
      add("wildRoulette", null);
    }
  }
  return cards;
}

/** The same card turned over (Flip mode). Classic cards have no back and stay as they are. */
export function flipCard(card: Card): Card {
  if (!card.back) return card;
  const { id, back, ...face } = card;
  return { id, ...back, back: face };
}

/** The card without its back: what its holder sees. */
export function frontOf(card: Card): Card {
  if (!card.back) return card;
  const { back: _back, ...front } = card;
  return front;
}

const WILD_KINDS = new Set<CardKind>([
  "wild",
  "wild4",
  "wild2",
  "wildColor",
  "wildReverse4",
  "wild6",
  "wild10",
  "wildRoulette",
]);
export const isWild = (card: CardFace): boolean => WILD_KINDS.has(card.kind);

/**
 * Does playing this card need a color? Every wild but the Color Roulette, whose color the next
 * player picks.
 */
export const needsColor = (card: CardFace): boolean => isWild(card) && card.kind !== "wildRoulette";

/** +1, +2, +4, +5: draw cards with a color. They stack on each other (house rule). */
export const isColorDraw = (card: CardFace): boolean =>
  card.kind === "draw1" || card.kind === "draw2" || card.kind === "draw4" || card.kind === "draw5";

/** Wild +4 and Wild +2: they stack on each other and on color draws (house rule). */
export const isWildDraw = (card: CardFace): boolean => card.kind === "wild4" || card.kind === "wild2";

/** No Mercy: a 7 swaps hands with a player of your choice. */
export const isSwapCard = (card: CardFace, rules: HouseRules): boolean =>
  rules.mode === "noMercy" && card.kind === "number" && card.value === 7;

/**
 * Wild draws that are only "legal" without a card of the active color, so they can be
 * challenged: Wild +4, Wild +2 and Wild Draw Color.
 */
export const isChallengeable = (card: CardFace): boolean => isWildDraw(card) || card.kind === "wildColor";

/** Cards the next player has to draw because of this card (Wild Draw Color: see `pendingColor`). */
export function drawPenalty(card: CardFace): number {
  switch (card.kind) {
    case "draw1":
      return 1;
    case "draw2":
    case "wild2":
      return 2;
    case "wild4":
    case "draw4":
    case "wildReverse4":
      return 4;
    case "draw5":
      return 5;
    case "wild6":
      return 6;
    case "wild10":
      return 10;
    default:
      return 0;
  }
}

/**
 * Scoring: face value for numbers. Classic: 20 for actions, 50 for wilds. Flip: Draw One 10,
 * Draw Five/Skip/Reverse/Flip 20, Skip Everyone 30, Wild 40, Wild Draw Two 50, Wild Draw Color 60.
 */
export function cardPoints(card: Card): number {
  switch (card.kind) {
    case "number":
      return card.value ?? 0;
    case "draw1":
      return 10;
    case "skipAll":
      return 30;
    case "wild":
      return card.back || card.dark ? 40 : 50;
    case "wild2":
    case "wild4":
    case "wildReverse4":
    case "wild6":
    case "wild10":
    case "wildRoulette":
      return 50;
    case "wildColor":
      return 60;
    default:
      return 20;
  }
}

export function handPoints(hand: readonly Card[]): number {
  return hand.reduce((sum, card) => sum + cardPoints(card), 0);
}

/** Can `card` go on the pile right now? */
export function canPlay(card: Card, { top, color, pendingDraw, pendingColor, rules }: PlayContext): boolean {
  // A Wild Draw Color (or Color Roulette) can't be stacked: challenge it or draw.
  if (pendingColor) return false;
  // No Mercy: any draw card of equal or higher value goes on a draw card, whatever its color.
  if (rules.mode === "noMercy" && pendingDraw > 0) {
    return drawPenalty(card) > 0 && drawPenalty(card) >= drawPenalty(top);
  }
  if (pendingDraw > 0) {
    // Facing a draw penalty: the only way out is stacking (when the house rules allow it).
    if (isColorDraw(top)) {
      return (card.kind === top.kind && rules.stackDrawTwo) || (isWildDraw(card) && rules.stackDrawFour);
    }
    if (isWildDraw(top)) return isWildDraw(card) && rules.stackDrawFour;
    return false;
  }
  if (isWild(card)) return true;
  if (card.color === color) return true;
  if (top.kind === "number") return card.kind === "number" && card.value === top.value;
  return !isWild(top) && card.kind === top.kind;
}

/** Cards that can be dropped together with `card` (identical color and number). */
export function isSameNumberCard(a: Card, b: Card): boolean {
  return a.kind === "number" && b.kind === "number" && a.color === b.color && a.value === b.value;
}

/** Can these cards be played together, in this order? */
export function canPlayGroup(cards: readonly Card[], context: PlayContext): boolean {
  const [first, ...rest] = cards;
  if (!first || !canPlay(first, context)) return false;
  if (rest.length === 0) return true;
  return context.rules.multiDrop && rest.every((card) => isSameNumberCard(first, card));
}

/** A Wild +4 is only "legal" when its player had no card of the active color (it can be challenged). */
export function hasColor(hand: readonly Card[], color: CardColor | null): boolean {
  return color !== null && hand.some((card) => card.color === color);
}

/**
 * Can the player whose turn it is press the buzzer? Only when their next play takes them down to
 * one card: two cards with one that can go on the pile now, or (drop doubles) three cards with an
 * identical pair that can. Right after drawing, only the drawn card counts, and it goes alone.
 */
export function canBuzz(hand: readonly Card[], context: PlayContext, drawnCardId: string | null): boolean {
  if (hand.length === 2) {
    const candidates = drawnCardId ? hand.filter((card) => card.id === drawnCardId) : hand;
    return candidates.some((card) => canPlay(card, context));
  }
  if (hand.length === 3 && context.rules.multiDrop && !drawnCardId) {
    return hand.some(
      (card) => canPlay(card, context) && hand.some((other) => other.id !== card.id && isSameNumberCard(card, other)),
    );
  }
  return false;
}

const KIND_ORDER: Record<CardKind, number> = {
  number: 0,
  skip: 1,
  skipAll: 2,
  reverse: 3,
  flip: 4,
  draw1: 5,
  draw2: 6,
  draw5: 7,
  draw4: 8,
  discardAll: 9,
  wild: 10,
  wild2: 11,
  wild4: 12,
  wildColor: 13,
  wildReverse4: 14,
  wild6: 15,
  wild10: 16,
  wildRoulette: 17,
};

/** Hand order: by color, then numbers ascending, then actions; wilds last. */
export function compareCards(a: Card, b: Card): number {
  const colorA = a.color ? ALL_COLORS.indexOf(a.color) : ALL_COLORS.length;
  const colorB = b.color ? ALL_COLORS.indexOf(b.color) : ALL_COLORS.length;
  if (colorA !== colorB) return colorA - colorB;
  if (a.kind !== b.kind) return KIND_ORDER[a.kind] - KIND_ORDER[b.kind];
  return (a.value ?? 0) - (b.value ?? 0);
}

export function describeCard(card: CardFace): string {
  const color = card.color ? `${card.color[0]!.toUpperCase()}${card.color.slice(1)} ` : "";
  switch (card.kind) {
    case "number":
      return `${color}${card.value}`;
    case "skip":
      return `${color}Skip`;
    case "reverse":
      return `${color}Reverse`;
    case "draw2":
      return `${color}+2`;
    case "wild":
      return "Wild";
    case "wild4":
      return "Wild +4";
    case "draw1":
      return `${color}+1`;
    case "draw5":
      return `${color}+5`;
    case "flip":
      return `${color}Flip`;
    case "skipAll":
      return `${color}Skip Everyone`;
    case "wild2":
      return "Wild +2";
    case "wildColor":
      return "Wild Draw Color";
    case "draw4":
      return `${color}+4`;
    case "discardAll":
      return `${color}Discard All`;
    case "wildReverse4":
      return "Wild Reverse +4";
    case "wild6":
      return "Wild +6";
    case "wild10":
      return "Wild +10";
    case "wildRoulette":
      return "Wild Color Roulette";
  }
}
