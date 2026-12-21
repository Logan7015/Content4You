import { describe, expect, it } from "vitest";
import { PLAN_LIMITS, extraClients, minutesAllowed } from "./plans";

describe("plan helpers", () => {
  it("bills extra clients only on the unlimited agency plan", () => {
    expect(extraClients("agency", 3)).toBe(0);
    expect(extraClients("agency", 5)).toBe(0);
    expect(extraClients("agency", 8)).toBe(3);
    expect(extraClients("pro", 3)).toBe(0);
  });

  it("adds minutes for each extra client", () => {
    const a = PLAN_LIMITS.agency;
    expect(minutesAllowed("agency", 5)).toBe(a.minutesPerMonth);
    expect(minutesAllowed("agency", 7)).toBe(a.minutesPerMonth + 2 * a.minutesPerExtraClient);
    expect(minutesAllowed("starter", 1)).toBe(PLAN_LIMITS.starter.minutesPerMonth);
  });

  it("only the agency plan has white-label", () => {
    expect(Object.entries(PLAN_LIMITS).filter(([, l]) => l.whiteLabel).map(([p]) => p)).toEqual(["agency_pro"]);
  });
});

describe("image ad allowance", () => {
  it("grows with each plan", () => {
    const order = ["free", "starter", "pro", "agency", "agency_pro"] as const;
    const ads = order.map((p) => PLAN_LIMITS[p].adsPerMonth);
    expect([...ads].sort((a, b) => a - b)).toEqual(ads);
    expect(ads[0]).toBeGreaterThan(0);
  });
});
