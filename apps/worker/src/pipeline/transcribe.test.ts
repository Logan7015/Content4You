import { describe, expect, it } from "vitest";
import { segmentsFromDeepgram } from "./transcribe.js";

const w = (word: string, start: number) => ({ word: word.toLowerCase().replace(/[.?!,]/g, ""), punctuated_word: word, start, end: start + 0.3 });

describe("segmentsFromDeepgram", () => {
  it("splits on sentence ends and long pauses", () => {
    const segments = segmentsFromDeepgram({
      results: {
        channels: [
          {
            alternatives: [
              { words: [w("Hello", 0), w("there.", 0.4), w("How", 1), w("are", 1.4), w("you", 3), w("doing?", 3.4)] },
            ],
          },
        ],
      },
    });
    expect(segments.map((s) => s.text)).toEqual(["Hello there.", "How are", "you doing?"]);
    expect(segments[0]).toMatchObject({ startSec: 0, endSec: 0.7 });
    expect(segments[0]!.words).toHaveLength(2);
  });

  it("handles an empty response", () => {
    expect(segmentsFromDeepgram({})).toEqual([]);
  });
});
