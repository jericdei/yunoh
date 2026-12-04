"use client";

import { LIMITS, MIN_PLAYERS_TO_START, type RoomSettings } from "@yunoh/shared";
import { Crown, Play, X } from "lucide-react";
import { AvatarBadge } from "@/components/ui/AvatarBadge";
import { Button } from "@/components/ui/Button";
import { Panel, PanelTitle } from "@/components/ui/Panel";
import { cn } from "@/lib/cn";
import { range } from "@/lib/range";
import { anchorRef } from "./anchors";
import { CopyInvite } from "./CopyInvite";
import { useRoom } from "./RoomContext";

type NumericSetting = keyof Pick<RoomSettings, "rounds" | "turnTime" | "maxPlayers">;
type RuleSetting = keyof Pick<RoomSettings, "stackDrawTwo" | "stackDrawFour" | "multiDrop">;

const NUMERIC_SETTINGS: { key: NumericSetting; label: string; options: number[]; format?: (n: number) => string }[] = [
  { key: "rounds", label: "Rounds", options: range(LIMITS.rounds.min, LIMITS.rounds.max) },
  {
    key: "turnTime",
    label: "Turn timer",
    options: range(LIMITS.turnTime.min, LIMITS.turnTime.max, 5),
    format: (n) => `${n}s`,
  },
  { key: "maxPlayers", label: "Players", options: range(LIMITS.maxPlayers.min, LIMITS.maxPlayers.max) },
];

const RULES: { key: RuleSetting; label: string; description: string }[] = [
  {
    key: "stackDrawTwo",
    label: "Stack +2s",
    description: "Answer a +2 with a +2 and pass the pile on (never on top of a +4).",
  },
  { key: "stackDrawFour", label: "Stack +4s", description: "Answer a +4 (or a +2 chain) with a +4." },
  { key: "multiDrop", label: "Drop doubles", description: "Play identical cards (same color and number) together." },
];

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
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                  {player.name}
                  {player.id === self.id && <span className="text-white/40"> (you)</span>}
                </span>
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
            <div className="grid grid-cols-3 gap-2">
              {NUMERIC_SETTINGS.map(({ key, label, options, format = String }) => (
                <label key={key} className="space-y-1">
                  <span className="text-[11px] font-semibold tracking-wide text-white/50 uppercase">{label}</span>
                  <select
                    value={settings[key]}
                    onChange={(e) => update({ [key]: Number(e.target.value) })}
                    className="h-11 w-full cursor-pointer rounded-xl border border-white/10 bg-felt-800 px-3 font-semibold outline-none focus:border-sun/60 disabled:cursor-default disabled:opacity-70"
                  >
                    {options.map((option) => (
                      <option key={option} value={option}>
                        {format(option)}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>

            <div className="space-y-2">
              <span className="text-[11px] font-semibold tracking-wide text-white/50 uppercase">House rules</span>
              {RULES.map(({ key, label, description }) => (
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
