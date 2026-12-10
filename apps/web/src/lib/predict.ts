import { type ClientMessageOf, drawPenalty, needsColor, type RoomSnapshot } from "@yunoh/shared";

/** The discard pile keeps this many cards visible (as the server does). */
const VISIBLE_DISCARD = 6;

/**
 * Our best guess at the room right after we play these cards, shown until the server's answer
 * arrives so a play feels instant. Only what we can be sure of: the cards leave the hand and land
 * on the pile, and it's no longer our turn (`turnId: null` until the server says whose it is).
 * Swaps, flips and the like wait for the server. `null` when the play doesn't look legal from here.
 */
export function predictPlay(room: RoomSnapshot, message: ClientMessageOf<"play">): RoomSnapshot | null {
  const table = room.table;
  if (room.phase !== "playing" || !table || table.turnId !== room.selfId || table.awaitingColor) return null;
  const played = message.cardIds.map((id) => table.hand.find((card) => card.id === id));
  if (played.some((card) => !card)) return null;
  const cards = played as NonNullable<(typeof played)[number]>[];
  const last = cards.at(-1)!;
  if (needsColor(last) && !message.color) return null;

  const ids = new Set(message.cardIds);
  let hand = table.hand.filter((card) => !ids.has(card.id));
  let thrown = cards;
  // Discard All takes every other card of its color with it.
  if (last.kind === "discardAll") {
    thrown = [...hand.filter((card) => card.color === last.color), ...cards];
    hand = hand.filter((card) => card.color !== last.color);
  }

  const penalty = drawPenalty(last);
  return {
    ...room,
    // Our turn is over; the server's answer starts the next one.
    timer: null,
    players: room.players.map((p) => (p.id === room.selfId ? { ...p, cardCount: hand.length } : p)),
    table: {
      ...table,
      hand,
      discard: [...table.discard, ...thrown].slice(-VISIBLE_DISCARD),
      color: needsColor(last) ? message.color! : last.color,
      turnId: null,
      drawnCardId: null,
      pendingDraw: penalty > 0 ? table.pendingDraw + penalty : 0,
      pendingColor: false,
      challenge: null,
    },
  };
}
