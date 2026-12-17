import type { ClipKind, TranscriptSegment } from "@c4y/shared";

export interface ClipCandidate {
  kind: ClipKind;
  title: string;
  startSec: number;
  endSec: number;
  score: number | null;
  reasoning: string | null;
}

/**
 * Picks the best moments for shorts and the long-form edits.
 * TODO(backend): send the transcript to an LLM and ask for hook-driven
 * 20-60s shorts plus 1-2 long-form cuts; snap boundaries to sentence ends.
 *
 * Until then this returns evenly spaced placeholder clips so the whole
 * pipeline and the frontend can be built and tested end to end.
 */
export function selectClips(durationSec: number, _segments: TranscriptSegment[] | null): ClipCandidate[] {
  const clips: ClipCandidate[] = [];
  if (durationSec <= 0) return clips;

  clips.push({
    kind: "long",
    title: "Full edit",
    startSec: 0,
    endSec: durationSec,
    score: null,
    reasoning: "Placeholder: whole video",
  });

  const len = Math.min(30, durationSec);
  const count = Math.min(5, Math.max(1, Math.floor(durationSec / 60)));
  const step = durationSec / count;
  for (let i = 0; i < count; i++) {
    const start = Math.max(0, Math.min(i * step, durationSec - len));
    clips.push({
      kind: "short",
      title: `Short ${i + 1}`,
      startSec: round(start),
      endSec: round(start + len),
      score: null,
      reasoning: "Placeholder: evenly spaced",
    });
  }
  return clips;
}

const round = (n: number) => Math.round(n * 100) / 100;
