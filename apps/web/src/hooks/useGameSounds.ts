"use client";

import type { GameEvent, RoomSnapshot } from "@yunoh/shared";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { type AudioPrefs, type Sfx, sound } from "@/lib/sound";
import type { EventBus } from "./useRoomConnection";

const SERVER_PREFS: AudioPrefs = { music: true, sfx: true, reacts: true };
/** The clock ticks during the last seconds of your own turn. */
const TICK_FROM_SECONDS = 5;

/** The user's music/SFX toggles, persisted per browser. */
export function useAudioPrefs() {
  const prefs = useSyncExternalStore(
    (listener) => sound.subscribe(listener),
    () => sound.getPrefs(),
    () => SERVER_PREFS,
  );
  return { prefs, setPrefs: (patch: Partial<AudioPrefs>) => sound.setPrefs(patch) };
}

function soundFor(event: GameEvent, selfId: string | undefined): Sfx | null {
  switch (event.kind) {
    case "deal":
    case "shuffle":
    case "flip":
    case "swap":
    case "rotate":
      return "shuffle";
    case "mercy":
      return "caught";
    case "play":
      return null; // Played in the listener below (unless we already did, for our own predicted play).
    case "draw":
      return "draw";
    case "skip":
      return "skip";
    case "call":
      return "yunoh";
    case "caught":
      return "caught";
    case "challenge":
      return event.success ? "close" : "caught";
    case "finish":
      return "correct-other";
    case "timeout":
      return event.playerId === selfId ? "error" : null;
    case "color":
      return "select";
    case "reaction":
      return null; // The clip has its own sound.
    case "notice":
      return event.tone === "warning" ? "error" : null;
  }
}

/** Background music while in a room, and sound effects for what happens in it. */
export function useGameSounds(room: RoomSnapshot | null, bus: EventBus) {
  useEffect(() => {
    sound.preload();
    sound.setMusicWanted(true);
    return () => sound.setMusicWanted(false);
  }, []);

  const selfRef = useRef(room?.selfId);
  selfRef.current = room?.selfId;
  useEffect(
    () =>
      bus.subscribe((event) => {
        if (event.kind === "play") {
          const ours = event.cards.some((card) => bus.predicted.delete(card.id));
          if (!ours) sound.play("card");
          return;
        }
        const name = soundFor(event, selfRef.current);
        if (name) sound.play(name);
      }),
    [bus],
  );

  // ── Diffs between snapshots: whose turn, who came and went, phase changes ──
  const prev = useRef<RoomSnapshot | null>(null);
  useEffect(() => {
    const before = prev.current;
    prev.current = room;
    if (!room || !before) return;
    const myTurn = room.phase === "playing" && room.table?.turnId === room.selfId;
    const wasMyTurn = before.phase === "playing" && before.table?.turnId === room.selfId;
    if (myTurn && !wasMyTurn) sound.play("your-turn");
    if (room.phase !== before.phase) {
      if (room.phase === "roundEnd") sound.play("turn-end");
      if (room.phase === "gameEnd") sound.play("game-over");
    }
    const had = new Set(before.players.map((p) => p.id));
    const has = new Set(room.players.map((p) => p.id));
    if (room.players.some((p) => !had.has(p.id))) sound.play("join");
    if (before.players.some((p) => !has.has(p.id))) sound.play("leave");
  }, [room]);

  // ── Ticking at the end of your own turn ──
  const myTimer = room?.phase === "playing" && room.table?.turnId === room.selfId ? room.timer : null;
  useEffect(() => {
    if (!myTimer) return;
    const endsAt = Date.now() + myTimer.remainingMs;
    const handles: ReturnType<typeof setTimeout>[] = [];
    for (let second = TICK_FROM_SECONDS; second >= 1; second--) {
      const delay = endsAt - second * 1000 - Date.now();
      if (delay >= 0) handles.push(setTimeout(() => sound.play("tick"), delay));
    }
    return () => handles.forEach(clearTimeout);
  }, [myTimer]);
}
