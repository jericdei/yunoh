/**
 * Game audio.
 *
 * - Jingles are short CC0 recordings in `public/sounds` (see CREDITS.txt there), decoded once and
 *   played through the Web Audio API so they can overlap.
 * - Card sounds (flick, draw, shuffle) and the buzzer are synthesized, so they cost no downloads.
 *   The buzzer shouts "YUNOH!" with the browser's speech synthesis. Drop a recording at
 *   `public/sounds/yunoh.mp3` and it's used instead.
 * - Background music streams through an <audio> element routed into the same AudioContext
 *   (iOS ignores `audio.volume`, so a GainNode is the only way to set its level or fade it).
 *
 * Browsers only allow audio after the user interacts with the page, and most sounds are fired by
 * socket messages, never by a tap. So every tap (re)unlocks audio until it's running.
 */

const SAMPLES = [
  "your-turn",
  "join",
  "leave",
  "game-over",
  "turn-end",
  "correct-other",
  "close",
  "tick",
  "chat",
  "yunoh",
] as const;
type Sample = (typeof SAMPLES)[number];

const SYNTHS = ["card", "draw", "shuffle", "buzzer", "caught", "skip", "error", "select"] as const;
type Synth = (typeof SYNTHS)[number];

export type Sfx = Sample | Synth | "call";

export interface AudioPrefs {
  music: boolean;
  sfx: boolean;
}

/** Bump when a file in public/sounds changes, so browsers fetch the new one. */
const SOUND_VERSION = 1;
const STORAGE_KEY = "yunoh:audio";
const MUSIC_VOLUME = 0.2;
const SFX_VOLUME = 0.6;
const MUSIC_FADE_SECONDS = 1.5;
/** The same effect fired again within this window is skipped (e.g. a burst of cards). */
const SFX_MIN_GAP_MS = 45;
const DEFAULT_PREFS: AudioPrefs = { music: true, sfx: true };

const soundUrl = (name: string) => `/sounds/${name}.mp3?v=${SOUND_VERSION}`;

// ── Preferences (per device) ─────────────────────────────────────────────

let prefs: AudioPrefs | null = null;
const prefListeners = new Set<() => void>();

function loadPrefs(): AudioPrefs {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<AudioPrefs> | null;
    return {
      music: typeof stored?.music === "boolean" ? stored.music : DEFAULT_PREFS.music,
      sfx: typeof stored?.sfx === "boolean" ? stored.sfx : DEFAULT_PREFS.sfx,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

function getPrefs(): AudioPrefs {
  if (typeof window === "undefined") return DEFAULT_PREFS;
  prefs ??= loadPrefs();
  return prefs;
}

// ── The shared AudioContext ──────────────────────────────────────────────

type AudioContextClass = typeof AudioContext;

let context: AudioContext | null = null;
let sfxBus: GainNode | null = null;

function audioContextClass(): AudioContextClass | null {
  if (typeof window === "undefined") return null;
  return (
    window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioContextClass }).webkitAudioContext ?? null
  );
}

/** The page's one AudioContext, created on first use and resumed whenever it isn't running. */
function audio(): AudioContext | null {
  const Context = audioContextClass();
  if (!Context) return null;
  if (!context) {
    context = new Context();
    sfxBus = context.createGain();
    sfxBus.gain.value = SFX_VOLUME;
    sfxBus.connect(context.destination);
  }
  if ((context.state as string) !== "running") void context.resume().catch(() => {});
  return context;
}

// ── Recorded samples ─────────────────────────────────────────────────────

const samples = new Map<Sample, AudioBuffer>();
const loading = new Map<Sample, Promise<AudioBuffer | null>>();
/** Optional samples that turned out not to exist (only `yunoh` is optional). */
const missing = new Set<Sample>();

const decode = (ctx: AudioContext, data: ArrayBuffer) =>
  new Promise<AudioBuffer>((resolve, reject) => ctx.decodeAudioData(data, resolve, reject));

function loadSample(ctx: AudioContext, name: Sample): Promise<AudioBuffer | null> {
  const cached = samples.get(name);
  if (cached) return Promise.resolve(cached);
  if (missing.has(name)) return Promise.resolve(null);
  let pending = loading.get(name);
  if (!pending) {
    pending = fetch(soundUrl(name))
      .then((res) => {
        if (res.status === 404) missing.add(name);
        return res.ok ? res.arrayBuffer() : Promise.reject(new Error(res.statusText));
      })
      .then((data) => decode(ctx, data))
      .then((buffer) => {
        samples.set(name, buffer);
        return buffer;
      })
      .catch(() => null)
      .finally(() => loading.delete(name));
    loading.set(name, pending);
  }
  return pending;
}

function playBuffer(ctx: AudioContext, buffer: AudioBuffer | null): void {
  if (!buffer || !sfxBus) return;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(sfxBus);
  source.start();
}

// ── Synthesized effects ──────────────────────────────────────────────────

let noiseBuffer: AudioBuffer | null = null;

function noise(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer) return noiseBuffer;
  const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  noiseBuffer = buffer;
  return buffer;
}

/** A short burst of filtered noise: the sound of a card sliding or snapping. */
function swish(ctx: AudioContext, at: number, { freq = 2400, q = 0.8, duration = 0.12, gain = 0.5 } = {}): void {
  const source = ctx.createBufferSource();
  source.buffer = noise(ctx);
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(freq, at);
  filter.frequency.exponentialRampToValueAtTime(freq * 0.5, at + duration);
  filter.Q.value = q;
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, at);
  env.gain.exponentialRampToValueAtTime(gain, at + 0.008);
  env.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  source.connect(filter).connect(env).connect(sfxBus!);
  source.start(at, Math.random() * 0.5, duration + 0.05);
}

function tone(
  ctx: AudioContext,
  at: number,
  freq: number,
  duration: number,
  { type = "sine" as OscillatorType, gain = 0.25, slideTo = 0 } = {},
): void {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, at + duration);
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, at);
  env.gain.exponentialRampToValueAtTime(gain, at + 0.015);
  env.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  osc.connect(env).connect(sfxBus!);
  osc.start(at);
  osc.stop(at + duration + 0.05);
}

function playSynth(ctx: AudioContext, name: Synth): void {
  const t = ctx.currentTime + 0.005;
  switch (name) {
    case "card":
      swish(ctx, t, { freq: 3200, duration: 0.09, gain: 0.55 });
      swish(ctx, t + 0.05, { freq: 900, q: 1.5, duration: 0.06, gain: 0.35 });
      return;
    case "draw":
      swish(ctx, t, { freq: 1800, duration: 0.16, gain: 0.35 });
      return;
    case "select":
      tone(ctx, t, 880, 0.06, { type: "triangle", gain: 0.12 });
      return;
    case "shuffle":
      for (let i = 0; i < 9; i++) swish(ctx, t + i * 0.035, { freq: 2200 + i * 120, duration: 0.05, gain: 0.3 });
      return;
    case "skip":
      tone(ctx, t, 520, 0.12, { type: "square", gain: 0.08, slideTo: 260 });
      return;
    case "error":
      tone(ctx, t, 180, 0.18, { type: "sawtooth", gain: 0.08 });
      return;
    case "caught":
      // A sad little "wah wah".
      tone(ctx, t, 392, 0.22, { type: "triangle", gain: 0.25, slideTo: 370 });
      tone(ctx, t + 0.24, 349, 0.22, { type: "triangle", gain: 0.25, slideTo: 330 });
      tone(ctx, t + 0.48, 311, 0.5, { type: "triangle", gain: 0.25, slideTo: 262 });
      return;
    case "buzzer":
      // Game-show air horn: a bright chord with a quick upward bend.
      for (const freq of [523, 659, 784]) {
        tone(ctx, t, freq * 0.94, 0.5, { type: "sawtooth", gain: 0.07, slideTo: freq });
        tone(ctx, t, freq * 2, 0.35, { type: "square", gain: 0.02 });
      }
      return;
  }
}

/** The buzzer: the recorded shout if there is one, otherwise a horn and a synthesized voice. */
function playCall(ctx: AudioContext): void {
  void loadSample(ctx, "yunoh").then((buffer) => {
    if (buffer) return playBuffer(ctx, buffer);
    playSynth(ctx, "buzzer");
    speak("Yoo noh!");
  });
}

function speak(text: string): void {
  const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
  if (!synth) return;
  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.rate = 1.15;
  utterance.pitch = 1.4;
  utterance.volume = 1;
  const english = synth.getVoices().find((voice) => voice.lang.startsWith("en"));
  if (english) utterance.voice = english;
  synth.speak(utterance);
}

// ── Playing ──────────────────────────────────────────────────────────────

const lastPlayed = new Map<Sfx, number>();

function playSfx(name: Sfx): void {
  if (!getPrefs().sfx) return;
  const now = performance.now();
  if (now - (lastPlayed.get(name) ?? Number.NEGATIVE_INFINITY) < SFX_MIN_GAP_MS) return;
  lastPlayed.set(name, now);

  const ctx = audio();
  if (!ctx || !sfxBus) return;
  if (name === "call") return playCall(ctx);
  if ((SYNTHS as readonly string[]).includes(name)) return playSynth(ctx, name as Synth);
  const sample = samples.get(name as Sample);
  if (sample) playBuffer(ctx, sample);
  else void loadSample(ctx, name as Sample).then((buffer) => playBuffer(ctx, buffer));
}

function preloadSfx(): void {
  if (!getPrefs().sfx) return;
  const ctx = audio();
  // `yunoh` is optional: it is only looked for when the buzzer first sounds.
  if (ctx) for (const name of SAMPLES) if (name !== "yunoh") void loadSample(ctx, name);
  // Chrome loads voices asynchronously; asking early means they're ready for the first buzz.
  window.speechSynthesis?.getVoices();
}

// ── Background music ─────────────────────────────────────────────────────

let musicEl: HTMLAudioElement | null = null;
let musicGain: GainNode | null = null;
let musicWanted = false;
let musicUnlocked = false;
let fadeId = 0;

function musicDeck(): HTMLAudioElement | null {
  if (musicEl) return musicEl;
  if (typeof window === "undefined") return null;
  const el = new Audio();
  el.loop = true;
  el.preload = "none";
  el.setAttribute("playsinline", "");
  const ctx = audio();
  if (ctx) {
    musicGain = ctx.createGain();
    musicGain.gain.value = 0;
    ctx.createMediaElementSource(el).connect(musicGain).connect(ctx.destination);
  } else {
    el.volume = 0;
  }
  musicEl = el;
  return el;
}

function fadeMusic(to: number): void {
  const el = musicEl;
  if (!el) return;
  const id = ++fadeId;
  const gain = musicGain;
  if (gain) {
    const now = gain.context.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(gain.gain.value, now);
    gain.gain.linearRampToValueAtTime(to, now + MUSIC_FADE_SECONDS);
  } else {
    el.volume = to;
  }
  if (to === 0) {
    setTimeout(
      () => {
        if (fadeId === id) el.pause();
      },
      MUSIC_FADE_SECONDS * 1000 + 100,
    );
  }
}

function applyMusic(): void {
  if (typeof window === "undefined") return;
  const shouldPlay = musicWanted && getPrefs().music && document.visibilityState === "visible";
  if (!shouldPlay) return fadeMusic(0);
  const el = musicDeck();
  if (!el) return;
  if (!el.src.includes("/sounds/music.mp3")) el.src = soundUrl("music");
  audio();
  el.play().then(
    () => fadeMusic(MUSIC_VOLUME),
    () => {},
  );
}

// ── Public API ───────────────────────────────────────────────────────────

export const sound = {
  play: playSfx,
  preload: preloadSfx,
  getPrefs,
  setPrefs(patch: Partial<AudioPrefs>): void {
    prefs = { ...getPrefs(), ...patch };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // Storage unavailable (private mode): the choice still holds for this session.
    }
    unlock();
    applyMusic();
    for (const listener of prefListeners) listener();
  },
  subscribe(listener: () => void): () => void {
    prefListeners.add(listener);
    return () => prefListeners.delete(listener);
  },
  /** Ask for background music while a screen is mounted; the user's preference still applies. */
  setMusicWanted(wanted: boolean): void {
    musicWanted = wanted;
    applyMusic();
  },
};

// ── Unlocking audio on phones ────────────────────────────────────────────

function unlock(): void {
  const { sfx, music } = getPrefs();
  if (!sfx && !music) return;
  const ctx = audio();
  if (ctx && ctx.state !== "running") {
    const silence = ctx.createBufferSource();
    silence.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
    silence.connect(ctx.destination);
    silence.start(0);
  }
  if (music && musicWanted && !musicUnlocked) {
    const el = musicDeck();
    if (!el) return;
    if (!el.src.includes("/sounds/music.mp3")) el.src = soundUrl("music");
    musicUnlocked = true;
    el.play().then(
      () => applyMusic(),
      () => {
        musicUnlocked = false; // Try again on the next tap.
      },
    );
  }
}

if (typeof window !== "undefined") {
  // iOS routes Web Audio through the ringer, so the silent switch mutes it.
  // "playback" makes it behave like media audio instead.
  const audioSession = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
  if (audioSession) audioSession.type = "playback";

  for (const event of ["pointerdown", "touchend", "keydown"]) {
    window.addEventListener(event, unlock, { capture: true, passive: true });
  }
  document.addEventListener("visibilitychange", applyMusic);
}
