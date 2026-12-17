import { describe, expect, it } from "vitest";
import { assColor, assTime, buildAss, chunkWords } from "./captions.js";

const words = "This is how we grew revenue. Three times in a year!".split(" ").map((text, i) => ({
  text,
  startSec: i * 0.4,
  endSec: i * 0.4 + 0.35,
}));

describe("captions", () => {
  it("formats ASS times and colours", () => {
    expect(assTime(3725.456)).toBe("1:02:05.46");
    expect(assColor("#FFD400")).toBe("&H0000D4FF");
    expect(assColor("nope")).toBe("&H00FFFFFF");
  });

  it("chunks on sentence ends and word limits", () => {
    const chunks = chunkWords(words, 3, 20).map((c) => c.map((w) => w.text).join(" "));
    expect(chunks).toEqual(["This is how", "we grew revenue.", "Three times in", "a year!"]);
  });

  it("bold preset: one event per word with the active word highlighted", () => {
    const ass = buildAss({ words, width: 1080, height: 1920, kind: "short", style: null })!;
    expect(ass).toContain("PlayResX: 1080");
    const events = ass.split("\n").filter((l) => l.startsWith("Dialogue:"));
    expect(events).toHaveLength(words.length);
    expect(events[0]).toContain("{\\c&H0000D4FF\\fscx108\\fscy108}THIS{");
  });

  it("long edits use sentence lines without per-word events", () => {
    const ass = buildAss({ words, width: 1920, height: 1080, kind: "long", style: null })!;
    expect(ass.split("\n").filter((l) => l.startsWith("Dialogue:")).length).toBeLessThan(words.length);
  });

  it("returns null with no words", () => {
    expect(buildAss({ words: [], width: 1080, height: 1920, kind: "short", style: null })).toBeNull();
  });
});
