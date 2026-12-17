import { describe, expect, it } from "vitest";
import { pickNewShorts } from "./regenerateShorts.js";
import { placeholderClips } from "./selectClips.js";

describe("pickNewShorts", () => {
  const candidates = placeholderClips(600, 60); // 1 long + 5 shorts of 60s at 0,120,240,360,480
  it("drops long edits", () => {
    const picked = pickNewShorts(candidates, []);
    expect(picked).toHaveLength(5);
    expect(picked.every((c) => c.kind === "short")).toBe(true);
  });
  it("skips shorts that mostly overlap one being kept", () => {
    const picked = pickNewShorts(candidates, [{ startSec: 125, endSec: 170 }, { startSec: 290, endSec: 320 }]);
    expect(picked.map((c) => c.startSec)).toEqual([0, 240, 360, 480]);
  });
});
