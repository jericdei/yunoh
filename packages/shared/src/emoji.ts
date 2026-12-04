/** Pictographs (incl. skin tones and ZWJ sequences like 👩‍🚀), flags (🇵🇭) and keycaps (#️⃣). */
const EMOJI_GRAPHEME = /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}{2}|[0-9#*]️?⃣)/u;

/**
 * Splits text the way `Intl.Segmenter` does for everything this file cares about: flags, keycaps,
 * emoji with skin tones, tags (🏴󠁧󠁢󠁳󠁣󠁴󠁿) and ZWJ sequences each stay one piece; any other character keeps
 * its combining marks. Used where `Intl.Segmenter` doesn't exist (Hermes, the React Native engine).
 */
const GRAPHEME_FALLBACK =
  /\p{Regional_Indicator}{2}|[0-9#*]️?⃣|\p{Extended_Pictographic}(?:️|\p{Emoji_Modifier}|[\u{E0020}-\u{E007F}])*(?:‍\p{Extended_Pictographic}(?:️|\p{Emoji_Modifier})*)*|[\s\S](?:\p{M}|‍|️)*/gu;

// Created lazily: touching `Intl.Segmenter` at import time crashed the app before it rendered.
let segmenter: Intl.Segmenter | null | undefined;

function graphemes(text: string): string[] {
  if (segmenter === undefined) {
    segmenter =
      typeof Intl.Segmenter === "function" ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;
  }
  if (segmenter) return Array.from(segmenter.segment(text), (s) => s.segment);
  return text.match(GRAPHEME_FALLBACK) ?? [];
}

/** True when `text` is exactly one emoji (as the user sees it), with nothing else around it. */
export function isSingleEmoji(text: string): boolean {
  const parts = graphemes(text);
  return parts.length === 1 && EMOJI_GRAPHEME.test(parts[0] ?? "");
}

/** The last emoji typed in `text`, or null. Handy for a free-text emoji field. */
export function lastEmoji(text: string): string | null {
  return graphemes(text).findLast((part) => EMOJI_GRAPHEME.test(part)) ?? null;
}
