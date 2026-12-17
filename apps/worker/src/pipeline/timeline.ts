/**
 * Helpers for clips made of one or more source-time ranges.
 * A long-form edit keeps several ranges of the source and drops the rest;
 * the rendered file plays them back to back, so anything timed against the
 * source (caption words, reframe keyframes) has to be mapped onto that
 * output timeline.
 */

export interface Range {
  startSec: number;
  endSec: number;
}

export interface TimedWord {
  startSec: number;
  endSec: number;
  text: string;
}

/** Clamps ranges to [min, max], sorts them, merges overlaps and drops slivers. */
export function normalizeRanges(ranges: Range[], min: number, max: number, minLen = 0.2): Range[] {
  const clamped = ranges
    .map((r) => ({ startSec: Math.max(min, r.startSec), endSec: Math.min(max, r.endSec) }))
    .filter((r) => r.endSec - r.startSec >= minLen)
    .sort((a, b) => a.startSec - b.startSec);
  const out: Range[] = [];
  for (const r of clamped) {
    const last = out[out.length - 1];
    if (last && r.startSec <= last.endSec + 0.05) last.endSec = Math.max(last.endSec, r.endSec);
    else out.push({ ...r });
  }
  return out;
}

export const totalDuration = (ranges: Range[]) => ranges.reduce((s, r) => s + (r.endSec - r.startSec), 0);

/**
 * Maps source-time words into output time. Words outside every range are
 * dropped; words straddling a cut are clipped to the kept part.
 */
export function mapWordsToOutput(words: TimedWord[], ranges: Range[]): TimedWord[] {
  const out: TimedWord[] = [];
  let offset = 0;
  let wi = 0;
  const sorted = [...words].sort((a, b) => a.startSec - b.startSec);
  for (const r of ranges) {
    while (wi < sorted.length && sorted[wi]!.endSec <= r.startSec) wi++;
    for (let j = wi; j < sorted.length && sorted[j]!.startSec < r.endSec; j++) {
      const w = sorted[j]!;
      const s = Math.max(w.startSec, r.startSec);
      const e = Math.min(w.endSec, r.endSec);
      if (e - s < 0.04) continue;
      out.push({ text: w.text, startSec: round(s - r.startSec + offset), endSec: round(e - r.startSec + offset) });
    }
    offset += r.endSec - r.startSec;
  }
  return out;
}

/**
 * Splits ranges wherever the speaker pauses longer than `maxGap` seconds,
 * keeping `pad` seconds either side of the speech. This is the "jump cut"
 * that tightens a long-form edit.
 */
export function removePauses(ranges: Range[], words: TimedWord[], maxGap = 1.2, pad = 0.25): Range[] {
  const out: Range[] = [];
  const sorted = [...words].sort((a, b) => a.startSec - b.startSec);
  for (const r of ranges) {
    const inside = sorted.filter((w) => w.endSec > r.startSec && w.startSec < r.endSec);
    if (!inside.length) continue;
    let cur: Range = { startSec: Math.max(r.startSec, inside[0]!.startSec - pad), endSec: inside[0]!.endSec };
    for (let i = 1; i < inside.length; i++) {
      const w = inside[i]!;
      if (w.startSec - cur.endSec > maxGap) {
        out.push({ startSec: cur.startSec, endSec: Math.min(r.endSec, cur.endSec + pad) });
        cur = { startSec: Math.max(r.startSec, w.startSec - pad), endSec: w.endSec };
      } else cur.endSec = Math.max(cur.endSec, w.endSec);
    }
    out.push({ startSec: cur.startSec, endSec: Math.min(r.endSec, cur.endSec + pad) });
  }
  return out.map((r) => ({ startSec: round(r.startSec), endSec: round(r.endSec) }));
}

export const round = (n: number) => Math.round(n * 100) / 100;
