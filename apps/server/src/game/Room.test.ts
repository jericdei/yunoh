import { afterEach, describe, expect, jest, test } from "bun:test";
import {
  CLOSE_CODE_KICKED,
  type ClientMessage,
  REACTION_COOLDOWN_MS,
  type RoomSnapshot,
  type ServerMessage,
} from "@yunoh/shared";
import { type PlayerConnection, Room } from "./Room";
import type { Round } from "./Round";

const rooms: Room[] = [];
afterEach(() => {
  for (const room of rooms.splice(0)) room.dispose();
});

function connect(room: Room, name: string) {
  const inbox: ServerMessage[] = [];
  const connection: PlayerConnection = {
    token: `token-${name}-0123456789`,
    name,
    avatar: { emoji: "🦊", color: "#f43f5e" },
    send: (message) => inbox.push(message),
    close: () => {},
  };
  room.join(connection);
  const state = (): RoomSnapshot => {
    const last = inbox.findLast((m) => m.type === "state");
    if (last?.type !== "state") throw new Error("no state yet");
    return last.state;
  };
  return { connection, inbox, state, send: (message: ClientMessage) => room.handle(connection, message) };
}

function newRoom() {
  const room = new Room("TEST", true);
  rooms.push(room);
  return room;
}

/** Plays until the round ends: every turn plays the first legal card, or draws. */
function playOutRound(room: Room, players: ReturnType<typeof connect>[]) {
  for (let step = 0; step < 2000; step++) {
    const view = players[0]!.state();
    if (view.phase !== "playing") return;
    const turnId = view.table!.turnId!;
    const player = players.find((p) => p.state().selfId === turnId)!;
    // The round started on a Wild: its color comes first.
    if (player.state().table!.awaitingColor) player.send({ type: "chooseColor", color: "red" });
    const before = JSON.stringify(player.state().table);
    for (const card of player.state().table!.hand) {
      player.send({ type: "play", cardIds: [card.id], color: "red" });
      if (JSON.stringify(player.state().table) !== before) break;
    }
    const table = player.state().table;
    if (player.state().phase !== "playing" || !table) continue;
    if (JSON.stringify(table) !== before) continue;
    if (table.drawnCardId) player.send({ type: "pass" });
    else player.send({ type: "draw" });
  }
  throw new Error(`round never ended (${room.code})`);
}

describe("Room", () => {
  test("the first player to join is the host, and only the host changes settings", () => {
    const room = newRoom();
    const ana = connect(room, "Ana");
    const ben = connect(room, "Ben");
    expect(ana.state().players[0]!.isHost).toBe(true);
    ben.send({ type: "settings", settings: { rounds: 7 } });
    expect(ana.state().settings.rounds).toBe(3);
    ana.send({ type: "settings", settings: { rounds: 2, multiDrop: true } });
    expect(ben.state().settings.rounds).toBe(2);
    expect(ben.state().settings.multiDrop).toBe(true);
  });

  test("a game needs two players", () => {
    const room = newRoom();
    const ana = connect(room, "Ana");
    ana.send({ type: "start" });
    expect(ana.state().phase).toBe("lobby");
  });

  test("hands are private: you only see your own cards", () => {
    const room = newRoom();
    const ana = connect(room, "Ana");
    const ben = connect(room, "Ben");
    ana.send({ type: "start" });
    expect(ana.state().table!.hand).toHaveLength(7);
    const anaIds = new Set(ana.state().table!.hand.map((c) => c.id));
    expect(ben.state().table!.hand.some((c) => anaIds.has(c.id))).toBe(false);
    expect(ben.state().players.find((p) => p.name === "Ana")!.cardCount).toBe(7);
  });

  test("plays every round, adds up scores and ends on the final results", () => {
    const room = newRoom();
    const players = [connect(room, "Ana"), connect(room, "Ben"), connect(room, "Cy")];
    players[0]!.send({ type: "settings", settings: { rounds: 2 } });
    players[0]!.send({ type: "start" });

    playOutRound(room, players);
    let view = players[0]!.state();
    expect(view.phase).toBe("roundEnd");
    expect(view.lastRound!.placements.map((p) => p.place)).toEqual([1, 2, 3]);
    const winner = view.lastRound!.placements[0]!;
    expect(winner.points).toBeGreaterThan(0);
    expect(view.lastRound!.placements[2]!.points).toBe(0);

    players[0]!.send({ type: "nextRound" });
    expect(players[0]!.state().round).toBe(2);
    playOutRound(room, players);
    view = players[0]!.state();
    expect(view.phase).toBe("gameEnd");
    const total = view.players.reduce((sum, p) => sum + p.score, 0);
    expect(total).toBeGreaterThan(winner.points);

    players[0]!.send({ type: "lobby" });
    expect(players[0]!.state().phase).toBe("lobby");
  });

  test("a refused move is reported to that player only", () => {
    const room = newRoom();
    const ana = connect(room, "Ana");
    const ben = connect(room, "Ben");
    ana.send({ type: "start" });
    const turnId = ana.state().table!.turnId;
    const idle = ana.state().selfId === turnId ? ben : ana;
    const other = idle === ana ? ben : ana;
    const before = other.inbox.length;
    idle.send({ type: "draw" });
    expect(idle.inbox.some((m) => m.type === "error")).toBe(true);
    expect(other.inbox.length).toBe(before);
  });

  test("leaving mid-game with two players goes back to the lobby", () => {
    const room = newRoom();
    const ana = connect(room, "Ana");
    const ben = connect(room, "Ben");
    ana.send({ type: "start" });
    room.leave(ben.connection);
    expect(ana.state().phase).toBe("lobby");
  });

  test("reconnecting with the same token gets your seat and hand back", () => {
    const room = newRoom();
    const ana = connect(room, "Ana");
    connect(room, "Ben");
    ana.send({ type: "start" });
    const hand = ana.state().table!.hand.map((c) => c.id);
    room.disconnect(ana.connection);
    const again = connect(room, "Ana");
    expect(again.state().table!.hand.map((c) => c.id)).toEqual(hand);
    expect(again.state().players).toHaveLength(2);
  });

  test("chat reaches everyone, and people who join later get the history", () => {
    const room = newRoom();
    const ana = connect(room, "Ana");
    const ben = connect(room, "Ben");
    ana.send({ type: "chat", text: "good luck!" });

    const chats = (inbox: ServerMessage[]) =>
      inbox.flatMap((m) => (m.type === "chat" ? m.messages.map((c) => `${c.name}: ${c.text}`) : []));
    expect(chats(ana.inbox)).toEqual(["Ana: good luck!"]);
    expect(chats(ben.inbox)).toEqual(["Ana: good luck!"]);

    const cy = connect(room, "Cy");
    const history = cy.inbox.find((m) => m.type === "chat");
    expect(history?.type === "chat" && history.history).toBe(true);
    expect(chats(cy.inbox)).toEqual(["Ana: good luck!"]);
  });

  test("a round of three that's down to two starts the showdown clock", () => {
    const room = newRoom();
    const ana = connect(room, "Ana");
    const ben = connect(room, "Ben");
    const cy = connect(room, "Cy");
    ana.send({ type: "start" });
    expect(ana.state().showdown).toBeNull();
    expect(ana.state().roundTimer).toBeNull(); // Off by default.
    room.leave(cy.connection);
    expect(ana.state().showdown).toMatchObject({ totalMs: 60_000 });
    expect(ben.state().showdown).not.toBeNull();
  });

  test("no showdown in a two-player game, or when it's turned off", () => {
    const duo = newRoom();
    const ana = connect(duo, "Ana");
    connect(duo, "Ben");
    ana.send({ type: "start" });
    expect(ana.state().showdown).toBeNull();

    const room = newRoom();
    const host = connect(room, "Ana");
    connect(room, "Ben");
    const cy = connect(room, "Cy");
    host.send({ type: "settings", settings: { showdownTime: 0 } });
    host.send({ type: "start" });
    room.leave(cy.connection);
    expect(host.state().showdown).toBeNull();
  });

  test("the round clock knocks out the lowest hand each time it runs out, then starts over", () => {
    jest.useFakeTimers();
    try {
      const room = newRoom();
      const players = ["Ana", "Ben", "Cy", "Dee"].map((name) => connect(room, name));
      const host = players[0]!;
      host.send({ type: "settings", settings: { roundTime: 60, showdownTime: 30 } });
      host.send({ type: "start" });
      expect(host.state().roundTimer).toMatchObject({ totalMs: 60_000 });

      jest.advanceTimersByTime(60_000);
      let view = host.state();
      expect(view.players.filter((p) => p.place !== null)).toHaveLength(1);
      expect(view.roundTimer).toMatchObject({ totalMs: 60_000, remainingMs: 60_000 }); // Started over.

      jest.advanceTimersByTime(60_000);
      view = host.state();
      expect(view.players.filter((p) => p.place !== null)).toHaveLength(2);
      // Two left in a round of four: the showdown takes over from the round clock.
      expect(view.roundTimer).toBeNull();
      expect(view.showdown).toMatchObject({ totalMs: 30_000 });

      jest.advanceTimersByTime(30_000);
      view = host.state();
      expect(view.phase).toBe("roundEnd");
      expect(view.lastRound!.placements.map((p) => p.place)).toEqual([1, 2, 3, 4]);
    } finally {
      jest.useRealTimers();
    }
  });

  test("the game timer ends the round, placing everyone by hand value, and turns the other clocks off", () => {
    jest.useFakeTimers();
    try {
      const room = newRoom();
      const players = ["Ana", "Ben", "Cy", "Dee"].map((name) => connect(room, name));
      const host = players[0]!;
      // A 60s turn clock: nobody times out (and draws) before the game timer runs out.
      host.send({
        type: "settings",
        settings: { rounds: 2, gameTime: 60, turnTime: 60, roundTime: 30, showdownTime: 30 },
      });
      host.send({ type: "start" });
      let view = host.state();
      expect(view.gameTimer).toMatchObject({ totalMs: 60_000, remainingMs: 60_000 });
      expect(view.roundTimer).toBeNull();

      // Known hands: Dee 3 points, Ana 9, Cy 20 (a Skip), Ben 50 (a Wild).
      const round = (room as unknown as { round: Round }).round;
      const ids = Object.fromEntries(view.players.map((p) => [p.name, p.id]));
      const num = (id: string, value: number) => ({ id, kind: "number" as const, color: "red" as const, value });
      round.hands.set(ids.Dee!, [num("d1", 1), num("d2", 2)]);
      round.hands.set(ids.Ana!, [num("a1", 9)]);
      round.hands.set(ids.Cy!, [{ id: "c1", kind: "skip", color: "blue", value: null }]);
      round.hands.set(ids.Ben!, [{ id: "b1", kind: "wild", color: null, value: null }]);

      // The round clock (30s) would have knocked someone out by now: it's off.
      jest.advanceTimersByTime(59_000);
      expect(host.state().players.every((p) => p.place === null)).toBe(true);
      expect(host.state().phase).toBe("playing");
      expect(host.state().showdown).toBeNull();

      jest.advanceTimersByTime(1_000);
      view = host.state();
      expect(view.phase).toBe("roundEnd");
      expect(view.lastRound!.placements).toMatchObject([
        { name: "Dee", place: 1, points: 79 },
        { name: "Ana", place: 2, points: 70 },
        { name: "Cy", place: 3, points: 50 },
        { name: "Ben", place: 4, points: 0, cardsLeft: 1 },
      ]);

      // The next round gets a fresh clock.
      host.send({ type: "nextRound" });
      expect(host.state().gameTimer).toMatchObject({ remainingMs: 60_000 });
    } finally {
      jest.useRealTimers();
    }
  });

  test("the round clock starts over when a player empties their hand", () => {
    jest.useFakeTimers();
    try {
      let now = 0;
      const room = new Room("TEST", true, { now: () => now });
      rooms.push(room);
      // Four players, so one finishing still leaves three (two would start the showdown instead).
      const players = ["Ana", "Ben", "Cy", "Dee"].map((name) => connect(room, name));
      const host = players[0]!;
      host.send({ type: "settings", settings: { roundTime: 60, turnTime: 60 } });
      host.send({ type: "start" });
      now += 40_000;
      jest.advanceTimersByTime(40_000);

      // Whoever's on turn holds a single wild and plays it.
      const round = (room as unknown as { round: Round }).round;
      const current = round.current!;
      round.hands.set(current, [{ id: "last-wild", kind: "wild", color: null, value: null }]);
      const player = players.find((p) => p.state().selfId === current)!;
      if (round.awaitingColor) player.send({ type: "chooseColor", color: "red" }); // Started on a Wild.
      player.send({ type: "play", cardIds: ["last-wild"], color: "red" });

      const view = host.state();
      expect(view.players.find((p) => p.id === current)!.place).toBe(1);
      expect(view.roundTimer).toMatchObject({ remainingMs: 60_000 }); // Not 20s: it started over.

      // And the old countdown is gone: 20s later nobody else has been knocked out.
      now += 20_000;
      jest.advanceTimersByTime(20_000);
      expect(host.state().players.filter((p) => p.place !== null)).toHaveLength(1);
    } finally {
      jest.useRealTimers();
    }
  });

  test("reactions reach everyone, one at a time per player", () => {
    let now = 0;
    const room = new Room("TEST", true, { now: () => now });
    rooms.push(room);
    const ana = connect(room, "Ana");
    const ben = connect(room, "Ben");
    const reactions = () =>
      ben.inbox.flatMap((m) => (m.type === "event" && m.event.kind === "reaction" ? [m.event.emoji] : []));
    ana.send({ type: "react", emoji: "🔥" });
    ana.send({ type: "react", emoji: "😂" }); // Too soon: dropped.
    now += 1_000;
    ana.send({ type: "react", emoji: "😭" }); // Still cooling down.
    ben.send({ type: "react", emoji: "💀" }); // Ben's cooldown is his own.
    now += REACTION_COOLDOWN_MS - 1_200; // A bit early (network jitter) still counts.
    ana.send({ type: "react", emoji: "👏" });
    expect(reactions()).toEqual(["🔥", "💀", "👏"]);
  });

  test("a kicked player is removed but can join again", () => {
    const room = newRoom();
    const ana = connect(room, "Ana");
    const ben = connect(room, "Ben");
    const closes: number[] = [];
    ben.connection.close = (code) => closes.push(code);
    ana.send({ type: "kick", playerId: ben.state().selfId });
    expect(closes).toEqual([CLOSE_CODE_KICKED]);
    expect(ana.state().players.map((p) => p.name)).toEqual(["Ana"]);

    expect(room.join({ ...ben.connection, send: () => {} })).toEqual({ ok: true });
    expect(ana.state().players.map((p) => p.name)).toEqual(["Ana", "Ben"]);
  });

  test("chat is rate limited per player", () => {
    let now = 0;
    const room = new Room("TEST", true, { now: () => now });
    rooms.push(room);
    const ana = connect(room, "Ana");
    for (let i = 0; i < 6; i++) ana.send({ type: "chat", text: `hi ${i}` });
    const sent = () => ana.inbox.filter((m) => m.type === "chat" && !m.history).length;
    expect(sent()).toBe(5);
    expect(ana.inbox.at(-1)?.type).toBe("error");

    now += 5_000;
    ana.send({ type: "chat", text: "again" });
    expect(sent()).toBe(6);
  });

  describe("surviving a restart", () => {
    /** Saves the room as JSON (like the file on disk) and brings it back on a "new server". */
    function restart(room: Room, now?: () => number) {
      const saved = JSON.parse(JSON.stringify(room.toState()));
      room.dispose();
      const restored = Room.fromState(saved, { now });
      rooms.push(restored);
      return restored;
    }

    test("a game in progress picks up where it left off, and players get their seats back", () => {
      const room = newRoom();
      const ana = connect(room, "Ana");
      const ben = connect(room, "Ben");
      ana.send({ type: "chat", text: "gl" });
      ana.send({ type: "start" });
      const before = ana.state();

      const restored = restart(room);
      expect(restored.summary()).toMatchObject({ code: "TEST", players: 2, phase: "playing" });

      const ana2 = connect(restored, "Ana"); // Same token as before.
      const after = ana2.state();
      expect(after.selfId).toBe(before.selfId);
      expect(after.table!.hand).toEqual(before.table!.hand);
      expect(after.table!.turnId).toBe(before.table!.turnId);
      expect(after.table!.discard).toEqual(before.table!.discard);
      expect(after.players.map((p) => p.cardCount)).toEqual(before.players.map((p) => p.cardCount));
      // Ben hasn't reconnected yet: still seated, just away.
      const benBefore = before.players.find((p) => p.name === "Ben")!;
      expect(after.players.find((p) => p.name === "Ben")).toMatchObject({
        isAway: true,
        cardCount: benBefore.cardCount,
      });
      expect(ana2.inbox.find((m) => m.type === "chat" && m.history)).toMatchObject({
        messages: [{ text: "gl" }],
      });

      // And the game keeps going.
      const ben2 = connect(restored, "Ben");
      expect(ben2.state().table!.hand).toEqual(ben.state().table!.hand);
    });

    test("clocks resume with the time they had left, and nobody is rushed while reconnecting", () => {
      let now = 0;
      const room = new Room("TEST", true, { now: () => now });
      rooms.push(room);
      const ana = connect(room, "Ana");
      connect(room, "Ben");
      ana.send({ type: "settings", settings: { roundTime: 120 } });
      ana.send({ type: "start" });
      now += 50_000;

      const restored = restart(room, () => now);
      const ana2 = connect(restored, "Ana");
      const view = ana2.state();
      expect(view.roundTimer).toMatchObject({ remainingMs: 70_000, totalMs: 120_000 });
      // Whoever's turn it is (maybe Ben, still away) has a full turn clock, not the short away one.
      expect(view.timer).toMatchObject({ remainingMs: 30_000 });
    });

    test("the game timer resumes with the time it had left", () => {
      let now = 0;
      const room = new Room("TEST", true, { now: () => now });
      rooms.push(room);
      const ana = connect(room, "Ana");
      connect(room, "Ben");
      ana.send({ type: "settings", settings: { gameTime: 300 } });
      ana.send({ type: "start" });
      now += 100_000;

      const view = connect(
        restart(room, () => now),
        "Ana",
      ).state();
      expect(view.gameTimer).toMatchObject({ remainingMs: 200_000, totalMs: 300_000 });
      expect(view.roundTimer).toBeNull();
    });

    test("round results keep counting down to the next round", () => {
      let now = 0;
      const room = new Room("TEST", true, { now: () => now });
      rooms.push(room);
      const players = [connect(room, "Ana"), connect(room, "Ben")];
      players[0]!.send({ type: "start" });
      playOutRound(room, players);
      expect(players[0]!.state().phase).toBe("roundEnd");
      now += 2_000;

      const restored = restart(room, () => now);
      const view = connect(restored, "Ana").state();
      expect(view.phase).toBe("roundEnd");
      expect(view.lastRound!.placements).toHaveLength(2);
      expect(view.timer).toMatchObject({ remainingMs: 10_000, totalMs: 12_000 });
    });
  });
});
