export const AVATAR_EMOJIS = [
  "🦊",
  "🐼",
  "🐸",
  "🐙",
  "🦄",
  "🐯",
  "🐵",
  "🐧",
  "🦉",
  "🐳",
  "🦖",
  "🐝",
  "🐨",
  "🦁",
  "🐹",
  "👾",
] as const;

export const AVATAR_COLORS = [
  "#f43f5e",
  "#f97316",
  "#eab308",
  "#22c55e",
  "#14b8a6",
  "#3b82f6",
  "#8b5cf6",
  "#ec4899",
] as const;

export const LIMITS = {
  nameLength: 20,
  rounds: { min: 1, max: 10 },
  /** Seconds a player has for their turn before the game moves for them. */
  turnTime: { min: 10, max: 60 },
  /** Over `PLAYERS_PER_DECK`, a second deck is shuffled in so everyone gets a hand and a pile is left. */
  maxPlayers: { min: 2, max: 20 },
  /**
   * Seconds the last two players get once a round of 3+ is down to them; then the higher hand
   * loses. 0 turns it off.
   */
  showdownTime: { min: 30, max: 300 },
  /**
   * Seconds on the elimination clock: each time it runs out the lowest hand takes the next place
   * and it starts again for the rest. 0 turns it off.
   */
  roundTime: { min: 30, max: 600 },
  /**
   * Seconds each round lasts. When it runs out the round ends and everyone still playing is placed
   * by hand value (lowest first). Replaces the round and showdown clocks. 0 turns it off.
   */
  gameTime: { min: 60, max: 1800 },
  /** Characters in one chat message. */
  chatLength: 200,
} as const;

/**
 * Video clips players can pop out of their avatar (`/reacts/<id>.mp4`, badge `/reacts/<id>-badge.jpg`
 * in the web app). Nothing is stored.
 */
export const REACTIONS = ["hala", "pacquiao", "ruru", "ssna", "taina", "kerwin", "mason"] as const;
export type Reaction = (typeof REACTIONS)[number];

/**
 * How long each clip plays, in milliseconds. One clip at a time for the whole room: nobody can
 * react until the one playing is over. Update this when a clip changes.
 */
export const REACTION_CLIP_MS: Record<Reaction, number> = {
  hala: 3_343,
  pacquiao: 1_933,
  ruru: 3_733,
  ssna: 2_785,
  taina: 5_733,
  kerwin: 4_433,
  mason: 2_968,
};

export const CHAT = {
  /** Messages a room remembers, so people who join or reconnect can catch up. */
  history: 50,
  /** At most `burst` messages per `windowMs` from one player. */
  burst: 5,
  windowMs: 5_000,
} as const;

export const MIN_PLAYERS_TO_START = 2;
export const HAND_SIZE = 7;
/** 108 cards, 7 each: one deck still leaves a draw pile for 10 players. Each 10 more add a deck. */
export const PLAYERS_PER_DECK = 10;

/** Invite codes are this many characters (32-letter alphabet, so ~1M possible rooms). */
export const ROOM_CODE_LENGTH = 4;

/** WebSocket close code: this seat moved to another connection (e.g. a second tab). Don't reconnect. */
export const CLOSE_CODE_REPLACED = 4001;

/** WebSocket close code: the host removed this player from the room. Don't reconnect. */
export const CLOSE_CODE_KICKED = 4002;

/** Phase durations in milliseconds. */
export const TIMINGS = {
  roundEnd: 12_000,
  gameEnd: 45_000,
  /** How long an away (disconnected) player's turn waits before the game moves for them. */
  awayTurn: 2_500,
} as const;
