import type { z } from "zod";
import type { Card, CardColor, CardFace, CardKind, Side } from "./cards";
import type { Reaction } from "./constants";
import type { avatarSchema, roomSettingsSchema } from "./protocol";

export type Avatar = z.infer<typeof avatarSchema>;
export type RoomSettings = z.infer<typeof roomSettingsSchema>;

export type Phase = "lobby" | "playing" | "roundEnd" | "gameEnd";

export interface PlayerInfo {
  id: string;
  name: string;
  avatar: Avatar;
  /** Total score over the rounds of this game. */
  score: number;
  isHost: boolean;
  /** Disconnected (e.g. switched apps) but still holding their seat. */
  isAway: boolean;
  /** Dealt into the current round. Players who join mid-round wait for the next one. */
  inRound: boolean;
  cardCount: number;
  /** 1 for the first to empty their hand, and so on. `null` while still playing. */
  place: number | null;
  /** Pressed the buzzer and is safe with one card. */
  hasCalled: boolean;
  /** Down to one card without pressing the buzzer: anyone can catch them. */
  isCatchable: boolean;
  /** Flip mode: the other side of their hand, which everyone else can see. `null` for yourself. */
  backs: CardFace[] | null;
  /** No Mercy: knocked out of this round for holding too many cards. */
  isEliminated: boolean;
}

export interface PhaseTimer {
  /** Milliseconds remaining when the snapshot was sent. */
  remainingMs: number;
  totalMs: number;
}

/** The table as one player sees it (other hands are only counts). */
export interface TableView {
  hand: Card[];
  /** The top few cards of the discard pile, top card last. */
  discard: Card[];
  /** The active color; `null` only while the first player picks a color for a starting Wild. */
  color: CardColor | null;
  direction: 1 | -1;
  turnId: string | null;
  dealerId: string;
  /** Cards the current player has to draw unless they stack. */
  pendingDraw: number;
  /**
   * The current player faces a Wild Draw Color: they draw until they get `color`. With
   * `awaitingColor` too, it's a Color Roulette: they pick the color first.
   */
  pendingColor: boolean;
  drawPile: number;
  /** Flip mode: the side in play (`null` in classic games). */
  side: Side | null;
  /** Flip mode: the other side of the top card of the draw pile, which everyone can see. */
  drawPileBack: CardFace | null;
  /** The card you just drew and may still play (only for you, on your turn). */
  drawnCardId: string | null;
  /** The top card is a Wild nobody picked a color for (the round started on it, or a Flip turned it up). */
  awaitingColor: boolean;
  /**
   * You face a single Wild +4 (or, in Flip mode, Wild +2 or Wild Draw Color: `kind`) and may
   * challenge it: was `playerId` holding a card of `color` (the color before it)? `color` is null
   * only for rounds saved before it was tracked.
   */
  challenge: { playerId: string; color: CardColor | null; kind: CardKind } | null;
}

export interface Placement {
  playerId: string;
  name: string;
  place: number;
  /** Points scored this round. */
  points: number;
  /** Cards still in hand when the round ended (only the last player has any). */
  cardsLeft: number;
}

export interface RoundResult {
  round: number;
  placements: Placement[];
}

/** A view of the room tailored to one player (other hands are hidden). */
export interface RoomSnapshot {
  code: string;
  isPrivate: boolean;
  selfId: string;
  phase: Phase;
  round: number;
  settings: RoomSettings;
  /** In seat order. */
  players: PlayerInfo[];
  table: TableView | null;
  timer: PhaseTimer | null;
  /** The elimination clock: when it runs out the lowest hand takes the next place. */
  roundTimer: PhaseTimer | null;
  /** Running once a round of 3+ players is down to the last two (the round clock stops then). */
  showdown: PhaseTimer | null;
  /** The game timer (`settings.gameTime`): when it runs out the round ends, placed by hand value. */
  gameTimer: PhaseTimer | null;
  lastRound: RoundResult | null;
}

export type Tone = "info" | "success" | "warning" | "danger";

/**
 * Something that just happened, sent alongside the new state so clients can animate it and play
 * a sound. The state alone is always enough to render the game.
 */
export type GameEvent =
  | { kind: "deal"; round: number }
  | { kind: "play"; playerId: string; cards: Card[]; color: CardColor | null }
  | { kind: "draw"; playerId: string; count: number; penalty: boolean }
  | { kind: "skip"; playerId: string }
  | { kind: "call"; playerId: string }
  | { kind: "caught"; playerId: string; byId: string }
  | { kind: "challenge"; challengerId: string; targetId: string; success: boolean; card?: CardKind }
  /** Everything turned over: hands, draw pile and discard pile. */
  | { kind: "flip"; playerId: string; side: Side }
  /** No Mercy: knocked out for holding too many cards. */
  | { kind: "mercy"; playerId: string }
  /** No Mercy: a 7 swapped these two players' hands. */
  | { kind: "swap"; playerId: string; targetId: string }
  /** No Mercy: a 0 passed every hand on to the next player, in the direction of play. */
  | { kind: "rotate"; playerId: string; direction: 1 | -1 }
  | { kind: "finish"; playerId: string; place: number }
  | { kind: "color"; playerId: string; color: CardColor }
  | { kind: "shuffle" }
  | { kind: "timeout"; playerId: string }
  | { kind: "reaction"; playerId: string; reaction: Reaction }
  | { kind: "notice"; text: string; tone: Tone };

export interface ChatMessage {
  /** Increases by one per message in a room. */
  id: number;
  playerId: string;
  /** Name and avatar as they were when sent, so messages from players who left still render. */
  name: string;
  avatar: Avatar;
  text: string;
  /** Epoch milliseconds. */
  sentAt: number;
}

export type ServerMessage =
  | { type: "state"; state: RoomSnapshot }
  | { type: "event"; event: GameEvent }
  /** `history` replaces what the client has (sent on join); otherwise the messages are new. */
  | { type: "chat"; messages: ChatMessage[]; history?: boolean }
  | { type: "error"; message: string };
