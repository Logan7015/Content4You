import { describe, expect, it } from "vitest";
import { mapWordsToOutput, normalizeRanges, removePauses } from "./timeline.js";

describe("normalizeRanges", () => {
  it("clamps, sorts and merges", () => {
    expect(
      normalizeRanges(
        [
          { startSec: 50, endSec: 70 },
          { startSec: -5, endSec: 10 },
          { startSec: 8, endSec: 20 },
          { startSec: 95, endSec: 120 },
          { startSec: 30, endSec: 30.1 },
        ],
        0,
        100,
      ),
    ).toEqual([
      { startSec: 0, endSec: 20 },
      { startSec: 50, endSec: 70 },
      { startSec: 95, endSec: 100 },
    ]);
  });
});

describe("mapWordsToOutput", () => {
  it("shifts words onto the cut timeline and drops cut words", () => {
    const words = [
      { startSec: 1, endSec: 2, text: "a" },
      { startSec: 5, endSec: 6, text: "cut" },
      { startSec: 10, endSec: 11, text: "b" },
    ];
    const out = mapWordsToOutput(words, [
      { startSec: 0, endSec: 3 },
      { startSec: 9, endSec: 12 },
    ]);
    expect(out).toEqual([
      { text: "a", startSec: 1, endSec: 2 },
      { text: "b", startSec: 4, endSec: 5 },
    ]);
  });
});

describe("removePauses", () => {
  it("splits on long gaps and keeps padding", () => {
    const words = [
      { startSec: 1, endSec: 2, text: "a" },
      { startSec: 2.2, endSec: 3, text: "b" },
      { startSec: 8, endSec: 9, text: "c" },
    ];
    expect(removePauses([{ startSec: 0, endSec: 10 }], words)).toEqual([
      { startSec: 0.75, endSec: 3.25 },
      { startSec: 7.75, endSec: 9.25 },
    ]);
  });
});
