import { describe, expect, it } from "vitest";
import { captionAt } from "./captions";

const seg = {
  startSec: 10,
  endSec: 14,
  text: "one two three four five six",
  words: ["one", "two", "three", "four", "five", "six"].map((text, i) => ({ text, startSec: 10 + i * 0.5, endSec: 10.4 + i * 0.5 })),
};

describe("captionAt", () => {
  it("returns null when nobody is speaking", () => {
    expect(captionAt([seg], 5)).toBeNull();
  });

  it("shows a group of words with the spoken one active", () => {
    const line = captionAt([seg], 11.1)!; // "three"
    expect(line.words.map((w) => w.text)).toEqual(["one", "two", "three", "four"]);
    expect(line.words.find((w) => w.active)?.text).toBe("three");
  });

  it("moves to the next group", () => {
    expect(captionAt([seg], 12.1)!.words.map((w) => w.text)).toEqual(["five", "six"]);
  });

  it("keeps the last word between words, with none highlighted", () => {
    const line = captionAt([seg], 10.45)!;
    expect(line.words[0]!.text).toBe("one");
    expect(line.words.some((w) => w.active)).toBe(false);
  });

  it("falls back to segment text without word timings", () => {
    expect(captionAt([{ startSec: 0, endSec: 2, text: "hello there" }], 1)!.words.map((w) => w.text)).toEqual(["hello", "there"]);
  });
});
