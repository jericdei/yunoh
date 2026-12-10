import { z } from "zod";
import { ALL_COLORS } from "./cards";
import { AVATAR_COLORS, LIMITS, REACTIONS } from "./constants";
import { isSingleEmoji } from "./emoji";

const intInRange = ({ min, max }: { min: number; max: number }) => z.number().int().min(min).max(max);

export const avatarSchema = z.object({
  /** Any single emoji; `AVATAR_EMOJIS` are just the suggestions shown in the picker. */
  emoji: z.string().max(32).refine(isSingleEmoji, "Pick a single emoji"),
  color: z.enum(AVATAR_COLORS),
});

export const playerNameSchema = z.string().trim().min(1).max(LIMITS.nameLength);

export const cardColorSchema = z.enum(ALL_COLORS);

export const roomSettingsSchema = z.object({
  /**
   * "flip": the double-sided deck with a light and a dark side. "noMercy": the 168-card deck with
   * big draw cards, always-on stacking, 7-0 swaps and the 25-card knockout.
   */
  mode: z.enum(["classic", "flip", "noMercy"]),
  rounds: intInRange(LIMITS.rounds),
  turnTime: intInRange(LIMITS.turnTime),
  maxPlayers: intInRange(LIMITS.maxPlayers),
  /** 0 = off. */
  showdownTime: z.union([z.literal(0), intInRange(LIMITS.showdownTime)]),
  /** 0 = off. */
  roundTime: z.union([z.literal(0), intInRange(LIMITS.roundTime)]),
  /** 0 = off. When on, the round and showdown clocks are off. */
  gameTime: z.union([z.literal(0), intInRange(LIMITS.gameTime)]),
  stackDrawTwo: z.boolean(),
  stackDrawFour: z.boolean(),
  multiDrop: z.boolean(),
});

export const DEFAULT_SETTINGS: z.infer<typeof roomSettingsSchema> = {
  mode: "classic",
  rounds: 3,
  turnTime: 30,
  maxPlayers: 8,
  showdownTime: 60,
  roundTime: 0,
  gameTime: 0,
  stackDrawTwo: true,
  stackDrawFour: true,
  multiDrop: false,
};

const id = z.string().min(1).max(64);

export const clientMessageSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("join"),
    code: z.string().min(1).max(12),
    /** Secret per-browser token; rejoining with it restores your seat, hand and score. */
    token: z.string().min(16).max(64),
    name: playerNameSchema,
    avatar: avatarSchema,
  }),
  /** Explicitly leave the room. A dropped connection only marks the player as away. */
  z.object({ type: z.literal("leave") }),
  z.object({ type: z.literal("settings"), settings: roomSettingsSchema.partial() }),
  z.object({ type: z.literal("start") }),
  /** Host only: skip the wait between rounds. */
  z.object({ type: z.literal("nextRound") }),
  /** Host only: from the final results back to the lobby. */
  z.object({ type: z.literal("lobby") }),
  z.object({ type: z.literal("kick"), playerId: id }),
  z.object({ type: z.literal("rename"), name: playerNameSchema }),
  /**
   * Play one card, or several identical ones (house rule). Wilds need a color; in No Mercy a 7
   * needs the player to swap hands with.
   */
  z.object({
    type: z.literal("play"),
    cardIds: z.array(id).min(1).max(4),
    color: cardColorSchema.optional(),
    targetId: id.optional(),
  }),
  /** Draw a card, or take the pending +2/+4 penalty. */
  z.object({ type: z.literal("draw") }),
  /** Keep the card you just drew and end your turn. */
  z.object({ type: z.literal("pass") }),
  /**
   * Pick the color when the top card is a Wild nobody picked for (round start, or after a Flip),
   * or the color you'll draw until, facing a Color Roulette.
   */
  z.object({ type: z.literal("chooseColor"), color: cardColorSchema }),
  /** Press the buzzer: you're down to your last card. */
  z.object({ type: z.literal("call") }),
  /** Catch a player who got down to one card without pressing the buzzer. */
  z.object({ type: z.literal("catch"), playerId: id }),
  /** Challenge the Wild +4 you're facing: was it played while holding the active color? */
  z.object({ type: z.literal("challenge") }),
  /** Say something to the table. Works in every phase. */
  z.object({ type: z.literal("chat"), text: z.string().trim().min(1).max(LIMITS.chatLength) }),
  /** Pop a reaction clip out of your avatar. Works in every phase. */
  z.object({ type: z.literal("react"), reaction: z.enum(REACTIONS) }),
]);

export type ClientMessage = z.infer<typeof clientMessageSchema>;
export type ClientMessageOf<T extends ClientMessage["type"]> = Extract<ClientMessage, { type: T }>;
