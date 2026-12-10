import {
  type Card,
  type CardColor,
  type CardFace,
  type CardKind,
  canBuzz,
  canPlay,
  canPlayGroup,
  colorsOf,
  createDeck,
  createFlipDeck,
  createNoMercyDeck,
  drawPenalty,
  flipCard,
  type GameEvent,
  HAND_SIZE,
  type HouseRules,
  handPoints,
  hasColor,
  isChallengeable,
  isSwapCard,
  isWild,
  MERCY_LIMIT,
  needsColor,
  PLAYERS_PER_DECK,
  type PlayContext,
  type Side,
} from "@yunoh/shared";
import { pickOne, shuffle } from "./random";

export type ActionResult = { ok: true } | { ok: false; error: string };

const ok: ActionResult = { ok: true };
const fail = (error: string): ActionResult => ({ ok: false, error });

/** Discard cards visible to clients (the rest of the pile is just a count). */
const VISIBLE_DISCARD = 6;

export interface RoundOptions {
  /** Player ids in seat order (clockwise). */
  seats: string[];
  dealerId: string;
  rules: HouseRules;
  onEvent?: (event: GameEvent) => void;
  random?: () => number;
  /** Tests can stack the deck. Top of the draw pile is the end of the array. */
  deck?: Card[];
  /** Pick up a saved round (see `toState`) instead of dealing a new one. */
  state?: RoundState;
}

/** Everything a round needs to carry on after a server restart. Plain JSON. */
export interface RoundState {
  hands: [string, Card[]][];
  drawPile: Card[];
  discard: Card[];
  color: CardColor | null;
  direction: 1 | -1;
  current: string | null;
  pendingDraw: number;
  /** Missing from saves made before Flip mode. */
  pendingColor?: boolean;
  side?: Side;
  drawnCardId: string | null;
  awaitingColor: boolean;
  turnSeq: number;
  finished: string[];
  points: [string, number][];
  removed: string[];
  /** Missing from saves made before No Mercy mode. */
  eliminated?: string[];
  called: string[];
  catchable: string[];
  /** `color` is missing from saves made before it was added, `kind` from those before Flip mode. */
  lastWild4: LastWildDraw | null;
}

/** The last challengeable wild draw played: who played it, whether it was legal, and the color before it. */
interface LastWildDraw {
  by: string;
  legal: boolean;
  color?: CardColor | null;
  kind?: CardKind;
}

/**
 * One round of the game: deal, take turns until a single player still holds cards.
 * Pure game rules: no timers and no sockets, so every rule is unit-testable.
 */
export class Round {
  readonly seats: string[];
  readonly dealerId: string;
  readonly rules: HouseRules;
  readonly hands = new Map<string, Card[]>();
  private drawPile: Card[];
  private readonly discard: Card[] = [];
  color: CardColor | null = null;
  direction: 1 | -1 = 1;
  current: string | null = null;
  pendingDraw = 0;
  /** Facing a Wild Draw Color (Flip mode): the current player draws until they get `color`. */
  pendingColor = false;
  /** Which side of the Flip cards is up. Always "light" in classic games. */
  side: Side = "light";
  /** The card the current player just drew and may still play. */
  drawnCardId: string | null = null;
  awaitingColor = false;
  /** Increments whenever a new turn begins (even when the same player goes again). */
  turnSeq = 0;
  /** Player ids in the order they emptied their hands. */
  readonly finished: string[] = [];
  /** Points each finished player scored: the cards still held by everyone else at that moment. */
  readonly points = new Map<string, number>();
  /** Players who left the room mid-round. They take no further part. */
  private readonly removed = new Set<string>();
  /** No Mercy: knocked out for holding too many cards, in order. They place last, latest first. */
  readonly eliminated: string[] = [];
  /** Pressed the buzzer and are safe. */
  readonly called = new Set<string>();
  /** Down to one card without calling: anyone can catch them until their next turn. */
  readonly catchable = new Set<string>();
  /**
   * The last Wild +4 (or Wild +2, Wild Draw Color) played, so it can be challenged: who played it,
   * whether it was legal, and the color that was active then (the one they mustn't have been holding).
   */
  private lastWild4: LastWildDraw | null = null;
  private readonly emit: (event: GameEvent) => void;
  private readonly random: () => number;

  constructor(options: RoundOptions) {
    this.seats = [...options.seats];
    this.dealerId = options.dealerId;
    this.rules = options.rules;
    this.emit = options.onEvent ?? (() => {});
    this.random = options.random ?? Math.random;
    if (options.state) {
      this.drawPile = [];
      this.load(options.state);
      return;
    }
    const decks = Math.ceil(this.seats.length / PLAYERS_PER_DECK);
    const deck =
      this.rules.mode === "flip"
        ? createFlipDeck(decks, this.random)
        : this.rules.mode === "noMercy"
          ? createNoMercyDeck(decks)
          : createDeck(decks);
    this.drawPile = options.deck ? [...options.deck] : shuffle(deck, this.random);
    this.deal();
  }

  // ── Saving and restoring ────────────────────────────────────────────────

  toState(): RoundState {
    return structuredClone({
      hands: [...this.hands],
      drawPile: this.drawPile,
      discard: this.discard,
      color: this.color,
      direction: this.direction,
      current: this.current,
      pendingDraw: this.pendingDraw,
      pendingColor: this.pendingColor,
      side: this.side,
      drawnCardId: this.drawnCardId,
      awaitingColor: this.awaitingColor,
      turnSeq: this.turnSeq,
      finished: this.finished,
      points: [...this.points],
      removed: [...this.removed],
      eliminated: this.eliminated,
      called: [...this.called],
      catchable: [...this.catchable],
      lastWild4: this.lastWild4,
    });
  }

  private load(state: RoundState): void {
    for (const [id, hand] of state.hands) this.hands.set(id, hand);
    this.drawPile = state.drawPile;
    this.discard.push(...state.discard);
    this.color = state.color;
    this.direction = state.direction;
    this.current = state.current;
    this.pendingDraw = state.pendingDraw;
    this.pendingColor = state.pendingColor ?? false;
    this.side = state.side ?? "light";
    this.drawnCardId = state.drawnCardId;
    this.awaitingColor = state.awaitingColor;
    this.turnSeq = state.turnSeq;
    this.finished.push(...state.finished);
    for (const [id, points] of state.points) this.points.set(id, points);
    for (const id of state.removed) this.removed.add(id);
    this.eliminated.push(...(state.eliminated ?? []));
    for (const id of state.called) this.called.add(id);
    for (const id of state.catchable) this.catchable.add(id);
    this.lastWild4 = state.lastWild4 ? { color: null, kind: "wild4", ...state.lastWild4 } : null;
  }

  // ── Setup ───────────────────────────────────────────────────────────────

  private deal(): ActionResult {
    for (const id of this.seats) this.hands.set(id, []);
    for (let i = 0; i < HAND_SIZE; i++) {
      for (const id of this.seats) this.hands.get(id)!.push(this.drawPile.pop()!);
    }

    // A wild draw (or a Flip) can't start the round: it goes back into the deck and another card is turned.
    // No Mercy starts on a number card.
    const unfit = (card: Card) =>
      this.rules.mode === "noMercy" ? card.kind !== "number" : isChallengeable(card) || card.kind === "flip";
    let first = this.drawPile.pop()!;
    while (unfit(first)) {
      const at = Math.floor(this.random() * this.drawPile.length);
      this.drawPile.splice(at, 0, first);
      first = this.drawPile.pop()!;
    }
    this.discard.push(first);
    this.color = first.color;

    // The player left of the dealer starts, and the first card acts on them.
    const leftOfDealer = this.nextFrom(this.dealerId, 1);
    switch (first.kind) {
      case "skip":
        this.emit({ kind: "skip", playerId: leftOfDealer });
        return this.beginTurn(this.nextFrom(leftOfDealer, 1));
      case "reverse":
        this.direction = -1;
        // The dealer goes first, to the right. With two players that's the same as a skip.
        return this.beginTurn(this.seats.length === 2 ? this.dealerId : this.nextFrom(this.dealerId, 1));
      case "draw1":
      case "draw2":
        this.giveCards(leftOfDealer, drawPenalty(first), true);
        return this.beginTurn(this.nextFrom(leftOfDealer, 1));
      case "wild":
        this.awaitingColor = true;
        return this.beginTurn(leftOfDealer);
      default:
        return this.beginTurn(leftOfDealer);
    }
  }

  // ── Queries ─────────────────────────────────────────────────────────────

  get top(): Card {
    return this.discard.at(-1)!;
  }

  get visibleDiscard(): Card[] {
    return this.discard.slice(-VISIBLE_DISCARD);
  }

  get drawPileCount(): number {
    return this.drawPile.length;
  }

  /** Flip mode: the face everyone can see on top of the draw pile. */
  get drawPileBack(): CardFace | null {
    return this.drawPile.at(-1)?.back ?? null;
  }

  /** The colors wilds can be given on the side in play. */
  get colors(): readonly CardColor[] {
    return colorsOf(this.side);
  }

  /** Still holding cards and still in the room. */
  isActive(id: string): boolean {
    return this.hands.has(id) && !this.removed.has(id) && !this.finished.includes(id) && !this.eliminated.includes(id);
  }

  get activeIds(): string[] {
    return this.seats.filter((id) => this.isActive(id));
  }

  get isOver(): boolean {
    return this.activeIds.length <= 1;
  }

  handOf(id: string): Card[] {
    return this.hands.get(id) ?? [];
  }

  /** What you'd be challenging: who played the wild draw you face, and the color they mustn't have held. */
  challengeFor(id: string): { playerId: string; color: CardColor | null; kind: CardKind } | null {
    if (!this.canChallenge(id) || !this.lastWild4) return null;
    return { playerId: this.lastWild4.by, color: this.lastWild4.color ?? null, kind: this.top.kind };
  }

  /** You face a lone wild draw (not a stack) whose player is still in, so it can be challenged. */
  canChallenge(id: string): boolean {
    const target = this.lastWild4?.by;
    const top = this.top;
    const lone = top.kind === "wildColor" ? this.pendingColor : this.pendingDraw === drawPenalty(top);
    // No Mercy has no challenges: stack or take it.
    if (this.rules.mode === "noMercy") return false;
    return this.current === id && isChallengeable(top) && lone && target !== undefined && this.isActive(target);
  }

  private context(): PlayContext {
    return {
      top: this.top,
      color: this.color,
      pendingDraw: this.pendingDraw,
      pendingColor: this.pendingColor,
      rules: this.rules,
    };
  }

  /** The next active player `steps` turns away from `from` (which may itself be out already). */
  private nextFrom(from: string, steps: number): string {
    let index = this.seats.indexOf(from);
    let id = from;
    for (let step = 0; step < steps; step++) {
      for (let tries = 0; tries < this.seats.length; tries++) {
        index = (index + this.direction + this.seats.length) % this.seats.length;
        id = this.seats[index]!;
        if (this.isActive(id)) break;
      }
    }
    return id;
  }

  // ── Actions ─────────────────────────────────────────────────────────────

  play(id: string, cardIds: string[], chosen?: CardColor, targetId?: string): ActionResult {
    if (this.current !== id) return fail("It's not your turn.");
    if (this.awaitingColor) return fail("Pick a color first.");
    if (new Set(cardIds).size !== cardIds.length) return fail("Invalid cards.");
    const hand = this.handOf(id);
    const cards = cardIds.map((cardId) => hand.find((card) => card.id === cardId));
    if (cards.some((card) => !card)) return fail("You don't have that card.");
    const played = cards as Card[];

    if (this.drawnCardId && (played.length !== 1 || played[0]!.id !== this.drawnCardId)) {
      return fail("You can only play the card you just drew.");
    }
    if (!canPlayGroup(played, this.context())) return fail("That card can't be played now.");
    const last = played.at(-1)!;
    if (needsColor(last) && !chosen) return fail("Pick a color for your wild card.");
    if (needsColor(last) && !this.colors.includes(chosen!)) return fail("That color isn't on this side.");

    // No Mercy 7: swap hands with someone (unless it was your last card).
    let swapWith: string | null = null;
    if (isSwapCard(last, this.rules) && hand.length > played.length) {
      const others = this.activeIds.filter((other) => other !== id);
      swapWith = targetId ?? (others.length === 1 ? others[0]! : null);
      if (!swapWith) return fail("Pick a player to swap hands with.");
      if (!others.includes(swapWith)) return fail("You can't swap with that player.");
    }

    const colorBefore = this.color;
    const legalWild4 = !hasColor(hand, colorBefore);
    const playedIds = new Set(cardIds);
    let rest = hand.filter((card) => !playedIds.has(card.id));
    // Discard All: every other card of its color goes too, under it.
    let thrown = played;
    if (last.kind === "discardAll") {
      thrown = [...rest.filter((card) => card.color === last.color), ...played];
      rest = rest.filter((card) => card.color !== last.color);
    }
    this.hands.set(id, rest);
    this.discard.push(...thrown);
    this.color = needsColor(last) ? chosen! : last.color;
    this.drawnCardId = null;
    this.emit({ kind: "play", playerId: id, cards: thrown, color: this.color });
    // Before scoring, so someone going out on a Flip scores the other side.
    if (last.kind === "flip") this.flipAll(id);

    this.afterHandShrinks(id);
    if (this.isOver) return this.endIfOver();

    // No Mercy 7-0 (not when that was their last card: they're out).
    if (this.isActive(id) && swapWith) this.swapHands(id, swapWith);
    if (this.isActive(id) && this.rules.mode === "noMercy" && last.kind === "number" && last.value === 0) {
      this.rotateHands(id);
    }

    switch (last.kind) {
      case "skip": {
        const skipped = this.nextFrom(id, 1);
        this.emit({ kind: "skip", playerId: skipped });
        return this.beginTurn(this.nextFrom(id, 2));
      }
      case "skipAll": {
        for (const other of this.activeIds) if (other !== id) this.emit({ kind: "skip", playerId: other });
        // Their turn again (unless that was their last card).
        return this.beginTurn(this.isActive(id) ? id : this.nextFrom(id, 1));
      }
      case "reverse":
        this.direction = this.direction === 1 ? -1 : 1;
        // Two players left: reversing hands the turn straight back, like a skip.
        if (this.isActive(id) && this.activeIds.length === 2) {
          this.emit({ kind: "skip", playerId: this.nextFrom(id, 1) });
          return this.beginTurn(id);
        }
        return this.beginTurn(this.nextFrom(id, 1));
      case "draw1":
      case "draw2":
      case "draw5":
      case "wild2":
      case "wild4":
        this.pendingDraw += drawPenalty(last);
        this.lastWild4 = isWild(last) ? { by: id, legal: legalWild4, color: colorBefore, kind: last.kind } : null;
        return this.beginTurn(this.nextFrom(id, 1));
      case "wildReverse4":
        // Reverse first: the +4 hits the player in the new direction.
        this.direction = this.direction === 1 ? -1 : 1;
        this.pendingDraw += drawPenalty(last);
        this.lastWild4 = null;
        return this.beginTurn(this.nextFrom(id, 1));
      case "draw4":
      case "wild6":
      case "wild10":
        this.pendingDraw += drawPenalty(last);
        this.lastWild4 = null;
        return this.beginTurn(this.nextFrom(id, 1));
      case "wildRoulette":
        // The next player names a color, then draws until it comes up.
        this.pendingColor = true;
        this.awaitingColor = true;
        this.lastWild4 = null;
        return this.beginTurn(this.nextFrom(id, 1));
      case "wildColor":
        this.pendingColor = true;
        this.lastWild4 = { by: id, legal: legalWild4, color: colorBefore, kind: last.kind };
        return this.beginTurn(this.nextFrom(id, 1));
      default:
        return this.beginTurn(this.nextFrom(id, 1));
    }
  }

  /** Draw a card, or take the pending penalty (and lose the turn). */
  draw(id: string): ActionResult {
    if (this.current !== id) return fail("It's not your turn.");
    if (this.awaitingColor) return fail("Pick a color first.");
    if (this.drawnCardId) return fail("You already drew a card.");

    if (this.pendingColor) {
      this.giveUntilColor(id, this.color);
      this.pendingColor = false;
      this.lastWild4 = null;
      return this.beginTurn(this.nextFrom(id, 1));
    }
    if (this.pendingDraw > 0) {
      this.giveCards(id, this.pendingDraw, true);
      this.pendingDraw = 0;
      this.lastWild4 = null;
      return this.beginTurn(this.nextFrom(id, 1));
    }

    // No Mercy: keep drawing until a card can be played (or the 25-card limit knocks you out).
    const untilPlayable = this.rules.mode === "noMercy";
    const drawn = this.giveCards(id, untilPlayable ? Number.POSITIVE_INFINITY : 1, false, (c) =>
      canPlay(c, this.context()),
    );
    const card = drawn.at(-1);
    if (this.isActive(id) && card && canPlay(card, this.context())) {
      this.drawnCardId = card.id;
      return ok;
    }
    // Nothing to play (or nothing left to draw): the turn passes.
    return this.beginTurn(this.nextFrom(id, 1));
  }

  /** Keep the card just drawn. */
  pass(id: string): ActionResult {
    if (this.current !== id) return fail("It's not your turn.");
    if (!this.drawnCardId) return fail("Draw a card first.");
    this.drawnCardId = null;
    return this.beginTurn(this.nextFrom(id, 1));
  }

  /** The top card is an unnamed Wild (round start, or a Flip): the player names its color, then plays as normal. */
  chooseColor(id: string, color: CardColor): ActionResult {
    if (this.current !== id || !this.awaitingColor) return fail("There's no color to pick.");
    if (!this.colors.includes(color)) return fail("That color isn't on this side.");
    this.awaitingColor = false;
    this.color = color;
    this.emit({ kind: "color", playerId: id, color });
    if (this.pendingColor) {
      // Color Roulette: draw until that color comes up, and the turn is lost.
      this.pendingColor = false;
      this.giveUntilColor(id, color);
      return this.beginTurn(this.nextFrom(id, 1));
    }
    return ok;
  }

  /**
   * The buzzer: on your turn, when your next play takes you down to one card, or (late) while
   * you're still catchable for having forgotten.
   */
  call(id: string): ActionResult {
    if (!this.isActive(id) || this.called.has(id)) return fail("You can't call now.");
    const onTime =
      this.current === id && !this.awaitingColor && canBuzz(this.handOf(id), this.context(), this.drawnCardId);
    if (!onTime && !this.catchable.has(id)) {
      return fail("Press the buzzer on your turn, holding two cards with one you can play.");
    }
    this.catchable.delete(id);
    this.called.add(id);
    this.emit({ kind: "call", playerId: id });
    return ok;
  }

  /** Catch someone who's on one card without having called: they draw two. */
  catch(byId: string, targetId: string): ActionResult {
    if (byId === targetId || !this.isActive(byId)) return fail("You can't catch anyone right now.");
    if (!this.catchable.has(targetId) || !this.isActive(targetId)) return fail("Too late, they're safe!");
    this.catchable.delete(targetId);
    this.emit({ kind: "caught", playerId: targetId, byId });
    this.giveCards(targetId, 2, true);
    return ok;
  }

  /**
   * Challenge a wild draw. If its player still had a card of the active color, they take the
   * penalty instead and the challenger plays on. Otherwise the challenger takes it plus 2 and
   * loses the turn (Wild +4: 6 cards; Wild +2: 4; Wild Draw Color: until the color, then 2 more).
   */
  challenge(id: string): ActionResult {
    if (!this.canChallenge(id) || !this.lastWild4) return fail("There's nothing to challenge.");
    const { by, legal } = this.lastWild4;
    const top = this.top;
    const untilColor = top.kind === "wildColor";
    this.lastWild4 = null;
    this.pendingDraw = 0;
    this.pendingColor = false;
    this.emit({ kind: "challenge", challengerId: id, targetId: by, success: !legal, card: top.kind });
    if (!legal) {
      if (untilColor) this.giveUntilColor(by, this.color);
      else this.giveCards(by, drawPenalty(top), true);
      return this.beginTurn(id);
    }
    if (untilColor) {
      this.giveUntilColor(id, this.color);
      this.giveCards(id, 2, true);
    } else {
      this.giveCards(id, drawPenalty(top) + 2, true);
    }
    return this.beginTurn(this.nextFrom(id, 1));
  }

  /** The turn clock ran out (or the player is away): make the simplest legal move for them. */
  autoMove(id: string): void {
    if (this.current !== id) return;
    this.emit({ kind: "timeout", playerId: id });
    if (this.awaitingColor) this.chooseColor(id, pickOne(this.colors, this.random));
    if (this.drawnCardId) {
      this.pass(id);
      return;
    }
    this.draw(id);
    if (this.current === id && this.drawnCardId) this.pass(id);
  }

  /** The game timer ran out: everyone still playing is placed by hand value, lowest first. */
  endAllByTime(): void {
    while (this.endByTime());
  }

  /**
   * The round clock ran out: the lowest hand (by points, then by card count, then whoever isn't on
   * turn, then seat order) finishes on the spot, scores everyone else's cards and gives up its own. The others play
   * on; with two left, that ends the round.
   */
  endByTime(): string | null {
    const active = this.activeIds;
    if (active.length < 2) return null;
    const rank = (id: string) => [handPoints(this.handOf(id)), this.handOf(id).length, this.current === id ? 1 : 0];
    const lower = (a: number[], b: number[]) => {
      const i = a.findIndex((value, index) => value !== b[index]);
      return i !== -1 && a[i]! < b[i]!;
    };
    const winnerId = active.reduce((best, id) => (lower(rank(id), rank(best)) ? id : best));

    const others = active.filter((id) => id !== winnerId);
    this.called.delete(winnerId);
    this.catchable.delete(winnerId);
    this.points.set(
      winnerId,
      others.reduce((sum, id) => sum + handPoints(this.handOf(id)), 0),
    );
    // They're out: their cards go under the draw pile, like a player leaving, so no one sees a
    // winner still holding cards.
    this.drawPile.unshift(...this.handOf(winnerId));
    this.hands.set(winnerId, []);
    this.finished.push(winnerId);
    this.emit({ kind: "finish", playerId: winnerId, place: this.finished.length });
    if (this.isOver) {
      this.endIfOver();
      return winnerId;
    }
    if (this.current === winnerId) {
      // Their turn ends with them: like a player leaving, any pending +2/+4 passes on.
      this.drawnCardId = null;
      this.awaitingColor = false;
      this.color ??= pickOne(this.colors, this.random);
      this.beginTurn(this.nextFrom(winnerId, 1));
    }
    return winnerId;
  }

  /** The player left the room: their cards go under the draw pile and play continues without them. */
  remove(id: string): void {
    if (!this.hands.has(id) || this.removed.has(id)) return;
    const wasCurrent = this.current === id;
    const isOut = this.finished.includes(id);
    this.removed.add(id);
    this.called.delete(id);
    this.catchable.delete(id);
    this.drawPile.unshift(...this.handOf(id));
    this.hands.set(id, []);
    if (isOut) return;
    if (this.isOver) {
      this.endIfOver();
      return;
    }
    if (wasCurrent) {
      this.drawnCardId = null;
      this.awaitingColor = false;
      this.color ??= pickOne(this.colors, this.random);
      this.beginTurn(this.nextFrom(id, 1));
    }
  }

  // ── Internals ───────────────────────────────────────────────────────────

  private beginTurn(id: string): ActionResult {
    this.current = id;
    this.drawnCardId = null;
    this.turnSeq++;
    // Whoever forgot to call is safe once their own turn comes around again.
    this.catchable.delete(id);
    return ok;
  }

  /** After a play: buzzer bookkeeping, and finishing when the hand is empty. */
  private afterHandShrinks(id: string): void {
    const size = this.handOf(id).length;
    if (size === 0) {
      this.called.delete(id);
      this.catchable.delete(id);
      const others = this.activeIds.filter((other) => other !== id);
      this.points.set(
        id,
        others.reduce((sum, other) => sum + handPoints(this.handOf(other)), 0),
      );
      this.finished.push(id);
      this.emit({ kind: "finish", playerId: id, place: this.finished.length });
    } else if (size === 1) {
      if (!this.called.has(id)) this.catchable.add(id);
    } else {
      this.called.delete(id);
    }
  }

  private endIfOver(): ActionResult {
    this.current = null;
    this.drawnCardId = null;
    this.pendingDraw = 0;
    this.pendingColor = false;
    this.awaitingColor = false;
    return ok;
  }

  /**
   * A Flip: every card turns over, in hands and in both piles. The Flip card's other side is now
   * on top; its effect doesn't apply, but its color does. If it's a Wild, the next player names
   * the color.
   */
  private flipAll(by: string): void {
    this.side = this.side === "light" ? "dark" : "light";
    for (const [id, hand] of this.hands) this.hands.set(id, hand.map(flipCard));
    // The draw pile is turned over as a whole, so its bottom card is now on top.
    this.drawPile = this.drawPile.map(flipCard).reverse();
    this.discard.splice(0, this.discard.length, ...this.discard.map(flipCard));
    this.color = this.top.color;
    this.awaitingColor = this.color === null;
    this.lastWild4 = null;
    this.emit({ kind: "flip", playerId: by, side: this.side });
  }

  /** Wild Draw Color: draw until a card of `color` comes up (that one included). */
  private giveUntilColor(id: string, color: CardColor | null): void {
    if (!color) {
      this.giveCards(id, 1, true);
      return;
    }
    this.giveCards(id, Number.POSITIVE_INFINITY, true, (card) => card.color === color);
  }

  /**
   * Deals `count` cards from the draw pile, reshuffling the discards when it runs out. With
   * `until`, stops early once a card it accepts is dealt. No Mercy: reaching the limit knocks the
   * player out on the spot.
   */
  private giveCards(id: string, count: number, penalty: boolean, until?: (card: Card) => boolean): Card[] {
    const hand = this.hands.get(id);
    if (!hand) return [];
    const given: Card[] = [];
    for (let i = 0; i < count; i++) {
      if (this.drawPile.length === 0) this.reshuffle();
      const card = this.drawPile.pop();
      if (!card) break;
      hand.push(card);
      given.push(card);
      if (until?.(card)) break;
      if (this.rules.mode === "noMercy" && hand.length >= MERCY_LIMIT) break;
    }
    if (given.length > 0) {
      this.emit({ kind: "draw", playerId: id, count: given.length, penalty });
      if (hand.length > 1) {
        this.called.delete(id);
        this.catchable.delete(id);
      }
    }
    if (this.rules.mode === "noMercy" && hand.length >= MERCY_LIMIT && this.isActive(id)) this.eliminate(id);
    return given;
  }

  /** No Mercy: too many cards. They're out of the round and their cards go under the draw pile. */
  private eliminate(id: string): void {
    this.eliminated.push(id);
    this.called.delete(id);
    this.catchable.delete(id);
    this.drawPile.unshift(...shuffle(this.handOf(id), this.random));
    this.hands.set(id, []);
    this.emit({ kind: "mercy", playerId: id });
  }

  /** No Mercy 7: the two players trade hands. */
  private swapHands(id: string, targetId: string): void {
    const mine = this.handOf(id);
    this.hands.set(id, this.handOf(targetId));
    this.hands.set(targetId, mine);
    for (const who of [id, targetId]) {
      this.called.delete(who);
      this.catchable.delete(who);
    }
    this.emit({ kind: "swap", playerId: id, targetId });
  }

  /** No Mercy 0: every hand moves on to the next player in the direction of play. */
  private rotateHands(id: string): void {
    const order = this.activeIds;
    if (this.direction === -1) order.reverse();
    const hands = order.map((who) => this.handOf(who));
    order.forEach((who, i) => {
      this.hands.set(who, hands[(i - 1 + order.length) % order.length]!);
      this.called.delete(who);
      this.catchable.delete(who);
    });
    this.emit({ kind: "rotate", playerId: id, direction: this.direction });
  }

  private reshuffle(): void {
    if (this.discard.length <= 1) return;
    const top = this.discard.pop()!;
    this.drawPile = shuffle(this.discard.splice(0), this.random);
    this.discard.push(top);
    this.emit({ kind: "shuffle" });
  }
}
