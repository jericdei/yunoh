import {
  type Avatar,
  CHAT,
  type ChatMessage,
  CLOSE_CODE_KICKED,
  CLOSE_CODE_REPLACED,
  type ClientMessage,
  DEFAULT_SETTINGS,
  frontOf,
  type GameEvent,
  handPoints,
  MIN_PLAYERS_TO_START,
  type Phase,
  type Placement,
  type PlayerInfo,
  REACTION_CLIP_MS,
  type Reaction,
  type RoomSettings,
  type RoomSnapshot,
  type RoundResult,
  type ServerMessage,
  type TableView,
  TIMINGS,
  type Tone,
} from "@yunoh/shared";
import { type ActionResult, Round, type RoundState } from "./Round";
import { Scheduler } from "./scheduler";

/** What the transport layer hands to a room when someone joins. Compared by identity. */
export interface PlayerConnection {
  /** Secret, stable per browser. Lets a returning player reclaim their seat, hand and score. */
  token: string;
  name: string;
  avatar: Avatar;
  send: (message: ServerMessage) => void;
  close: (code: number, reason: string) => void;
}

interface Player extends PlayerConnection {
  /** Public id shown to other players; stays the same across reconnects. */
  id: string;
  score: number;
  connection: PlayerConnection;
  /** Lost their connection (e.g. switched apps on a phone) but still holds their seat. */
  away: boolean;
}

export interface RoomDeps {
  onEmpty?: (code: string) => void;
  now?: () => number;
  random?: () => number;
}

export type JoinResult = { ok: true } | { ok: false; error: string };

const TAKEOVER_REASON = "You opened this room in another tab.";
const KICKED_REASON = "The host removed you from this room.";

/** 1 → "1st", 2 → "2nd", 11 → "11th". */
function ordinal(n: number): string {
  const tens = n % 100;
  const suffix = tens >= 11 && tens <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${suffix}`;
}

/** How much earlier than the cooldown a reaction may arrive and still count. */
const REACTION_JITTER_MS = 500;

/** How long a disconnected player keeps their seat before they're removed from the room. */
export const AWAY_TIMEOUT_MS = 5 * 60_000;

/**
 * After a restart everyone is "away" until their browser reconnects. For this long, away players
 * still get the full turn clock instead of the short one, so the game doesn't race ahead of them.
 */
export const RESTORE_GRACE_MS = 30_000;

/** Everything a room needs to carry on after a server restart (e.g. a deploy). Plain JSON. */
export interface RoomState {
  code: string;
  isPrivate: boolean;
  settings: RoomSettings;
  hostId: string | null;
  phase: Phase;
  roundNumber: number;
  /** In seat order. */
  players: { id: string; token: string; name: string; avatar: Avatar; score: number }[];
  departed: [string, { id: string; score: number }][];
  round: { seats: string[]; dealerId: string; state: RoundState } | null;
  lastRound: RoundResult | null;
  chatLog: ChatMessage[];
  chatSeq: number;
  /** What was left on each running clock when the room was saved; they resume from there. */
  clocks: { phaseMs: number | null; roundMs: number | null; showdownMs: number | null; gameMs?: number | null };
}

/**
 * A game room: owns its players, settings and the phase machine
 * (lobby → playing → roundEnd → … → gameEnd → lobby). The rules of a round live in `Round`.
 * Transport-agnostic: it only talks to players through their `send` callback.
 */
export class Room {
  private readonly players = new Map<string, Player>();
  /** Scores of players who left during this game, keyed by token, so they get them back. */
  private readonly departed = new Map<string, { id: string; score: number }>();
  private readonly timers = new Scheduler();
  /** The turn clock, separate from phase timers so it can restart on every turn. */
  private readonly turnTimer = new Scheduler();
  /** The elimination clock (`settings.roundTime`): restarts every time it knocks a player out. */
  private readonly roundTimer = new Scheduler();
  private roundClock: { endsAt: number; totalMs: number } | null = null;
  /** How many players had finished when the round clock last (re)started. */
  private roundClockFinished = 0;
  /** The last two players' clock (`settings.showdownTime`), in rounds dealt to 3+. */
  private readonly showdownTimer = new Scheduler();
  private showdown: { endsAt: number; totalMs: number } | null = null;
  /** The per-round game clock (`settings.gameTime`). When it's on, the two clocks above are off. */
  private readonly gameTimer = new Scheduler();
  private gameClock: { endsAt: number; totalMs: number } | null = null;
  private readonly awayTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly now: () => number;
  private settings: RoomSettings = structuredClone(DEFAULT_SETTINGS);
  private hostId: string | null = null;
  private phase: Phase = "lobby";
  private roundNumber = 0;
  private round: Round | null = null;
  private lastRound: RoundResult | null = null;
  private deadline: { endsAt: number; totalMs: number } | null = null;
  /** The `turnSeq` the turn clock was started for. */
  private timedTurn = -1;
  private readonly chatLog: ChatMessage[] = [];
  private chatSeq = 0;
  /** When each player's recent chat messages were sent, for rate limiting. */
  private readonly chatTimes = new Map<string, number[]>();
  /** When each player last reacted, for the cooldown. */
  /** When the reaction clip playing now ends: nobody can react before then. */
  private reactionUntil = -Infinity;
  /** Until then, away players get the full turn clock (see `RESTORE_GRACE_MS`). */
  private graceUntil = 0;

  constructor(
    readonly code: string,
    readonly isPrivate: boolean,
    private readonly deps: RoomDeps = {},
  ) {
    this.now = deps.now ?? Date.now;
  }

  // ── Saving and restoring ────────────────────────────────────────────────

  toState(): RoomState {
    const left = (clock: { endsAt: number } | null) => (clock ? Math.max(0, clock.endsAt - this.now()) : null);
    const round = this.phase === "playing" ? this.round : null;
    return structuredClone({
      code: this.code,
      isPrivate: this.isPrivate,
      settings: this.settings,
      hostId: this.hostId,
      phase: this.phase,
      roundNumber: this.roundNumber,
      players: [...this.players.values()].map(({ id, token, name, avatar, score }) => ({
        id,
        token,
        name,
        avatar,
        score,
      })),
      departed: [...this.departed],
      round: round ? { seats: round.seats, dealerId: round.dealerId, state: round.toState() } : null,
      lastRound: this.lastRound,
      chatLog: this.chatLog,
      chatSeq: this.chatSeq,
      clocks: {
        phaseMs: this.phase === "roundEnd" || this.phase === "gameEnd" ? left(this.deadline) : null,
        roundMs: left(this.roundClock),
        showdownMs: left(this.showdown),
        gameMs: left(this.gameClock),
      },
    });
  }

  /**
   * Brings a saved room back. Everyone starts out away (their connections died with the old
   * server) and keeps their seat for `AWAY_TIMEOUT_MS`; reconnecting with their token takes it back.
   */
  static fromState(state: RoomState, deps: RoomDeps = {}): Room {
    const room = new Room(state.code, state.isPrivate, deps);
    // Settings added since the save get their defaults.
    room.settings = { ...structuredClone(DEFAULT_SETTINGS), ...state.settings };
    room.hostId = state.hostId;
    room.roundNumber = state.roundNumber;
    room.lastRound = state.lastRound;
    room.chatLog.push(...state.chatLog);
    room.chatSeq = state.chatSeq;
    for (const [token, entry] of state.departed) room.departed.set(token, entry);

    for (const saved of state.players) {
      const connection: PlayerConnection = {
        token: saved.token,
        name: saved.name,
        avatar: saved.avatar,
        send: () => {},
        close: () => {},
      };
      const player = room.seat(connection, saved.id, saved.score);
      player.away = true;
      room.awayTimers.set(
        saved.id,
        setTimeout(() => room.leave(connection), AWAY_TIMEOUT_MS),
      );
    }

    const { clocks } = state;
    if (state.phase === "playing" && state.round) {
      room.phase = "playing";
      room.round = new Round({
        seats: state.round.seats,
        dealerId: state.round.dealerId,
        rules: room.settings,
        random: deps.random,
        onEvent: (event) => room.broadcast({ type: "event", event }),
        state: state.round.state,
      });
      room.graceUntil = room.now() + RESTORE_GRACE_MS;
      if (clocks.gameMs != null) room.startGameClock(room.round, clocks.gameMs);
      if (clocks.roundMs !== null) room.startRoundClock(room.round, clocks.roundMs);
      if (clocks.showdownMs !== null) room.armShowdown(room.round, clocks.showdownMs);
      room.syncTurnClock();
    } else if (state.phase === "roundEnd" || state.phase === "gameEnd") {
      const end = state.phase === "roundEnd" ? () => room.startRound() : () => room.returnToLobby();
      const totalMs = state.phase === "roundEnd" ? TIMINGS.roundEnd : TIMINGS.gameEnd;
      const leftMs = clocks.phaseMs ?? totalMs;
      room.setPhase(state.phase, leftMs, end);
      room.deadline = { endsAt: room.now() + leftMs, totalMs };
    }
    return room;
  }

  get playerCount(): number {
    return this.players.size;
  }

  get isFull(): boolean {
    return this.players.size >= this.settings.maxPlayers;
  }

  summary() {
    return { code: this.code, players: this.players.size, maxPlayers: this.settings.maxPlayers, phase: this.phase };
  }

  // ── Membership ──────────────────────────────────────────────────────────

  join(connection: PlayerConnection): JoinResult {
    const active = this.findByToken(connection.token);
    if (active) return this.takeOver(active, connection);
    if (this.isFull) return { ok: false, error: "This room is full." };

    const returning = this.departed.get(connection.token);
    this.departed.delete(connection.token);
    const player = this.seat(connection, returning?.id ?? crypto.randomUUID(), returning?.score ?? 0);
    this.hostId ??= player.id;

    const waiting = this.phase === "playing" ? " (dealt in next round)" : "";
    this.notice(returning ? `${player.name} is back!${waiting}` : `${player.name} joined${waiting}`, "info");
    this.sendChatHistory(player);
    this.broadcastState();
    return { ok: true };
  }

  /** The same person connected again (e.g. a second tab or a reload): move their seat over. */
  private takeOver(player: Player, connection: PlayerConnection): JoinResult {
    this.clearAwayTimer(player.id);
    const wasAway = player.away;
    this.seat(connection, player.id, player.score);
    if (!wasAway) player.connection.close(CLOSE_CODE_REPLACED, TAKEOVER_REASON);
    this.sendChatHistory(this.players.get(player.id)!);
    // Back in time for their own turn: give them the full clock instead of the short away one.
    if (wasAway && this.round?.current === player.id) {
      this.timedTurn = -1;
      this.syncTurnClock();
    }
    this.broadcastState();
    return { ok: true };
  }

  private seat(connection: PlayerConnection, id: string, score: number): Player {
    const player: Player = { ...connection, connection, id, score, away: false };
    this.players.set(id, player);
    return player;
  }

  /** The connection dropped without an explicit leave. Keep the seat so the player can come back. */
  disconnect(connection: PlayerConnection): void {
    const player = this.playerFor(connection);
    if (!player || player.away) return;
    player.away = true;
    this.awayTimers.set(
      player.id,
      setTimeout(() => this.leave(connection), AWAY_TIMEOUT_MS),
    );
    this.syncTurnClock();
    this.broadcastState();
  }

  /** Removes the player from the room for good (explicit leave, or away for too long). */
  leave(connection: PlayerConnection): void {
    const player = this.playerFor(connection);
    if (!player) return; // Unknown, or this connection's seat was already taken over.
    this.departed.set(player.token, { id: player.id, score: player.score });
    this.remove(player, `${player.name} left`);
  }

  private remove(player: Player, announcement: string): void {
    this.clearAwayTimer(player.id);
    this.chatTimes.delete(player.id);
    this.players.delete(player.id);
    if (this.players.size === 0) {
      this.dispose();
      this.deps.onEmpty?.(this.code);
      return;
    }
    if (this.hostId === player.id) this.hostId = this.players.keys().next().value ?? null;
    this.notice(announcement, "danger");

    if (this.phase !== "lobby" && this.players.size < MIN_PLAYERS_TO_START) {
      this.notice("Not enough players. Back to the lobby!", "warning");
      return this.returnToLobby();
    }
    if (this.phase === "playing" && this.round) {
      this.round.remove(player.id);
      return this.afterAction();
    }
    this.broadcastState();
  }

  dispose(): void {
    this.timers.clear();
    this.turnTimer.clear();
    this.roundTimer.clear();
    this.showdownTimer.clear();
    this.gameTimer.clear();
    for (const handle of this.awayTimers.values()) clearTimeout(handle);
    this.awayTimers.clear();
  }

  private clearAwayTimer(playerId: string): void {
    const handle = this.awayTimers.get(playerId);
    if (handle) clearTimeout(handle);
    this.awayTimers.delete(playerId);
  }

  // ── Player actions ──────────────────────────────────────────────────────

  handle(connection: PlayerConnection, message: ClientMessage): void {
    const player = this.playerFor(connection);
    if (!player) return;

    switch (message.type) {
      case "settings":
        return this.updateSettings(player, message.settings);
      case "start":
        return this.startGame(player);
      case "nextRound":
        if (player.id === this.hostId && this.phase === "roundEnd") this.startRound();
        return;
      case "lobby":
        if (player.id === this.hostId && this.phase === "gameEnd") this.returnToLobby();
        return;
      case "kick":
        return this.kick(player, message.playerId);
      case "rename":
        return this.rename(player, message.name);
      case "chat":
        return this.chat(player, message.text);
      case "react":
        return this.react(player, message.reaction);
      case "play":
        return this.act(player, (round) => round.play(player.id, message.cardIds, message.color, message.targetId));
      case "draw":
        return this.act(player, (round) => round.draw(player.id));
      case "pass":
        return this.act(player, (round) => round.pass(player.id));
      case "chooseColor":
        return this.act(player, (round) => round.chooseColor(player.id, message.color));
      case "call":
        return this.act(player, (round) => round.call(player.id));
      case "catch":
        return this.act(player, (round) => round.catch(player.id, message.playerId));
      case "challenge":
        return this.act(player, (round) => round.challenge(player.id));
      case "join":
      case "leave":
        return; // Handled by the connection layer.
    }
  }

  /** Runs a move on the current round; tells only that player when it's refused. */
  private act(player: Player, move: (round: Round) => ActionResult): void {
    if (this.phase !== "playing" || !this.round) return;
    const result = move(this.round);
    if (!result.ok) {
      player.send({ type: "error", message: result.error });
      // Their view may be stale (e.g. a card animated away locally): resync it.
      player.send({ type: "state", state: this.snapshotFor(player) });
      return;
    }
    this.afterAction();
  }

  private updateSettings(player: Player, patch: Partial<RoomSettings>): void {
    if (player.id !== this.hostId || this.phase !== "lobby") return;
    const next = { ...this.settings, ...patch };
    next.maxPlayers = Math.max(next.maxPlayers, this.players.size);
    this.settings = next;
    this.broadcastState();
  }

  private kick(host: Player, targetId: string): void {
    const target = this.players.get(targetId);
    if (host.id !== this.hostId || !target || target.id === host.id) return;
    // Not a ban: they can join again (starting over at 0 points, since a kick doesn't save their score).
    if (!target.away) target.connection.close(CLOSE_CODE_KICKED, KICKED_REASON);
    this.remove(target, `${target.name} was kicked by the host`);
  }

  private rename(player: Player, name: string): void {
    if (name === player.name) return;
    const previous = player.name;
    player.name = name;
    this.notice(`${previous} is now ${name}`, "info");
    this.broadcastState();
  }

  private chat(player: Player, text: string): void {
    const now = this.now();
    const recent = (this.chatTimes.get(player.id) ?? []).filter((t) => now - t < CHAT.windowMs);
    if (recent.length >= CHAT.burst) {
      this.chatTimes.set(player.id, recent);
      player.send({ type: "error", message: "Slow down! Wait a moment before chatting again." });
      return;
    }
    recent.push(now);
    this.chatTimes.set(player.id, recent);

    const message: ChatMessage = {
      id: ++this.chatSeq,
      playerId: player.id,
      name: player.name,
      avatar: player.avatar,
      text,
      sentAt: now,
    };
    this.chatLog.push(message);
    if (this.chatLog.length > CHAT.history) this.chatLog.splice(0, this.chatLog.length - CHAT.history);
    this.broadcast({ type: "chat", messages: [message] });
  }

  /**
   * One clip at a time for the whole room: a reaction while one is still playing is dropped
   * silently (the clients already grey the buttons out). A little slack, so network jitter doesn't
   * drop one sent right as the last clip ended.
   */
  private react(player: Player, reaction: Reaction): void {
    const now = this.now();
    if (now < this.reactionUntil - REACTION_JITTER_MS) return;
    this.reactionUntil = now + REACTION_CLIP_MS[reaction];
    this.broadcast({ type: "event", event: { kind: "reaction", playerId: player.id, reaction } });
  }

  private sendChatHistory(player: Player): void {
    player.send({ type: "chat", messages: [...this.chatLog], history: true });
  }

  // ── Phases ──────────────────────────────────────────────────────────────

  private startGame(player: Player): void {
    if (player.id !== this.hostId || this.phase !== "lobby") return;
    if (this.players.size < MIN_PLAYERS_TO_START) return;
    for (const p of this.players.values()) p.score = 0;
    this.departed.clear();
    this.roundNumber = 0;
    this.lastRound = null;
    this.startRound();
  }

  private startRound(): void {
    const seats = [...this.players.keys()];
    if (seats.length < MIN_PLAYERS_TO_START) return this.returnToLobby();
    this.roundNumber++;
    // The deal moves one seat to the left every round.
    const dealerId = seats[(this.roundNumber - 1) % seats.length]!;
    this.setPhase("playing");
    this.timedTurn = -1;
    this.broadcast({ type: "event", event: { kind: "deal", round: this.roundNumber } });
    this.round = new Round({
      seats,
      dealerId,
      rules: this.settings,
      random: this.deps.random,
      onEvent: (event) => this.broadcast({ type: "event", event }),
    });
    this.startGameClock(this.round);
    this.startRoundClock(this.round);
    this.afterAction();
  }

  /** After every change to the round: end it, or (re)start the turn clock, then sync everyone. */
  private afterAction(): void {
    const round = this.round;
    if (this.phase !== "playing" || !round) return this.broadcastState();
    if (round.isOver) return this.endRound(round);
    // Someone emptied their hand: the round clock starts over for the rest.
    if (this.roundClock && round.finished.length !== this.roundClockFinished) this.startRoundClock(round);
    this.startShowdown(round);
    this.syncTurnClock();
    this.broadcastState();
  }

  /**
   * The elimination clock: when it runs out the lowest hand takes the next place. It starts over
   * whenever a player goes out, by the clock or by emptying their hand (until the round ends or
   * the showdown takes over).
   */
  private startRoundClock(round: Round, leftMs?: number): void {
    const seconds = this.settings.roundTime;
    if (seconds === 0 || this.settings.gameTime > 0) return;
    this.roundTimer.clear();
    this.roundClockFinished = round.finished.length;
    const totalMs = seconds * 1000;
    const runMs = leftMs ?? totalMs;
    this.roundClock = { endsAt: this.now() + runMs, totalMs };
    this.roundTimer.after(runMs, () => {
      if (this.round !== round || this.phase !== "playing") return;
      this.roundClock = null;
      const winnerId = round.endByTime();
      if (winnerId) {
        const name = this.players.get(winnerId)?.name ?? "Someone";
        this.notice(`Time's up! ${name} has the lowest hand: ${ordinal(round.finished.length)} place`, "success");
      }
      if (!round.isOver && !this.showdown) this.startRoundClock(round);
      this.afterAction();
    });
  }

  /** The game timer: one clock per round. When it runs out, everyone left is placed by hand value. */
  private startGameClock(round: Round, leftMs?: number): void {
    const seconds = this.settings.gameTime;
    if (seconds === 0) return;
    this.gameTimer.clear();
    const totalMs = seconds * 1000;
    const runMs = leftMs ?? totalMs;
    this.gameClock = { endsAt: this.now() + runMs, totalMs };
    this.gameTimer.after(runMs, () => {
      if (this.round !== round || this.phase !== "playing") return;
      this.gameClock = null;
      this.notice("Time's up! Everyone still playing is placed by hand value", "danger");
      round.endAllByTime();
      this.afterAction();
    });
  }

  /** A round dealt to 3+ players is down to two: the showdown clock (once per round) replaces the round clock. */
  private startShowdown(round: Round): void {
    const seconds = this.settings.showdownTime;
    if (
      this.showdown ||
      seconds === 0 ||
      this.settings.gameTime > 0 ||
      round.hands.size <= 2 ||
      round.activeIds.length !== 2
    )
      return;
    this.roundTimer.clear();
    this.roundClock = null;
    this.notice(`Showdown! ${seconds}s left, then the highest hand loses`, "info");
    this.armShowdown(round, seconds * 1000);
  }

  private armShowdown(round: Round, leftMs: number): void {
    const totalMs = this.settings.showdownTime * 1000;
    this.showdown = { endsAt: this.now() + leftMs, totalMs };
    this.showdownTimer.after(leftMs, () => {
      if (this.round !== round || this.phase !== "playing") return;
      round.endByTime(); // With two left: the lower hand finishes, the other is last.
      const loserId = round.activeIds[0];
      if (loserId) {
        const loser = this.players.get(loserId)?.name ?? "Someone";
        this.notice(`Time's up! ${loser} holds the highest hand`, "danger");
      }
      this.afterAction();
    });
  }

  /**
   * One clock per turn: restarted whenever a new turn begins. Away players get a short one so
   * the table isn't held up by someone who closed the tab.
   */
  private syncTurnClock(): void {
    const round = this.round;
    if (this.phase !== "playing" || !round?.current) return;
    const current = this.players.get(round.current);
    // Right after a restart nobody has reconnected yet: treat them as present for a bit.
    const away = current?.away === true && this.now() >= this.graceUntil;
    const isNewTurn = round.turnSeq !== this.timedTurn;
    if (!isNewTurn && !away) return;

    this.timedTurn = round.turnSeq;
    this.turnTimer.clear();
    const totalMs = this.settings.turnTime * 1000;
    const turnId = round.current;
    const seq = round.turnSeq;
    const onTimeout = () => {
      if (this.round !== round || round.turnSeq !== seq) return;
      round.autoMove(turnId);
      this.afterAction();
    };
    if (away) {
      this.deadline = null;
      this.turnTimer.after(TIMINGS.awayTurn, onTimeout);
    } else {
      this.deadline = { endsAt: this.now() + totalMs, totalMs };
      this.turnTimer.after(totalMs, onTimeout);
    }
  }

  private endRound(round: Round): void {
    this.turnTimer.clear();
    const last = round.activeIds;
    // No Mercy: knocked-out players come last, the latest one first.
    const order = [...round.finished, ...last, ...[...round.eliminated].reverse()];
    const placements: Placement[] = order.flatMap((id, index) => {
      const player = this.players.get(id);
      if (!player) return [];
      const points = round.points.get(id) ?? 0;
      player.score += points;
      return [
        {
          playerId: id,
          name: player.name,
          place: index + 1,
          points,
          cardsLeft: round.handOf(id).length,
        },
      ];
    });
    for (const id of last) {
      const player = this.players.get(id);
      if (player) this.notice(`${player.name} is left holding ${handPoints(round.handOf(id))} points of cards`, "info");
    }
    this.lastRound = { round: this.roundNumber, placements };

    if (this.roundNumber >= this.settings.rounds) {
      this.setPhase("gameEnd", TIMINGS.gameEnd, () => this.returnToLobby());
    } else {
      this.setPhase("roundEnd", TIMINGS.roundEnd, () => this.startRound());
    }
    this.broadcastState();
  }

  private returnToLobby(): void {
    this.turnTimer.clear();
    this.round = null;
    this.roundNumber = 0;
    this.setPhase("lobby");
    this.broadcastState();
  }

  private setPhase(phase: Phase, durationMs?: number, onTimeout?: () => void): void {
    this.timers.clear();
    this.turnTimer.clear();
    this.roundTimer.clear();
    this.roundClock = null;
    this.showdownTimer.clear();
    this.showdown = null;
    this.gameTimer.clear();
    this.gameClock = null;
    this.phase = phase;
    this.deadline = durationMs ? { endsAt: this.now() + durationMs, totalMs: durationMs } : null;
    if (durationMs && onTimeout) this.timers.after(durationMs, onTimeout);
  }

  // ── Queries ─────────────────────────────────────────────────────────────

  private playerFor(connection: PlayerConnection): Player | undefined {
    for (const player of this.players.values()) if (player.connection === connection) return player;
  }

  private findByToken(token: string): Player | undefined {
    for (const player of this.players.values()) if (player.token === token) return player;
  }

  private snapshotFor(player: Player): RoomSnapshot {
    const round = this.phase === "playing" ? this.round : null;
    const placeOf = (id: string) => {
      if (round) {
        const index = round.finished.indexOf(id);
        return index === -1 ? null : index + 1;
      }
      return this.lastRound?.placements.find((p) => p.playerId === id)?.place ?? null;
    };

    const players: PlayerInfo[] = [...this.players.values()].map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      score: p.score,
      isHost: p.id === this.hostId,
      isAway: p.away,
      inRound: round?.hands.has(p.id) ?? false,
      cardCount: round?.handOf(p.id).length ?? 0,
      place: this.phase === "lobby" ? null : placeOf(p.id),
      hasCalled: round?.called.has(p.id) ?? false,
      isCatchable: round?.catchable.has(p.id) ?? false,
      isEliminated: round?.eliminated.includes(p.id) ?? false,
      // Flip mode: you see the other side of everyone's cards but your own.
      backs:
        round && this.settings.mode === "flip" && p.id !== player.id
          ? round.handOf(p.id).flatMap((card) => (card.back ? [card.back] : []))
          : null,
    }));

    let table: TableView | null = null;
    if (round) {
      const isTurn = round.current === player.id;
      table = {
        hand: round.handOf(player.id).map(frontOf),
        discard: round.visibleDiscard.map(frontOf),
        color: round.color,
        direction: round.direction,
        turnId: round.current,
        dealerId: round.dealerId,
        pendingDraw: round.pendingDraw,
        pendingColor: round.pendingColor,
        drawPile: round.drawPileCount,
        side: this.settings.mode === "flip" ? round.side : null,
        drawPileBack: round.drawPileBack,
        drawnCardId: isTurn ? round.drawnCardId : null,
        awaitingColor: round.awaitingColor,
        challenge: round.challengeFor(player.id),
      };
    }

    return {
      code: this.code,
      isPrivate: this.isPrivate,
      selfId: player.id,
      phase: this.phase,
      round: this.roundNumber,
      settings: this.settings,
      players,
      table,
      timer: this.deadline
        ? { remainingMs: Math.max(0, this.deadline.endsAt - this.now()), totalMs: this.deadline.totalMs }
        : null,
      roundTimer:
        this.roundClock && round
          ? { remainingMs: Math.max(0, this.roundClock.endsAt - this.now()), totalMs: this.roundClock.totalMs }
          : null,
      showdown:
        this.showdown && round
          ? { remainingMs: Math.max(0, this.showdown.endsAt - this.now()), totalMs: this.showdown.totalMs }
          : null,
      gameTimer:
        this.gameClock && round
          ? { remainingMs: Math.max(0, this.gameClock.endsAt - this.now()), totalMs: this.gameClock.totalMs }
          : null,
      lastRound: this.phase === "playing" ? null : this.lastRound,
    };
  }

  // ── Messaging ───────────────────────────────────────────────────────────

  private broadcast(message: ServerMessage): void {
    for (const player of this.players.values()) if (!player.away) player.send(message);
  }

  private broadcastState(): void {
    for (const player of this.players.values()) {
      if (!player.away) player.send({ type: "state", state: this.snapshotFor(player) });
    }
  }

  private notice(text: string, tone: Tone): void {
    const event: GameEvent = { kind: "notice", text, tone };
    this.broadcast({ type: "event", event });
  }
}
