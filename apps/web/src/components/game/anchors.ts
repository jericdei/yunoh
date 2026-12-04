/**
 * Where things are on screen, so cards can fly between them: the draw pile, the discard pile,
 * each player's seat and your hand. Elements register themselves with `anchorRef`.
 */

const elements = new Map<string, HTMLElement>();
/** Where your own cards were when you tapped them, so they fly from the hand to the pile. */
const playedFrom = new Map<string, DOMRect>();
let dealtAt = 0;

export type AnchorKey = "deck" | "discard" | "hand" | `seat:${string}`;

export function anchorRef(key: AnchorKey) {
  return (element: HTMLElement | null) => {
    if (element) elements.set(key, element);
    else elements.delete(key);
  };
}

export function anchorRect(key: AnchorKey): DOMRect | null {
  return elements.get(key)?.getBoundingClientRect() ?? null;
}

export function center(rect: DOMRect): { x: number; y: number } {
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

/** Offset that moves an element at `to` onto `from`, for animating it back into place. */
export function offsetBetween(from: DOMRect, to: DOMRect): { x: number; y: number } {
  const a = center(from);
  const b = center(to);
  return { x: a.x - b.x, y: a.y - b.y };
}

export function rememberPlayedFrom(cardId: string, rect: DOMRect): void {
  playedFrom.set(cardId, rect);
  if (playedFrom.size > 8) playedFrom.delete(playedFrom.keys().next().value as string);
}

export function takePlayedFrom(cardId: string): DOMRect | null {
  const rect = playedFrom.get(cardId) ?? null;
  playedFrom.delete(cardId);
  return rect;
}

export function markDealt(): void {
  dealtAt = performance.now();
}

/** True right after a deal: new hand cards come in one by one instead of all at once. */
export function isDealing(): boolean {
  return performance.now() - dealtAt < 1500;
}

/** A stable pseudo-random number in [0, 1) for a card id, for a messy-looking discard pile. */
export function jitter(id: string, salt = 0): number {
  let hash = salt * 7919;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) | 0;
  return ((hash >>> 0) % 1000) / 1000;
}
