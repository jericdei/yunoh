/**
 * The deck and the rules every client and the server agree on. The server is the only one that
 * enforces them; clients use the same helpers to highlight which cards can be played.
 */

export const CARD_COLORS = ["red", "yellow", "green", "blue"] as const;
export type CardColor = (typeof CARD_COLORS)[number];

export type CardKind = "number" | "skip" | "reverse" | "draw2" | "wild" | "wild4";

export interface Card {
  /** Unique within a deck, so a card can be followed as it moves between piles. */
  id: string;
  kind: CardKind;
  /** `null` for wild cards: their color is chosen when they're played. */
  color: CardColor | null;
  /** 0–9 for number cards, `null` otherwise. */
  value: number | null;
}

/** The rule toggles a host can change. */
export interface HouseRules {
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

export const isWild = (card: Card): boolean => card.kind === "wild" || card.kind === "wild4";

/** Cards the next player has to draw because of this card. */
export function drawPenalty(card: Card): number {
  if (card.kind === "draw2") return 2;
  if (card.kind === "wild4") return 4;
  return 0;
}

/** Standard scoring: face value for numbers, 20 for actions, 50 for wilds. */
export function cardPoints(card: Card): number {
  if (card.kind === "number") return card.value ?? 0;
  return isWild(card) ? 50 : 20;
}

export function handPoints(hand: readonly Card[]): number {
  return hand.reduce((sum, card) => sum + cardPoints(card), 0);
}

/** Can `card` go on the pile right now? */
export function canPlay(card: Card, { top, color, pendingDraw, rules }: PlayContext): boolean {
  if (pendingDraw > 0) {
    // Facing a draw penalty: the only way out is stacking (when the house rules allow it).
    if (top.kind === "draw2") {
      return (card.kind === "draw2" && rules.stackDrawTwo) || (card.kind === "wild4" && rules.stackDrawFour);
    }
    if (top.kind === "wild4") return card.kind === "wild4" && rules.stackDrawFour;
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

const KIND_ORDER: Record<CardKind, number> = { number: 0, skip: 1, reverse: 2, draw2: 3, wild: 4, wild4: 5 };

/** Hand order: by color, then numbers ascending, then actions; wilds last. */
export function compareCards(a: Card, b: Card): number {
  const colorA = a.color ? CARD_COLORS.indexOf(a.color) : CARD_COLORS.length;
  const colorB = b.color ? CARD_COLORS.indexOf(b.color) : CARD_COLORS.length;
  if (colorA !== colorB) return colorA - colorB;
  if (a.kind !== b.kind) return KIND_ORDER[a.kind] - KIND_ORDER[b.kind];
  return (a.value ?? 0) - (b.value ?? 0);
}

export function describeCard(card: Card): string {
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
  }
}
