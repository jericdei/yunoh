"use client";

import {
  type ChatMessage,
  CLOSE_CODE_KICKED,
  CLOSE_CODE_REPLACED,
  type ClientMessage,
  type GameEvent,
  type RoomSnapshot,
  type ServerMessage,
} from "@yunoh/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { getWebSocketUrl } from "@/lib/config";
import type { Profile } from "@/lib/profile";
import { getSessionToken } from "@/lib/session";

const RETRY_DELAYS_MS = [500, 1_000, 2_000, 4_000];
/** Chat messages kept on the client. */
const CHAT_KEEP = 100;

/**
 * - `connecting`: first attempt to join.
 * - `reconnecting`: we were in the room and lost the connection; retrying in the background.
 * - `disconnected`: never managed to join.
 */
export type ConnectionStatus = "connecting" | "connected" | "reconnecting" | "disconnected";

type Listener = (event: GameEvent) => void;

/**
 * Game events (a card played, the buzzer, …) for animations and sounds. They're dispatched
 * outside React state, so a card flying across the table doesn't re-render the whole screen.
 */
export class EventBus {
  private readonly listeners = new Set<Listener>();
  /** Who played each card recently, so the discard pile can fly it in from their seat. */
  readonly cardOrigins = new Map<string, string>();

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit(event: GameEvent): void {
    if (event.kind === "play") {
      for (const card of event.cards) this.cardOrigins.set(card.id, event.playerId);
      // Keep the map small: only recent plays matter for animations.
      while (this.cardOrigins.size > 40) this.cardOrigins.delete(this.cardOrigins.keys().next().value as string);
    }
    for (const listener of this.listeners) listener(event);
  }
}

/**
 * Connects to a room over WebSocket and exposes its live state. A dropped connection (e.g.
 * switching apps on a phone) doesn't leave the room: the server holds the seat and we reconnect
 * automatically. Only `leave()` removes the player.
 */
export function useRoomConnection(code: string, profile: Profile | null) {
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [error, setError] = useState<string | null>(null);
  /** The host kicked us. Not a ban: the player may join again. */
  const [kicked, setKicked] = useState(false);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [bus] = useState(() => new EventBus());
  const socketRef = useRef<WebSocket | null>(null);
  // Read at (re)join time, so renaming in the room doesn't tear down the connection.
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const hasProfile = profile !== null;

  useEffect(() => {
    if (!hasProfile) return;

    let disposed = false;
    let everJoined = false;
    let attempt = 0;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    setStatus("connecting");
    setError(null);
    setKicked(false);

    const connect = () => {
      clearTimeout(retryTimer);
      const previous = socketRef.current;
      if (previous && previous.readyState <= WebSocket.OPEN) return; // Connecting or open already.

      const socket = new WebSocket(getWebSocketUrl());
      socketRef.current = socket;
      let joined = false;

      socket.onopen = () => {
        socket.send(
          JSON.stringify({
            type: "join",
            code,
            token: getSessionToken(),
            ...(profileRef.current as Profile),
          } satisfies ClientMessage),
        );
      };
      socket.onmessage = (event: MessageEvent<string>) => {
        const message = JSON.parse(event.data) as ServerMessage;
        switch (message.type) {
          case "state":
            joined = everJoined = true;
            attempt = 0;
            setRoom(message.state);
            setStatus("connected");
            break;
          case "event":
            bus.emit(message.event);
            break;
          case "chat": {
            const incoming = message.messages;
            setChat((prev) => {
              if (message.history) return incoming;
              const lastId = prev.at(-1)?.id ?? 0;
              return [...prev, ...incoming.filter((m) => m.id > lastId)].slice(-CHAT_KEEP);
            });
            break;
          }
          case "error":
            if (joined) bus.emit({ kind: "notice", text: message.message, tone: "warning" });
            else {
              // Join rejected (room gone, full, …): retrying won't help.
              disposed = true;
              setError(message.message);
            }
            break;
        }
      };
      socket.onclose = (event) => {
        if (socketRef.current === socket) socketRef.current = null;
        if (disposed) return;
        if (event.code === CLOSE_CODE_REPLACED || event.code === CLOSE_CODE_KICKED) {
          disposed = true;
          setError(event.reason);
          setKicked(event.code === CLOSE_CODE_KICKED);
          return;
        }
        if (!everJoined && attempt >= RETRY_DELAYS_MS.length) {
          setStatus("disconnected");
          return;
        }
        if (everJoined) setStatus("reconnecting");
        // While in the background, wait to come back instead of retrying.
        if (document.visibilityState === "hidden") return;
        const delay = RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)];
        attempt++;
        retryTimer = setTimeout(connect, delay);
      };
    };

    connect();
    /** Back in the foreground or online: reconnect right away if the socket died while we were gone. */
    const resume = () => {
      if (disposed || document.visibilityState === "hidden") return;
      attempt = 0;
      connect();
    };
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("pageshow", resume);
    window.addEventListener("online", resume);

    return () => {
      disposed = true;
      clearTimeout(retryTimer);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("pageshow", resume);
      window.removeEventListener("online", resume);
      const socket = socketRef.current;
      socketRef.current = null;
      if (socket) {
        socket.onclose = null;
        socket.close();
      }
    };
  }, [code, hasProfile, bus]);

  const send = useCallback((message: ClientMessage) => {
    const socket = socketRef.current;
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  }, []);

  return { room, status, error, kicked, bus, send, chat };
}
