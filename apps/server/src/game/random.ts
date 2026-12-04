import { ROOM_CODE_LENGTH } from "@yunoh/shared";

export function shuffle<T>(items: readonly T[], random = Math.random): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
}

export function sample<T>(items: readonly T[], count: number, random = Math.random): T[] {
  return shuffle(items, random).slice(0, count);
}

export function pickOne<T>(items: readonly T[], random = Math.random): T {
  if (items.length === 0) throw new Error("Cannot pick from an empty list");
  return items[Math.floor(random() * items.length)]!;
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function randomCode(length = ROOM_CODE_LENGTH, random = Math.random): string {
  return Array.from({ length }, () => pickOne([...CODE_ALPHABET], random)).join("");
}
