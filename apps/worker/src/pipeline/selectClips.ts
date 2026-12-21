import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { SHORT_HARD_MAX_SEC, SHORT_HARD_MIN_SEC, shortLengthWindow, type ClipKind, type TranscriptSegment } from "@c4y/shared";
import type { WorkerEnv } from "../env.js";
import { claudeClient, REFUSAL_FALLBACK } from "./ai.js";
import { normalizeRanges, removePauses, round, totalDuration, type Range, type TimedWord } from "./timeline.js";

export interface ClipCandidate {
  kind: ClipKind;
  title: string;
  description: string | null;
  startSec: number;
  endSec: number;
  score: number | null;
  reasoning: string | null;
  /** Kept source ranges for multi-cut edits; null = the whole [startSec, endSec]. */
  editSegments: Range[] | null;
}

export const SHORT_MIN_SEC = SHORT_HARD_MIN_SEC;
export const SHORT_MAX_SEC = SHORT_HARD_MAX_SEC;

/** Accepted short length range: around the user's target from the uploader slider. */
export type ShortLength = ReturnType<typeof shortLengthWindow>;

/** How many clips to ask for, by source length. */
export function clipTargets(durationSec: number) {
  const minutes = durationSec / 60;
  return {
    // ~1 short per 2 minutes of source, 3-15; very short sources get 1-2.
    shorts: minutes < 1 ? 1 : minutes < 3 ? 2 : Math.max(3, Math.min(15, Math.round(minutes / 2))),
    longEdits: minutes >= 15 ? 2 : 1,
  };
}

/**
 * Picks the best moments for shorts and builds 1-2 long-form edits.
 *
 * With a transcript and ANTHROPIC_API_KEY, Claude reads the numbered
 * transcript and answers in segment numbers (not timestamps), so every clip
 * starts and ends on a sentence boundary. Long edits are then tightened by
 * cutting pauses. Without either, it falls back to evenly spaced clips.
 */
export async function selectClips(opts: {
  env: WorkerEnv;
  durationSec: number;
  segments: TranscriptSegment[] | null;
  videoTitle: string;
  log: (msg: string) => void;
  /** Target short length in seconds (uploader slider); default SHORT_LENGTH.defaultSec. */
  shortClipSec?: number;
  /** The business profile as text (ads/copy.ts profileToText), so titles and captions fit the brand. */
  businessContext?: string | null;
}): Promise<ClipCandidate[]> {
  const { env, durationSec, segments, videoTitle, log } = opts;
  const length = shortLengthWindow(opts.shortClipSec);
  const client = claudeClient(env);
  if (!client || !segments?.length || durationSec < 20) return placeholderClips(durationSec, length.targetSec);

  const targets = clipTargets(durationSec);
  try {
    const response = await client.beta.messages.parse({
      model: env.CLIP_AI_MODEL,
      ...REFUSAL_FALLBACK,
      max_tokens: 20000,
      output_config: { effort: "medium", format: betaZodOutputFormat(selectionSchema) },
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: "user",
          content: [
            ...(opts.businessContext
              ? ["About the business this content is for (match its tone in titles and captions, and use its call to action or website where it fits):", opts.businessContext, ""]
              : []),
            `Video title: ${videoTitle}`,
            `Duration: ${fmt(durationSec)}`,
            `Pick up to ${targets.shorts} shorts and exactly ${targets.longEdits} long-form edit(s).`,
            `Short length: aim for about ${length.targetSec} seconds each, between ${length.minSec}s and ${length.maxSec}s.`,
            "",
            "Transcript (one numbered segment per line: [n] start-end text):",
            formatTranscript(segments),
          ].join("\n"),
        },
      ],
    });
    if (response.stop_reason === "refusal" || !response.parsed_output) {
      log(`clip selection: no usable answer (stop_reason=${response.stop_reason}), using placeholders`);
      return placeholderClips(durationSec, length.targetSec);
    }
    const clips = finalizeSelection(response.parsed_output, segments, durationSec, targets, length);
    return clips.length ? clips : placeholderClips(durationSec, length.targetSec);
  } catch (err) {
    // A failed AI call shouldn't fail the upload; the user still gets clips to edit.
    log(`clip selection failed, using placeholders: ${(err as Error).message}`);
    return placeholderClips(durationSec, length.targetSec);
  }
}

const segmentRef = z.object({ firstSegment: z.number().int(), lastSegment: z.number().int() });

export const selectionSchema = z.object({
  shorts: z.array(
    z.object({
      title: z.string(),
      description: z.string(),
      firstSegment: z.number().int(),
      lastSegment: z.number().int(),
      score: z.number(),
      reasoning: z.string(),
    }),
  ),
  longEdits: z.array(
    z.object({
      title: z.string(),
      description: z.string(),
      sections: z.array(segmentRef),
      reasoning: z.string(),
    }),
  ),
});
export type Selection = z.infer<typeof selectionSchema>;

const SYSTEM_PROMPT = `You are a senior video editor at an agency that turns one long video (podcast, webinar, talk, interview, vlog) into social content for businesses.

You get a numbered transcript. Answer only in segment numbers; the system converts them to timestamps.

SHORTS (vertical, for TikTok, Instagram Reels, YouTube Shorts)
- Each short is one continuous run of segments, firstSegment to lastSegment inclusive.
- Length: the user message gives a target and a range. Stay inside the range and as close to the target as the sentence boundaries allow; never under ${SHORT_MIN_SEC}s or over ${SHORT_MAX_SEC}s.
- The first sentence must hook a scroller on its own: a bold claim, a surprising number, a question, a strong opinion, or the start of a story. Don't start on filler ("so", "um", "yeah and"), or mid-thought.
- It must make sense with no other context and land a payoff: an insight, punchline, tip, or conclusion. End on a complete sentence.
- Prefer moments with emotion, specifics, contrarian takes, practical advice, or quotable lines. Skip housekeeping, sponsor reads, and intros.
- Shorts must not overlap each other.
- score: 0-100, your honest estimate of how well it performs relative to the others.
- title: under 60 characters, specific, no clickbait the clip doesn't deliver.
- description: a ready-to-post caption, 1-2 sentences plus 2-4 relevant hashtags.
- reasoning: one sentence on why this moment works.
- Return fewer shorts than asked if the material doesn't support more. Order by score, best first.

LONG-FORM EDITS (horizontal, for YouTube)
- Each edit is a list of sections in chronological order. Each section is a run of segments to keep; everything between sections is cut.
- Edit 1 is the main cut: keep the substance (usually 60-90% of the runtime) and cut tech checks, false starts, repeated takes, long tangents, dead air and off-topic chatter. It should open on something engaging, not on setup.
- If a second edit is requested, make it a focused cut on the single strongest topic, 5-15 minutes.
- title: a YouTube title under 70 characters. description: a 2-3 sentence YouTube description.
- reasoning: one sentence on what you cut and why.`;

function formatTranscript(segments: TranscriptSegment[]) {
  return segments.map((s, i) => `[${i}] ${fmt(s.startSec)}-${fmt(s.endSec)} ${s.text}`).join("\n");
}

function fmt(sec: number) {
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, "0")}`;
}

/**
 * Turns Claude's segment-numbered answer into clip rows: validates indices,
 * enforces short length limits, drops overlapping shorts, tightens long
 * edits by removing pauses. Pure, so it is unit-tested.
 */
export function finalizeSelection(
  sel: Selection,
  segments: TranscriptSegment[],
  durationSec: number,
  targets: { shorts: number; longEdits: number },
  length: ShortLength = shortLengthWindow(undefined),
): ClipCandidate[] {
  const minLen = length.minSec;
  const maxLen = length.maxSec;
  const n = segments.length;
  const valid = (i: number) => Number.isInteger(i) && i >= 0 && i < n;
  // Small lead-in so the first word isn't clipped; tail so the last word rings out.
  const startOf = (i: number) => Math.max(0, segments[i]!.startSec - 0.15, i > 0 ? segments[i - 1]!.endSec : 0);
  const endOf = (i: number) => Math.min(durationSec, segments[i]!.endSec + 0.3, i < n - 1 ? segments[i + 1]!.startSec : durationSec);

  const shorts: ClipCandidate[] = [];
  const ranked = [...sel.shorts].sort((a, b) => b.score - a.score);
  for (const s of ranked) {
    if (shorts.length >= targets.shorts) break;
    if (!valid(s.firstSegment) || !valid(s.lastSegment)) continue;
    const first = Math.min(s.firstSegment, s.lastSegment);
    let last = Math.max(s.firstSegment, s.lastSegment);
    while (last > first && endOf(last) - startOf(first) > maxLen) last--;
    // Extend a too-short pick by whole sentences, without overshooting the range.
    while (last < n - 1 && endOf(last) - startOf(first) < minLen && endOf(last + 1) - startOf(first) <= maxLen) last++;
    const startSec = round(startOf(first));
    let endSec = round(endOf(last));
    // A single very long sentence: hard-cap rather than drop it.
    if (endSec - startSec > maxLen) endSec = round(startSec + maxLen);
    if (endSec - startSec < SHORT_MIN_SEC / 2) continue;
    const overlaps = shorts.some((o) => overlap(o, { startSec, endSec }) > 0.25 * Math.min(endSec - startSec, o.endSec - o.startSec));
    if (overlaps) continue;
    shorts.push({
      kind: "short",
      title: s.title.trim().slice(0, 100) || `Short ${shorts.length + 1}`,
      description: s.description.trim() || null,
      startSec,
      endSec,
      score: Math.max(0, Math.min(100, Math.round(s.score))),
      reasoning: s.reasoning.trim() || null,
      editSegments: null,
    });
  }

  const words: TimedWord[] = segments.flatMap((s) => s.words ?? [{ startSec: s.startSec, endSec: s.endSec, text: s.text }]);
  const longs: ClipCandidate[] = [];
  for (const e of sel.longEdits.slice(0, targets.longEdits)) {
    const raw = e.sections
      .filter((r) => valid(r.firstSegment) && valid(r.lastSegment))
      .map((r) => ({
        startSec: startOf(Math.min(r.firstSegment, r.lastSegment)),
        endSec: endOf(Math.max(r.firstSegment, r.lastSegment)),
      }));
    const ranges = tighten(normalizeRanges(raw, 0, durationSec), words);
    if (totalDuration(ranges) < Math.min(60, durationSec * 0.2)) continue;
    longs.push(longCandidate(e.title, e.description, e.reasoning, ranges));
  }
  if (!longs.length) {
    const all = tighten([{ startSec: 0, endSec: durationSec }], words);
    longs.push(longCandidate("Full edit", null, "Whole video with long pauses removed", all));
  }
  return [...longs, ...shorts];
}

/** Cuts pauses; skips it if it would shred the edit into too many pieces for ffmpeg. */
function tighten(ranges: Range[], words: TimedWord[]): Range[] {
  const cut = normalizeRanges(removePauses(ranges, words), 0, Number.POSITIVE_INFINITY);
  return cut.length && cut.length <= 300 ? cut : ranges;
}

function longCandidate(title: string, description: string | null, reasoning: string | null, ranges: Range[]): ClipCandidate {
  const startSec = ranges[0]!.startSec;
  const endSec = ranges[ranges.length - 1]!.endSec;
  return {
    kind: "long",
    title: title.trim().slice(0, 100) || "Full edit",
    description: description?.trim() || null,
    startSec,
    endSec,
    score: null,
    reasoning: reasoning?.trim() || null,
    editSegments: ranges.length > 1 ? ranges : null,
  };
}

const overlap = (a: Range, b: Range) => Math.max(0, Math.min(a.endSec, b.endSec) - Math.max(a.startSec, b.startSec));

/**
 * Evenly spaced clips, used when there is no transcript or no AI key, so the
 * pipeline and frontend still work end to end.
 */
export function placeholderClips(durationSec: number, shortSec: number = shortLengthWindow(undefined).targetSec): ClipCandidate[] {
  const clips: ClipCandidate[] = [];
  if (durationSec <= 0) return clips;

  clips.push({
    kind: "long",
    title: "Full edit",
    description: null,
    startSec: 0,
    endSec: durationSec,
    score: null,
    reasoning: "Placeholder: whole video",
    editSegments: null,
  });

  const len = Math.min(shortSec, durationSec);
  const count = Math.min(5, Math.max(1, Math.floor(durationSec / 60)));
  const step = durationSec / count;
  for (let i = 0; i < count; i++) {
    const start = Math.max(0, Math.min(i * step, durationSec - len));
    clips.push({
      kind: "short",
      title: `Short ${i + 1}`,
      description: null,
      startSec: round(start),
      endSec: round(start + len),
      score: null,
      reasoning: "Placeholder: evenly spaced",
      editSegments: null,
    });
  }
  return clips;
}
