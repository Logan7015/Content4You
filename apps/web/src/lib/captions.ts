import type { TranscriptSegment } from "@c4y/shared";

export const CAPTION_PRESETS = [
  { id: "bold", name: "Bold", description: "Big, all caps, active word highlighted" },
  { id: "clean", name: "Clean", description: "Sentence case with a soft shadow" },
  { id: "boxed", name: "Boxed", description: "White text on a dark box" },
  { id: "minimal", name: "Minimal", description: "Small and understated" },
] as const;
export type CaptionPresetId = (typeof CAPTION_PRESETS)[number]["id"];

export const HIGHLIGHT_COLORS = ["#facc15", "#22d3ee", "#a78bfa", "#f472b6", "#4ade80", "#ffffff"];

export interface CaptionLine {
  words: { text: string; active: boolean }[];
}

/**
 * What the caption overlay should show at `t` seconds: a short window of words
 * around the one being spoken. Falls back to the whole segment when there are
 * no word timings. Returns null when nobody is speaking.
 */
export function captionAt(segments: TranscriptSegment[], t: number, maxWords = 4): CaptionLine | null {
  const seg = segments.find((s) => t >= s.startSec && t < s.endSec);
  if (!seg) return null;
  if (!seg.words?.length) {
    return { words: seg.text.trim().split(/\s+/).map((text) => ({ text, active: false })) };
  }
  let idx = seg.words.findIndex((w) => t >= w.startSec && t < w.endSec);
  if (idx === -1) {
    // Between words: keep showing the last word that started.
    idx = Math.max(0, seg.words.findLastIndex((w) => w.startSec <= t));
  }
  const groupStart = Math.floor(idx / maxWords) * maxWords;
  return {
    words: seg.words.slice(groupStart, groupStart + maxWords).map((w, i) => ({
      text: w.text.trim(),
      active: groupStart + i === idx && t >= w.startSec && t < w.endSec,
    })),
  };
}
