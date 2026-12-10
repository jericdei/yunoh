"use client";

import { REACTION_CLIP_MS, REACTIONS, type Reaction } from "@yunoh/shared";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { AvatarBadge } from "@/components/ui/AvatarBadge";
import { useAudioPrefs } from "@/hooks/useGameSounds";
import { cn } from "@/lib/cn";
import { REACT_MEDIA } from "@/lib/reacts";
import { sound } from "@/lib/sound";
import { playerName, useGameEvent, useRoom } from "./RoomContext";

/** Sent but not echoed back yet. If the server dropped it (another clip won the race), unlock after this. */
const PENDING_MS = 2_000;

interface Playing {
  id: number;
  playerId: string;
  reaction: Reaction;
}

let playSeq = 0;

/**
 * The clip playing for the whole room, if any. One at a time: the server drops reactions sent
 * while one plays, and the bar is locked until it ends.
 */
function usePlayingClip(): Playing | null {
  const [playing, setPlaying] = useState<Playing | null>(null);
  useGameEvent((event) => {
    if (event.kind === "reaction") setPlaying({ id: ++playSeq, playerId: event.playerId, reaction: event.reaction });
  });
  useEffect(() => {
    if (!playing) return;
    const handle = setTimeout(() => setPlaying(null), REACTION_CLIP_MS[playing.reaction]);
    return () => clearTimeout(handle);
  }, [playing]);
  return playing;
}

/**
 * Reaction badges, always on screen under the table (above the chat dock on phones). Locked for
 * everyone while a clip plays, with a bar draining until it's over.
 */
export function ReactionBar() {
  const { send } = useRoom();
  const playing = usePlayingClip();
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (playing) setPending(false);
  }, [playing]);
  useEffect(() => {
    if (!pending) return;
    const handle = setTimeout(() => setPending(false), PENDING_MS);
    return () => clearTimeout(handle);
  }, [pending]);

  const locked = playing !== null || pending;
  const react = (reaction: Reaction) => {
    if (locked) return;
    send({ type: "react", reaction });
    setPending(true);
  };

  return (
    <div className="relative flex shrink-0 justify-center gap-1.5 border-t border-white/10 px-2 py-1 sm:gap-2 lg:px-3 lg:py-1.5">
      {REACTIONS.map((reaction) => {
        const media = REACT_MEDIA[reaction];
        return (
          <button
            key={reaction}
            type="button"
            onClick={() => react(reaction)}
            disabled={locked}
            aria-label={`React: ${media.label}`}
            title={media.label}
            className={cn(
              "size-10 shrink-0 overflow-hidden rounded-full ring-2 ring-white/20 transition sm:size-11",
              "enabled:cursor-pointer enabled:hover:scale-110 enabled:hover:ring-sun enabled:active:scale-90",
              locked && (playing?.reaction === reaction ? "scale-110 ring-sun" : "opacity-35 grayscale"),
            )}
          >
            {/* biome-ignore lint/performance/noImgElement: a tiny static badge, no optimization needed */}
            <img src={media.badge} alt="" draggable={false} className="size-full object-cover" />
          </button>
        );
      })}
      {playing && (
        <motion.span
          key={playing.id}
          aria-hidden
          initial={{ scaleX: 1 }}
          animate={{ scaleX: 0 }}
          transition={{ duration: REACTION_CLIP_MS[playing.reaction] / 1000, ease: "linear" }}
          className="absolute inset-x-3 bottom-0 h-0.5 origin-left rounded-full bg-sun/70"
        />
      )}
    </div>
  );
}

/**
 * The clip someone sent, played in the middle of the screen for everyone (except whoever turned
 * reaction clips off).
 */
export function ReactionStage() {
  const { room } = useRoom();
  const { prefs } = useAudioPrefs();
  const clip = usePlayingClip();
  const playing = prefs.reacts ? clip : null;
  const player = playing ? room.players.find((p) => p.id === playing.playerId) : undefined;

  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-0 z-40 grid place-items-center p-6">
      <AnimatePresence>
        {playing && (
          <motion.figure
            key={playing.id}
            initial={{ opacity: 0, scale: 0.6, rotate: -4 }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            exit={{ opacity: 0, scale: 0.85, transition: { duration: 0.2 } }}
            transition={{ type: "spring", stiffness: 320, damping: 20 }}
            className="relative"
          >
            <Clip src={REACT_MEDIA[playing.reaction].video} poster={REACT_MEDIA[playing.reaction].badge} />
            <figcaption className="absolute -top-3 left-2 flex max-w-[90%] items-center gap-1.5 rounded-full bg-felt-950/90 py-0.5 pr-2.5 pl-0.5 text-xs font-bold shadow-lg ring-1 ring-white/15">
              {player && <AvatarBadge avatar={player.avatar} size="sm" className="size-5 rounded-full text-xs" />}
              {playerName(room, playing.playerId)}
            </figcaption>
          </motion.figure>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Plays with sound when sound effects are on; falls back to muted if the browser blocks autoplay. */
function Clip({ src, poster }: { src: string; poster: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    video.muted = !sound.getPrefs().sfx;
    video.play().catch(() => {
      video.muted = true;
      void video.play().catch(() => {});
    });
  }, []);

  return (
    // biome-ignore lint/a11y/useMediaCaption: short decorative reaction clips, no transcripts to give
    <video
      ref={ref}
      src={src}
      poster={poster}
      playsInline
      preload="auto"
      // Sized by the clip itself, so landscape and portrait clips both fit.
      className="block max-h-[min(28dvh,13rem)] w-auto max-w-[min(52vw,15rem)] rounded-2xl bg-black shadow-2xl ring-[3px] ring-white"
    />
  );
}
