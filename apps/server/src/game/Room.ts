import {
  type Avatar,
  CHAT,
  type ChatMessage,
  CLOSE_CODE_KICKED,
  CLOSE_CODE_REPLACED,
  type ClientMessage,
  DEFAULT_SETTINGS,
  type GameEvent,
  handPoints,
  MIN_PLAYERS_TO_START,
  type Phase,
  type Placement,
  type PlayerInfo,
  REACTION_COOLDOWN_MS,
  type Reaction,
  type RoomSettings,
  type RoomSnapshot,
  type RoundResult,
  type ServerMessage,
  type TableView,
  TIMINGS,
  type Tone,
} from "@yunoh/shared";
import { type ActionResult, Round } from "./Round";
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

/** How long a disconnected player keeps their seat before they're removed from the room. */
export const AWAY_TIMEOUT_MS = 5 * 60_000;

/**
 * A game room: owns its players, settings and the phase machine
 * (lobby → playing → roundEnd → … → gameEnd → lobby). The rules of a round live in `Round`.
 * Transport-agnostic: it only talks to players through their `send` callback.
 */
export class Room {
  private readonly players = new Map<string, Player>();
  /** Scores of players who left during this game, keyed by token, so they get them back. */
  private readonly departed = new Map<string, { id: string; score: number }>();
  /** Tokens of players the host kicked. They can't come back to this room. */
  private readonly kicked = new Set<string>();
  private readonly timers = new Scheduler();
  /** The turn clock, separate from phase timers so it can restart on every turn. */
  private readonly turnTimer = new Scheduler();
  /** The showdown clock: the last two players of a round of 3+ get `settings.showdownTime`. */
  private readonly showdownTimer = new Scheduler();
  private showdown: { endsAt: number; totalMs: number } | null = null;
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
  private readonly lastReactionAt = new Map<string, number>();

  constructor(
    readonly code: string,
    readonly isPrivate: boolean,
    private readonly deps: RoomDeps = {},
  ) {
    this.now = deps.now ?? Date.now;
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
    if (this.kicked.has(connection.token)) return { ok: false, error: KICKED_REASON };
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
    this.lastReactionAt.delete(player.id);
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
    this.showdownTimer.clear();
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
        return this.react(player, message.emoji);
      case "play":
        return this.act(player, (round) => round.play(player.id, message.cardIds, message.color));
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
    this.kicked.add(target.token);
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

  /** Too fast is dropped silently: it's a stream of emojis, not something to warn about. */
  private react(player: Player, emoji: Reaction): void {
    const now = this.now();
    if (now - (this.lastReactionAt.get(player.id) ?? -Infinity) < REACTION_COOLDOWN_MS) return;
    this.lastReactionAt.set(player.id, now);
    this.broadcast({ type: "event", event: { kind: "reaction", playerId: player.id, emoji } });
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
    this.afterAction();
  }

  /** After every change to the round: end it, or (re)start the turn clock, then sync everyone. */
  private afterAction(): void {
    const round = this.round;
    if (this.phase !== "playing" || !round) return this.broadcastState();
    if (round.isOver) return this.endRound(round);
    this.startShowdown(round);
    this.syncTurnClock();
    this.broadcastState();
  }

  /** A round dealt to 3+ players is down to two: start the showdown clock (once per round). */
  private startShowdown(round: Round): void {
    const seconds = this.settings.showdownTime;
    if (this.showdown || seconds === 0 || round.hands.size <= 2 || round.activeIds.length !== 2) return;
    const totalMs = seconds * 1000;
    this.showdown = { endsAt: this.now() + totalMs, totalMs };
    this.notice(`Showdown! ${seconds}s left, then the highest hand loses`, "info");
    this.showdownTimer.after(totalMs, () => {
      if (this.round !== round || this.phase !== "playing") return;
      const result = round.endShowdown();
      if (result) {
        const loser = this.players.get(result.loserId)?.name ?? "Someone";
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
    const isNewTurn = round.turnSeq !== this.timedTurn;
    if (!isNewTurn && !current?.away) return;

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
    if (current?.away) {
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
    const order = [...round.finished, ...last];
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
    this.showdownTimer.clear();
    this.showdown = null;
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
    }));

    let table: TableView | null = null;
    if (round) {
      const isTurn = round.current === player.id;
      table = {
        hand: round.handOf(player.id),
        discard: round.visibleDiscard,
        color: round.color,
        direction: round.direction,
        turnId: round.current,
        dealerId: round.dealerId,
        pendingDraw: round.pendingDraw,
        drawPile: round.drawPileCount,
        drawnCardId: isTurn ? round.drawnCardId : null,
        awaitingColor: round.awaitingColor,
        canChallenge: round.canChallenge(player.id),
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
      showdown:
        this.showdown && round
          ? { remainingMs: Math.max(0, this.showdown.endsAt - this.now()), totalMs: this.showdown.totalMs }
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
