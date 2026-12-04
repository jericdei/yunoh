"use client";

import type { ClientMessage, GameEvent, PlayerInfo, RoomSnapshot } from "@yunoh/shared";
import { createContext, type ReactNode, useContext, useEffect, useMemo, useRef } from "react";
import type { EventBus } from "@/hooks/useRoomConnection";

interface RoomContextValue {
  room: RoomSnapshot;
  self: PlayerInfo;
  isHost: boolean;
  /** Dealt into this round and still holding cards. */
  isActive: boolean;
  isMyTurn: boolean;
  send: (message: ClientMessage) => void;
  bus: EventBus;
  rename: (name: string) => void;
}

const RoomContext = createContext<RoomContextValue | null>(null);

export function RoomProvider({
  room,
  send,
  bus,
  rename,
  children,
}: {
  room: RoomSnapshot;
  send: RoomContextValue["send"];
  bus: EventBus;
  rename: RoomContextValue["rename"];
  children: ReactNode;
}) {
  const value = useMemo(() => {
    const self = room.players.find((p) => p.id === room.selfId);
    if (!self) throw new Error("Snapshot does not include the current player");
    return {
      room,
      self,
      isHost: self.isHost,
      isActive: room.phase === "playing" && self.inRound && self.place === null,
      isMyTurn: room.phase === "playing" && room.table?.turnId === self.id,
      send,
      bus,
      rename,
    };
  }, [room, send, bus, rename]);

  return <RoomContext.Provider value={value}>{children}</RoomContext.Provider>;
}

export function useRoom(): RoomContextValue {
  const context = useContext(RoomContext);
  if (!context) throw new Error("useRoom must be used inside <RoomProvider>");
  return context;
}

/** Runs `handler` for every game event while mounted. */
export function useGameEvent(handler: (event: GameEvent) => void): void {
  const { bus } = useRoom();
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => bus.subscribe((event) => ref.current(event)), [bus]);
}

export function playerName(room: RoomSnapshot, id: string): string {
  if (id === room.selfId) return "You";
  return room.players.find((p) => p.id === id)?.name ?? "Someone";
}
