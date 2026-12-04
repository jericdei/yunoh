import { afterEach, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AWAY_TIMEOUT_MS, Room } from "./game/Room";
import { loadRooms, saveRooms } from "./persist";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function tempFile() {
  const dir = mkdtempSync(join(tmpdir(), "yunoh-"));
  dirs.push(dir);
  return join(dir, "nested", "rooms.json");
}

describe("saved rooms", () => {
  test("round-trip once, then the file is gone", () => {
    const file = tempFile();
    const room = new Room("ABCD", true);
    const state = room.toState();
    room.dispose();
    saveRooms(file, [state]);
    expect(loadRooms(file)).toEqual([state]);
    expect(existsSync(file)).toBe(false);
    expect(loadRooms(file)).toEqual([]);
  });

  test("old or incompatible saves are ignored", () => {
    const file = tempFile();
    saveRooms(file, []);
    writeFileSync(file, JSON.stringify({ version: 1, savedAt: Date.now() - AWAY_TIMEOUT_MS - 1, rooms: [{}] }));
    expect(loadRooms(file)).toEqual([]);
    writeFileSync(file, JSON.stringify({ version: 999, savedAt: Date.now(), rooms: [{}] }));
    expect(loadRooms(file)).toEqual([]);
    writeFileSync(file, "not json");
    expect(loadRooms(file)).toEqual([]);
  });
});
