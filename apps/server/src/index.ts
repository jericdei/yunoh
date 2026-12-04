import { config } from "./config";
import { RoomManager } from "./game/RoomManager";
import { json, preflight } from "./http";
import { loadRooms, saveRooms } from "./persist";
import { createSocketData, createSocketHandlers } from "./socket";

const rooms = new RoomManager();
// Before listening, so players reconnecting after a deploy find their room.
const restored = rooms.restore(loadRooms(config.stateFile));
if (restored > 0) console.log(`♻️  Restored ${restored} room${restored === 1 ? "" : "s"}`);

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
  try {
    const saved = rooms.toState();
    saveRooms(config.stateFile, saved);
    console.log(`💾 Saved ${saved.length} room${saved.length === 1 ? "" : "s"}`);
  } catch (error) {
    console.error("Couldn't save rooms:", error);
  }
  rooms.dispose();
  server.stop(true);
  process.exit(0);
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
