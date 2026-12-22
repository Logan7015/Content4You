import { describe, expect, it } from "vitest";
import type { Usage } from "@c4y/shared";
import { assertCanAddClient, assertCanInvite, assertCanMakeAds, assertCanUpload } from "./limits.js";
import { profileIsUsable } from "./routes/ads.js";

const usage = (adsUsed: number, adsAllowed: number) => ({ plan: "starter", adsUsed, adsAllowed, periodEnd: "2027-01-01T00:00:00.000Z" }) as Usage;

describe("image ad limits", () => {
  it("allows a batch that fits the plan", () => {
    expect(() => assertCanMakeAds(usage(3, 9), 6)).not.toThrow();
  });

  it("refuses a batch that would go over, with a plan_limit error", () => {
    expect(() => assertCanMakeAds(usage(5, 9), 6)).toThrow(/4 left/);
    expect(() => assertCanMakeAds(usage(9, 9), 1)).toThrow(/all 9 image ads/);
    try {
      assertCanMakeAds(usage(9, 9), 1);
    } catch (e) {
      expect((e as { status: number; code: string }).status).toBe(402);
      expect((e as { code: string }).code).toBe("plan_limit");
    }
  });
});

describe("without a plan", () => {
  it("refuses ads, uploads, clients and invites with a plan_limit error", () => {
    const none = { ...usage(0, 0), plan: "free" } as Usage;
    for (const attempt of [() => assertCanMakeAds(none, 1), () => assertCanUpload(none), () => assertCanAddClient(none), () => assertCanInvite(none)]) {
      expect(attempt).toThrow(expect.objectContaining({ status: 402, code: "plan_limit", message: expect.stringMatching(/Choose a plan/) }));
    }
  });
});

describe("business profile", () => {
  it("needs a name, a description or offers to write ads from", () => {
    expect(profileIsUsable(null)).toBe(false);
    expect(profileIsUsable({ tone: "friendly" })).toBe(false);
    expect(profileIsUsable({ businessName: "BeanCo" })).toBe(true);
    expect(profileIsUsable({ offers: "Coffee subscription" })).toBe(true);
  });
});
