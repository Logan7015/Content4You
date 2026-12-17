import { describe, expect, it } from "vitest";
import { cropCenterExpr, planShots } from "./reframe.js";

const crop = (1080 * 9) / 16 / 1920; // 16:9 source -> visible width fraction ~0.316
const samples = (xs: (number | null)[]) => xs.map((x, i) => ({ t: 10 + i, x }));

describe("planShots", () => {
  it("holds steady through jitter", () => {
    const r = planShots(samples([0.5, 0.52, 0.48, 0.51, 0.49]), crop);
    expect(r).toEqual({ mode: "track", keyframes: [{ t: 10, x: 0.5 }] });
  });

  it("cuts to a speaker who stays moved, ignores a single bad reading", () => {
    const r = planShots(samples([0.3, 0.3, 0.8, 0.3, 0.3, 0.75, 0.75, 0.75, 0.75]), crop);
    expect(r.keyframes).toHaveLength(2);
    expect(r.keyframes[1]).toEqual({ t: 15, x: 0.75 });
  });

  it("keeps the crop inside the frame", () => {
    const r = planShots(samples([0.02, 0.02]), crop);
    expect(r.keyframes[0]!.x).toBeCloseTo(crop / 2, 2);
  });

  it("uses fit when nobody is on screen", () => {
    expect(planShots(samples([null, null, null, 0.5]), crop).mode).toBe("fit");
  });
});

describe("cropCenterExpr", () => {
  const kf = [
    { t: 5, x: 0.3 },
    { t: 12, x: 0.7 },
    { t: 30, x: 0.4 },
  ];
  it("builds a step function on clip time", () => {
    expect(cropCenterExpr(kf, 10, 20)).toBe("if(lt(t,2),0.3,0.7)");
  });
  it("is a constant with a single active keyframe", () => {
    expect(cropCenterExpr(kf, 13, 25)).toBe("0.7");
  });
});
