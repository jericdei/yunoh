# yunoh

A real-time multiplayer last-card game for 2–20 players. Match the pile by color, number or symbol,
stack +2s and +4s, and hit the buzzer before you're down to one card.

## Stack

| Layer    | Tech                                                      |
| -------- | --------------------------------------------------------- |
| Monorepo | Turborepo + Bun workspaces                                |
| Server   | Bun (`Bun.serve` HTTP routes + native WebSockets)         |
| Web      | Next.js 16 (App Router), React 19, Tailwind CSS 4, Motion |
| Shared   | TypeScript types, card rules and Zod wire protocol        |
| Tooling  | TypeScript (strict), Biome, `bun test`                    |

## Getting started

```bash
bun install
bun run dev        # server on :4000, web on :3000
```

Open http://localhost:3000 in two browser windows (or on your phone, via your computer's LAN IP) to play.

| Script              | What it does                   |
| ------------------- | ------------------------------ |
| `bun run dev`       | Run every app in watch mode    |
| `bun run build`     | Production build               |
| `bun run typecheck` | `tsc` across all packages      |
| `bun run test`      | Unit tests (game rules + room) |
| `bun run lint`      | Biome lint + format check      |

Deploying: see [DEPLOY.md](DEPLOY.md) (Dokploy, Docker Compose).

## Rules

Standard rules: 7 cards each; match by color, number or symbol; Skip, Reverse (a Skip with two players), +2,
Wild and Wild +4 (which can be challenged when not stacked); draw one if you can't (or don't want to)
play, and play it right away if it fits. A round goes on until only one player still holds cards, so
everyone gets a place. Finishing scores the card points still held by the others (numbers = face value,
actions = 20, wilds = 50). The host picks how many rounds; the highest total is the champion.

**Buzzer:** press it on your turn, when you hold two cards and one of them can be played (with drop doubles,
also three cards with a playable identical pair). Forget, and until your next
turn anyone still playing can tap your avatar to give you +2 (a late press still saves you).

**1v1 showdown** (on by default): with 3+ players, once a round is down to the last two they get a clock
(60 seconds by default). When it runs out, the player holding more card points loses: the other takes the
next place and scores those points.

**Round timer** (off by default): a clock that knocks a player out each time it runs out. The player holding
the fewest card points takes the next place and scores everyone else's cards, then the clock starts over for
the rest (it also starts over when someone empties their hand). When the 1v1 showdown is on, it takes over once two players are left.

**Game timer** (off by default): every round gets this long. When it runs out the round ends and everyone still
playing is placed by card points, lowest first (each scoring the cards of those placed below them). While it's
on, the 1v1 showdown and round timer are off.

Equal points, for any clock: fewer cards wins, then whoever isn't on turn.

**Reactions:** one at a time. Each emoji plays its own sound, then the bar rests for 3 seconds.

**House rules** (host, in the lobby): stack +2s (on by default, never on a +4), stack +4s (on by
default, also on top of a +2 chain), drop doubles: identical number cards together (off by default).

## Layout

```
apps/
  server/src/
    index.ts            HTTP routes + WebSocket wiring
    socket.ts           Parses messages, routes them to rooms
    game/Round.ts       One round's rules: deck, turns, penalties, buzzer (pure, unit-tested)
    game/Room.ts        Players, host, settings, phases, turn clock, scoring (transport-agnostic)
  web/src/
    hooks/              useRoomConnection (socket + event bus), sounds, profile
    lib/sound.ts        Music, sampled jingles, synthesized card sounds and buzzer
    components/cards/   Card art (CSS + SVG, scales with --card-w)
    components/game/    Table, hand, seats, piles, lobby, results, animations
packages/shared/src/    Card model + rules helpers, protocol schemas, types
```

The server is authoritative: clients send intents (`play`, `draw`, `call`, `catch`, …) and receive a
full per-player `state` snapshot (other hands are just counts) plus `event`s that drive animations
and sounds.
