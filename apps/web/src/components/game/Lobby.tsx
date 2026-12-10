"use client";

import { LIMITS, MIN_PLAYERS_TO_START, type RoomSettings } from "@yunoh/shared";
import { Check, Crown, Pencil, Play, X } from "lucide-react";
import { useRef, useState } from "react";
import { AvatarBadge } from "@/components/ui/AvatarBadge";
import { Button } from "@/components/ui/Button";
import { Panel, PanelTitle } from "@/components/ui/Panel";
import { cn } from "@/lib/cn";
import { range } from "@/lib/range";
import { anchorRef } from "./anchors";
import { CopyInvite } from "./CopyInvite";
import { useRoom } from "./RoomContext";

type NumericSetting = keyof Pick<
  RoomSettings,
  "rounds" | "turnTime" | "maxPlayers" | "showdownTime" | "roundTime" | "gameTime"
>;

/** 90 → "1½ min". */
const minutes = (n: number) => (n === 0 ? "Off" : `${String(n / 60).replace(".5", "½")} min`);

/** These clocks are off while the game timer is on. */
const REPLACED_BY_GAME_TIMER: NumericSetting[] = ["showdownTime", "roundTime"];
type RuleSetting = keyof Pick<RoomSettings, "stackDrawTwo" | "stackDrawFour" | "multiDrop">;
type Mode = RoomSettings["mode"];

const MODES: { mode: Mode; label: string; description: string }[] = [
  { mode: "classic", label: "Classic", description: "The standard deck: +2, +4, Skip, Reverse." },
  {
    mode: "flip",
    label: "Flip",
    description:
      "Double-sided cards. A Flip card turns everything over to the dark side: +5, Skip Everyone, Wild Draw Color.",
  },
  {
    mode: "noMercy",
    label: "No Mercy",
    description:
      "168 brutal cards: +6, +10, Color Roulette, Discard All, 7-0 swaps. Stack bigger draws; 25 cards and you're out.",
  },
];

const NUMERIC_SETTINGS: { key: NumericSetting; label: string; options: number[]; format?: (n: number) => string }[] = [
  { key: "rounds", label: "Rounds", options: range(LIMITS.rounds.min, LIMITS.rounds.max) },
  {
    key: "turnTime",
    label: "Turn timer",
    options: range(LIMITS.turnTime.min, LIMITS.turnTime.max, 5),
    format: (n) => `${n}s`,
  },
  { key: "maxPlayers", label: "Players", options: range(LIMITS.maxPlayers.min, LIMITS.maxPlayers.max) },
  {
    key: "showdownTime",
    label: "1v1 showdown",
    options: [0, 30, 45, 60, 90, 120, 180],
    format: (n) => (n === 0 ? "Off" : `${n}s`),
  },
  {
    key: "roundTime",
    label: "Round timer",
    options: [0, 60, 90, 120, 180, 240, 300, 420, 600],
    format: minutes,
  },
  {
    key: "gameTime",
    label: "Game timer",
    options: [0, 180, 300, 420, 600, 900, 1200, 1800],
    format: minutes,
  },
];

const RULES: Record<Mode, { key: RuleSetting; label: string; description: string }[]> = {
  classic: [
    {
      key: "stackDrawTwo",
      label: "Stack +2s",
      description: "Answer a +2 with a +2 and pass the pile on (never on top of a +4).",
    },
    { key: "stackDrawFour", label: "Stack +4s", description: "Answer a +4 (or a +2 chain) with a +4." },
    { key: "multiDrop", label: "Drop doubles", description: "Play identical cards (same color and number) together." },
  ],
  flip: [
    {
      key: "stackDrawTwo",
      label: "Stack +1s and +5s",
      description: "Answer a +1 with a +1, or a +5 with a +5, and pass the pile on.",
    },
    {
      key: "stackDrawFour",
      label: "Stack Wild +2s",
      description: "Answer a Wild +2 (or a +1 chain) with a Wild +2. Wild Draw Color never stacks.",
    },
    { key: "multiDrop", label: "Drop doubles", description: "Play identical cards (same color and number) together." },
  ],
  // Stacking is part of No Mercy's rules: any draw card of equal or higher value, always on.
  noMercy: [
    { key: "multiDrop", label: "Drop doubles", description: "Play identical cards (same color and number) together." },
  ],
};

export function Lobby() {
  const { room, isHost, send, self } = useRoom();
  const { settings } = room;
  const update = (patch: Partial<RoomSettings>) => send({ type: "settings", settings: patch });
  const missing = MIN_PLAYERS_TO_START - room.players.length;

  return (
    <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-3 pb-6">
      <div className="mx-auto max-w-xl animate-pop-in space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3 pt-2">
          <div>
            <h2 className="font-display text-3xl font-extrabold">Lobby</h2>
            <p className="text-sm text-white/60">
              {isHost ? "You're the host. Set the rules and deal!" : "The host is setting things up…"}
            </p>
          </div>
          <CopyInvite code={room.code} label={`Invite · ${room.code}`} />
        </div>

        <Panel className="space-y-3 p-4">
          <PanelTitle>
            Players · {room.players.length}/{settings.maxPlayers}
          </PanelTitle>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {room.players.map((player) => (
              <li key={player.id} className="flex animate-pop-in items-center gap-2 rounded-2xl bg-white/5 p-2">
                {/* Anchored so chat bubbles and reactions come out of this tile. */}
                <span ref={anchorRef(`seat:${player.id}`)} className="shrink-0">
                  <AvatarBadge avatar={player.avatar} size="sm" className={cn(player.isAway && "opacity-40")} />
                </span>
                {player.id === self.id ? (
                  <SelfName name={player.name} />
                ) : (
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold">{player.name}</span>
                )}
                {player.isHost && <Crown className="size-4 shrink-0 text-amber-300" aria-label="Host" />}
                {isHost && !player.isHost && (
                  <button
                    type="button"
                    onClick={() => send({ type: "kick", playerId: player.id })}
                    className="rounded-lg p-1 text-white/40 hover:bg-white/10 hover:text-white"
                    aria-label={`Kick ${player.name}`}
                  >
                    <X className="size-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </Panel>

        <Panel className="space-y-4 p-4">
          <PanelTitle>Game settings</PanelTitle>
          <fieldset disabled={!isHost} className="space-y-4">
            <div className="space-y-1">
              <span className="text-[11px] font-semibold tracking-wide text-white/50 uppercase">Game mode</span>
              <div className="grid gap-2 sm:grid-cols-3">
                {MODES.map(({ mode, label, description }) => (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={settings.mode === mode}
                    onClick={() => update({ mode })}
                    className={cn(
                      "rounded-2xl p-3 text-left ring-2 transition enabled:cursor-pointer disabled:cursor-default",
                      settings.mode === mode
                        ? "bg-sun/15 ring-sun"
                        : "bg-white/5 ring-transparent enabled:hover:bg-white/10",
                    )}
                  >
                    <span className="block font-display font-bold">{label}</span>
                    <span className="block text-xs text-white/55">{description}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {NUMERIC_SETTINGS.map(({ key, label, options, format = String }) => {
                // Kept as set, so turning the game timer off brings them back.
                const replaced = settings.gameTime > 0 && REPLACED_BY_GAME_TIMER.includes(key);
                return (
                  <label key={key} className="space-y-1">
                    <span className="text-[11px] font-semibold tracking-wide text-white/50 uppercase">{label}</span>
                    <select
                      value={replaced ? "replaced" : settings[key]}
                      disabled={replaced}
                      onChange={(e) => update({ [key]: Number(e.target.value) })}
                      className="h-11 w-full cursor-pointer rounded-xl border border-white/10 bg-felt-800 px-3 font-semibold outline-none focus:border-sun/60 disabled:cursor-default disabled:opacity-70"
                    >
                      {replaced && <option value="replaced">Off (game timer)</option>}
                      {options.map((option) => (
                        <option key={option} value={option}>
                          {format(option)}
                        </option>
                      ))}
                    </select>
                  </label>
                );
              })}
            </div>
            <p className="-mt-2 text-xs text-white/45">
              1v1 showdown: with 3+ players, the last two get this long, then the highest hand loses.
              <br />
              Round timer: each time it runs out, the lowest hand takes the next place and it starts over.
              <br />
              Game timer: each round lasts this long, then everyone still playing is placed by hand value (lowest
              first). Turns the other two off.
            </p>

            <div className="space-y-2">
              <span className="text-[11px] font-semibold tracking-wide text-white/50 uppercase">House rules</span>
              {RULES[settings.mode].map(({ key, label, description }) => (
                <label
                  key={key}
                  className="flex cursor-pointer items-start gap-3 rounded-2xl bg-white/5 p-3 transition hover:bg-white/10 has-disabled:cursor-default"
                >
                  <input
                    type="checkbox"
                    checked={settings[key]}
                    onChange={(e) => update({ [key]: e.target.checked })}
                    className="peer sr-only"
                  />
                  <span
                    className={cn(
                      "relative mt-0.5 h-6 w-11 shrink-0 rounded-full bg-white/15 transition peer-checked:bg-sun peer-focus-visible:ring-2 peer-focus-visible:ring-sun",
                      "after:absolute after:top-1 after:left-1 after:size-4 after:rounded-full after:bg-white after:transition peer-checked:after:translate-x-5",
                    )}
                  />
                  <span>
                    <span className="block font-display font-bold">{label}</span>
                    <span className="block text-sm text-white/55">{description}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        </Panel>

        {isHost ? (
          <Button size="lg" className="w-full" disabled={missing > 0} onClick={() => send({ type: "start" })}>
            <Play className="size-5 fill-current" />
            {missing > 0 ? `Waiting for ${missing} more player…` : "Shuffle up and deal"}
          </Button>
        ) : (
          <p className="rounded-2xl bg-white/5 py-4 text-center text-white/60">Waiting for the host to start…</p>
        )}
      </div>
    </div>
  );
}

/** Your own name in the player list. Tap it (or the pencil) to change it. */
function SelfName({ name }: { name: string }) {
  const { rename } = useRoom();
  const [editing, setEditing] = useState(false);
  /** Set by Escape, so the blur that follows doesn't save. */
  const cancelled = useRef(false);
  const startEditing = () => {
    cancelled.current = false;
    setEditing(true);
  };

  if (!editing) {
    return (
      <button
        type="button"
        onClick={startEditing}
        title="Change your name"
        className="group flex min-w-0 flex-1 items-center gap-1 text-left text-sm font-semibold"
      >
        <span className="truncate">{name}</span>
        <span className="shrink-0 text-white/40">(you)</span>
        <Pencil
          aria-label="Change your name"
          className="size-3.5 shrink-0 text-white/40 transition group-hover:text-white"
        />
      </button>
    );
  }

  // Uncontrolled, like the chat box: room updates re-render this while you type.
  const save = (input: HTMLInputElement) => {
    if (!cancelled.current) rename(input.value); // Ignores blank or unchanged names.
    cancelled.current = true; // Saved once: a blur while closing mustn't send it again.
    setEditing(false);
  };
  return (
    <form
      className="flex min-w-0 flex-1 items-center gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        save(e.currentTarget.elements.namedItem("name") as HTMLInputElement);
      }}
    >
      <input
        name="name"
        defaultValue={name}
        maxLength={LIMITS.nameLength}
        aria-label="Your name"
        // biome-ignore lint/a11y/noAutofocus: opened by tapping the name, so focus belongs here
        autoFocus
        onFocus={(e) => e.currentTarget.select()}
        onBlur={(e) => save(e.currentTarget)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            cancelled.current = true;
            setEditing(false);
          }
        }}
        autoComplete="off"
        enterKeyHint="done"
        // 16px stops iOS from zooming in.
        className="h-8 min-w-0 flex-1 rounded-lg border border-sun/50 bg-black/30 px-2 text-base font-semibold outline-none sm:text-sm"
      />
      <button
        type="submit"
        aria-label="Save name"
        onPointerDown={(e) => e.preventDefault()}
        className="grid size-8 shrink-0 place-items-center rounded-lg bg-sun text-felt-950"
      >
        <Check className="size-4" />
      </button>
    </form>
  );
}
