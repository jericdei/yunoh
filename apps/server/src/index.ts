import { config } from "./config";
import { RoomManager } from "./game/RoomManager";
import { json, preflight } from "./http";
import { createSocketData, createSocketHandlers } from "./socket";

const rooms = new RoomManager();

const server = Bun.serve({
  port: config.port,
  routes: {
    "/api/health": () => json({ ok: true }),
    "/api/rooms": { POST: () => json({ code: rooms.create(true).code }) },
    "/api/rooms/quick": { POST: () => json({ code: rooms.findOrCreatePublic().code }) },
    "/api/rooms/:code": {
      GET: (req) => {
        const room = rooms.get(req.params.code);
        return room ? json(room.summary()) : json({ error: "Room not found" }, 404);
      },
    },
  },
  fetch(req, server) {
    if (req.method === "OPTIONS") return preflight();
    if (new URL(req.url).pathname === "/ws") {
      return server.upgrade(req, { data: createSocketData() }) ? undefined : json({ error: "Upgrade failed" }, 400);
    }
    return json({ error: "Not found" }, 404);
  },
  websocket: createSocketHandlers(rooms),
});

console.log(`🃏 yunoh server listening on ${server.url}`);

function shutdown() {
  rooms.dispose();
  server.stop(true);
  process.exit(0);
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
