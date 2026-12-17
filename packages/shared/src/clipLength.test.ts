import { describe, expect, it } from "vitest";
import { clampShortTarget, SHORT_LENGTH, shortLengthWindow } from "./clipLength";

describe("clampShortTarget", () => {
  it("defaults, clamps and snaps to the step", () => {
    expect(clampShortTarget(undefined)).toBe(SHORT_LENGTH.defaultSec);
    expect(clampShortTarget(NaN)).toBe(SHORT_LENGTH.defaultSec);
    expect(clampShortTarget(3)).toBe(15);
    expect(clampShortTarget(500)).toBe(90);
    expect(clampShortTarget(62)).toBe(60);
  });
});

describe("shortLengthWindow", () => {
  it("brackets the target within the hard limits", () => {
    expect(shortLengthWindow(15)).toEqual({ targetSec: 15, minSec: 12, maxSec: 20 });
    expect(shortLengthWindow(45)).toEqual({ targetSec: 45, minSec: 31, maxSec: 59 });
    expect(shortLengthWindow(90)).toEqual({ targetSec: 90, minSec: 63, maxSec: 90 });
  });
});
