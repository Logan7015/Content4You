import { describe, expect, it } from "vitest";
import { shortLengthWindow, type TranscriptSegment } from "@c4y/shared";
import { clipTargets, finalizeSelection, placeholderClips, SHORT_MAX_SEC, type Selection } from "./selectClips.js";

/** 120 sentences, 5s each with a 0.5s pause, words every ~1s. */
function transcript(count = 120): TranscriptSegment[] {
  return Array.from({ length: count }, (_, i) => {
    const start = i * 5.5;
    const words = Array.from({ length: 5 }, (_, w) => ({
      startSec: start + w,
      endSec: start + w + 0.9,
      text: w === 4 ? `w${i}.` : `w${i}`,
    }));
    return { startSec: start, endSec: start + 4.9, text: words.map((w) => w.text).join(" "), words };
  });
}

const short = (first: number, last: number, score = 50) => ({
  title: `S ${first}`,
  description: "desc #tag",
  firstSegment: first,
  lastSegment: last,
  score,
  reasoning: "why",
});

describe("placeholderClips", () => {
  it("returns one long edit and shorts inside the video", () => {
    const clips = placeholderClips(600, 30);
    expect(clips.filter((c) => c.kind === "long")).toHaveLength(1);
    const shorts = clips.filter((c) => c.kind === "short");
    expect(shorts.length).toBe(5);
    for (const c of shorts) {
      expect(c.startSec).toBeGreaterThanOrEqual(0);
      expect(c.endSec).toBeLessThanOrEqual(600);
      expect(c.endSec - c.startSec).toBe(30);
    }
  });
  it("uses the target length, 45s by default", () => {
    const len = (clips: ReturnType<typeof placeholderClips>) => clips.filter((c) => c.kind === "short").map((c) => c.endSec - c.startSec);
    expect(new Set(len(placeholderClips(600)))).toEqual(new Set([45]));
    expect(new Set(len(placeholderClips(600, 75)))).toEqual(new Set([75]));
  });
  it("handles very short videos", () => {
    const shorts = placeholderClips(12).filter((c) => c.kind === "short");
    expect(shorts).toEqual([expect.objectContaining({ startSec: 0, endSec: 12 })]);
  });
});

describe("clipTargets", () => {
  it("scales shorts with length and caps them", () => {
    expect(clipTargets(45).shorts).toBe(1);
    expect(clipTargets(150).shorts).toBe(2);
    expect(clipTargets(10 * 60)).toEqual({ shorts: 5, longEdits: 1 });
    expect(clipTargets(3 * 3600)).toEqual({ shorts: 15, longEdits: 2 });
  });
});

describe("finalizeSelection", () => {
  const segs = transcript();
  const duration = 660;
  const targets = { shorts: 5, longEdits: 2 };

  it("snaps shorts to sentence boundaries and orders by score", () => {
    const sel: Selection = { shorts: [short(10, 15, 60), short(40, 45, 90)], longEdits: [] };
    const clips = finalizeSelection(sel, segs, duration, targets).filter((c) => c.kind === "short");
    expect(clips.map((c) => c.title)).toEqual(["S 40", "S 10"]);
    const c = clips[1]!;
    expect(c.startSec).toBeCloseTo(segs[10]!.startSec - 0.15, 2);
    expect(c.endSec).toBeCloseTo(segs[15]!.endSec + 0.3, 2);
  });

  it("drops invalid indices and overlapping shorts", () => {
    const sel: Selection = { shorts: [short(10, 15, 90), short(12, 17, 80), short(500, 510), short(-1, 3)], longEdits: [] };
    const clips = finalizeSelection(sel, segs, duration, targets).filter((c) => c.kind === "short");
    expect(clips).toHaveLength(1);
  });

  it("trims too-long shorts and extends too-short ones", () => {
    const sel: Selection = { shorts: [short(0, 40, 90), short(60, 60, 50)], longEdits: [] };
    const [long, tiny] = finalizeSelection(sel, segs, duration, targets).filter((c) => c.kind === "short");
    expect(long!.endSec - long!.startSec).toBeLessThanOrEqual(SHORT_MAX_SEC);
    expect(tiny!.endSec - tiny!.startSec).toBeGreaterThanOrEqual(12);
  });

  it("keeps shorts inside the window around the target length", () => {
    // short(0, 40) is ~220s; short(60, 60) is one 5s sentence.
    const sel: Selection = { shorts: [short(0, 40, 90), short(60, 60, 50)], longEdits: [] };
    for (const target of [15, 30, 60, 90]) {
      const w = shortLengthWindow(target);
      const lens = finalizeSelection(sel, segs, duration, targets, w)
        .filter((c) => c.kind === "short")
        .map((c) => c.endSec - c.startSec);
      expect(lens).toHaveLength(2);
      for (const l of lens) {
        expect(l).toBeLessThanOrEqual(w.maxSec + 0.01);
        expect(l).toBeGreaterThanOrEqual(w.minSec - 0.01);
      }
    }
  });

  it("caps the number of shorts", () => {
    const sel: Selection = { shorts: Array.from({ length: 10 }, (_, i) => short(i * 10, i * 10 + 4)), longEdits: [] };
    expect(finalizeSelection(sel, segs, duration, targets).filter((c) => c.kind === "short")).toHaveLength(5);
  });

  it("builds long edits from sections and cuts pauses", () => {
    const sel: Selection = {
      shorts: [],
      longEdits: [
        {
          title: "Main cut",
          description: "d",
          reasoning: "r",
          sections: [
            { firstSegment: 30, lastSegment: 60 },
            { firstSegment: 0, lastSegment: 20 },
          ],
        },
      ],
    };
    const [edit] = finalizeSelection(sel, segs, duration, targets);
    expect(edit!.kind).toBe("long");
    expect(edit!.editSegments!.length).toBe(2);
    expect(edit!.startSec).toBeCloseTo(0, 1);
    expect(edit!.endSec).toBeCloseTo(segs[60]!.endSec + 0.25, 2);
  });

  it("falls back to a tightened full edit when the AI gives no usable long edit", () => {
    const sel: Selection = { shorts: [], longEdits: [{ title: "x", description: "", reasoning: "", sections: [] }] };
    const [edit] = finalizeSelection(sel, segs, duration, targets);
    expect(edit).toMatchObject({ kind: "long", title: "Full edit" });
  });
});
