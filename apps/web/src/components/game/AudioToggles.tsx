"use client";

import { Clapperboard, Music, Volume2, VolumeX } from "lucide-react";
import type { ReactNode } from "react";
import { useAudioPrefs } from "@/hooks/useGameSounds";
import { cn } from "@/lib/cn";

/** Separate switches for background music, sound effects and reaction clips. */
export function AudioToggles({ className }: { className?: string }) {
  const { prefs, setPrefs } = useAudioPrefs();

  return (
    <div className={cn("flex items-center", className)}>
      <Toggle label="Music" on={prefs.music} onClick={() => setPrefs({ music: !prefs.music })}>
        <span className="relative">
          <Music className="size-5" />
          {!prefs.music && (
            <span
              aria-hidden="true"
              className="absolute top-1/2 left-1/2 h-0.5 w-6 -translate-1/2 -rotate-45 rounded bg-current"
            />
          )}
        </span>
      </Toggle>
      <Toggle label="Sound effects" on={prefs.sfx} onClick={() => setPrefs({ sfx: !prefs.sfx })}>
        {prefs.sfx ? <Volume2 className="size-5" /> : <VolumeX className="size-5" />}
      </Toggle>
      <Toggle label="Reaction clips" on={prefs.reacts} onClick={() => setPrefs({ reacts: !prefs.reacts })}>
        <span className="relative">
          <Clapperboard className="size-5" />
          {!prefs.reacts && (
            <span
              aria-hidden="true"
              className="absolute top-1/2 left-1/2 h-0.5 w-6 -translate-1/2 -rotate-45 rounded bg-current"
            />
          )}
        </span>
      </Toggle>
    </div>
  );
}

function Toggle({
  label,
  on,
  onClick,
  children,
}: {
  label: string;
  on: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={`${label}: ${on ? "on" : "off"}`}
      aria-label={label}
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "rounded-xl p-2 transition hover:bg-white/10 hover:text-white",
        on ? "text-white/70" : "text-white/35",
      )}
    >
      {children}
    </button>
  );
}
