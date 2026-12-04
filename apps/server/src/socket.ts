import { type ClientMessage, type ClientMessageOf, clientMessageSchema, type ServerMessage } from "@yunoh/shared";
import type { ServerWebSocket } from "bun";
import type { PlayerConnection, Room } from "./game/Room";
import type { RoomManager } from "./game/RoomManager";

export interface SocketData {
  room: Room | null;
  connection: PlayerConnection | null;
}

type Socket = ServerWebSocket<SocketData>;

export function createSocketData(): SocketData {
  return { room: null, connection: null };
}

export function createSocketHandlers(rooms: RoomManager) {
  const send = (ws: Socket, message: ServerMessage): void => {
    ws.send(JSON.stringify(message));
  };

  const join = (ws: Socket, { code, token, name, avatar }: ClientMessageOf<"join">): void => {
    if (ws.data.room) return;
    const room = rooms.get(code);
    if (!room) return send(ws, { type: "error", message: "That room doesn't exist (anymore)." });

    const connection: PlayerConnection = {
      token,
      name,
      avatar,
      send: (message) => send(ws, message),
      close: (closeCode, reason) => ws.close(closeCode, reason),
    };
    const result = room.join(connection);
    if (!result.ok) return send(ws, { type: "error", message: result.error });
    ws.data.room = room;
    ws.data.connection = connection;
  };

  return {
    message(ws: Socket, raw: string | Buffer): void {
      const message = parseMessage(raw);
      const { room, connection } = ws.data;
      if (!message) send(ws, { type: "error", message: "Invalid message." });
      else if (message.type === "join") join(ws, message);
      else if (message.type === "leave") {
        if (room && connection) room.leave(connection);
        ws.data.room = null;
        ws.data.connection = null;
      } else if (room && connection) room.handle(connection, message);
    },
    close(ws: Socket) {
      const { room, connection } = ws.data;
      if (room && connection) room.disconnect(connection);
      ws.data.room = null;
      ws.data.connection = null;
    },
  };
}

function parseMessage(raw: string | Buffer): ClientMessage | null {
  try {
    const result = clientMessageSchema.safeParse(JSON.parse(String(raw)));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}
