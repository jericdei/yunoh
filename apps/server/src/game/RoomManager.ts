import { Room, type RoomDeps, type RoomState } from "./Room";
import { randomCode } from "./random";

/** Rooms nobody joins within this window are discarded. */
const UNCLAIMED_ROOM_TTL_MS = 60_000;

export class RoomManager {
  private readonly rooms = new Map<string, Room>();

  constructor(private readonly deps: Omit<RoomDeps, "onEmpty"> = {}) {}

  get(code: string): Room | undefined {
    return this.rooms.get(code.toUpperCase());
  }

  create(isPrivate: boolean): Room {
    let code = randomCode();
    while (this.rooms.has(code)) code = randomCode();

    const room = new Room(code, isPrivate, { ...this.deps, onEmpty: () => this.rooms.delete(code) });
    this.rooms.set(code, room);
    setTimeout(() => {
      if (room.playerCount === 0) this.rooms.delete(code);
    }, UNCLAIMED_ROOM_TTL_MS);
    return room;
  }

  /** The busiest public room still in its lobby with a free seat, or a fresh one. */
  findOrCreatePublic(): Room {
    const open = [...this.rooms.values()]
      .filter((room) => !room.isPrivate && !room.isFull && room.summary().phase === "lobby")
      .sort((a, b) => b.playerCount - a.playerCount);
    return open[0] ?? this.create(false);
  }

  /** Every room someone is in, for saving before a restart. */
  toState(): RoomState[] {
    return [...this.rooms.values()].filter((room) => room.playerCount > 0).map((room) => room.toState());
  }

  /** Brings saved rooms back. A room that fails to load is skipped, not fatal. Returns how many loaded. */
  restore(states: RoomState[]): number {
    let restored = 0;
    for (const state of states) {
      try {
        const code = state.code;
        const room = Room.fromState(state, { ...this.deps, onEmpty: () => this.rooms.delete(code) });
        this.rooms.set(code, room);
        restored++;
      } catch (error) {
        console.error(`Couldn't restore room ${state.code}:`, error);
      }
    }
    return restored;
  }

  dispose(): void {
    for (const room of this.rooms.values()) room.dispose();
  }
}
