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
  /** 108 cards, 7 each: 10 players still leaves a draw pile. */
  maxPlayers: { min: 2, max: 10 },
} as const;

export const MIN_PLAYERS_TO_START = 2;
export const HAND_SIZE = 7;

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
