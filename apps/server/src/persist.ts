import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { AWAY_TIMEOUT_MS, type RoomState } from "./game/Room";

/**
 * Rooms live in memory, so a restart (a deploy) would end every game. Instead the server writes
 * them to a file on shutdown and reads them back on boot, and players reconnect to where they were.
 */

/** Bump when `RoomState` changes in a way older saves can't be read with. */
const SAVE_VERSION = 1;

interface SaveFile {
  version: number;
  savedAt: number;
  rooms: RoomState[];
}

export function saveRooms(file: string, rooms: RoomState[]): void {
  const data: SaveFile = { version: SAVE_VERSION, savedAt: Date.now(), rooms };
  mkdirSync(dirname(file), { recursive: true });
  // Write then rename, so a crash mid-write never leaves half a file.
  const temp = `${file}.tmp`;
  writeFileSync(temp, JSON.stringify(data));
  renameSync(temp, file);
}

/**
 * Reads and deletes the save. Ignored when it's from an incompatible version, or older than the
 * away timeout (everyone would have lost their seat by now anyway).
 */
export function loadRooms(file: string): RoomState[] {
  if (!existsSync(file)) return [];
  try {
    const data = JSON.parse(readFileSync(file, "utf8")) as SaveFile;
    if (data.version !== SAVE_VERSION) {
      console.warn(`Ignoring saved rooms: version ${data.version}, expected ${SAVE_VERSION}`);
      return [];
    }
    if (Date.now() - data.savedAt > AWAY_TIMEOUT_MS) {
      console.warn("Ignoring saved rooms: too old");
      return [];
    }
    return data.rooms;
  } catch (error) {
    console.error("Couldn't read saved rooms:", error);
    return [];
  } finally {
    // Only ever restored once: a later crash must not bring back stale rooms.
    rmSync(file, { force: true });
  }
}
