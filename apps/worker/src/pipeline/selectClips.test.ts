import { describe, expect, it } from "vitest";
import { selectClips } from "./selectClips.js";

describe("selectClips (placeholder)", () => {
  it("returns one long edit and shorts inside the video", () => {
    const clips = selectClips(600, null);
    expect(clips.filter((c) => c.kind === "long")).toHaveLength(1);
    const shorts = clips.filter((c) => c.kind === "short");
    expect(shorts.length).toBe(5);
    for (const c of shorts) {
      expect(c.startSec).toBeGreaterThanOrEqual(0);
      expect(c.endSec).toBeLessThanOrEqual(600);
      expect(c.endSec - c.startSec).toBe(30);
    }
  });
  it("handles very short videos", () => {
    const shorts = selectClips(12, null).filter((c) => c.kind === "short");
    expect(shorts).toEqual([expect.objectContaining({ startSec: 0, endSec: 12 })]);
  });
});
