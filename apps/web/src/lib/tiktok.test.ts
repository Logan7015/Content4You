import { describe, expect, it } from "vitest";
import type { TikTokCreatorInfo } from "@c4y/shared";
import { EMPTY_TIKTOK_DRAFT, commercialLabel, tiktokProblem, toTikTokOptions } from "./tiktok";

const info: TikTokCreatorInfo = {
  username: "acme",
  nickname: "Acme",
  avatarUrl: null,
  privacyLevelOptions: ["PUBLIC_TO_EVERYONE", "SELF_ONLY"],
  commentDisabled: false,
  duetDisabled: true,
  stitchDisabled: false,
  maxVideoPostDurationSec: 60,
};

describe("tiktokProblem", () => {
  it("requires a privacy choice, nothing preselected", () => {
    expect(tiktokProblem(EMPTY_TIKTOK_DRAFT, info, 30)).toMatch(/who can see/);
    expect(tiktokProblem({ ...EMPTY_TIKTOK_DRAFT, privacyLevel: "PUBLIC_TO_EVERYONE" }, info, 30)).toBeNull();
  });

  it("waits for creator info and checks the length limit", () => {
    const d = { ...EMPTY_TIKTOK_DRAFT, privacyLevel: "PUBLIC_TO_EVERYONE" as const };
    expect(tiktokProblem(d, null, 30)).toMatch(/checking/);
    expect(tiktokProblem(d, info, 61)).toMatch(/too long/);
  });

  it("rejects privacy levels the account doesn't allow", () => {
    expect(tiktokProblem({ ...EMPTY_TIKTOK_DRAFT, privacyLevel: "FOLLOWER_OF_CREATOR" }, info, 30)).toMatch(/isn't available/);
  });

  it("enforces the commercial content rules", () => {
    const base = { ...EMPTY_TIKTOK_DRAFT, privacyLevel: "SELF_ONLY" as const, commercial: true };
    expect(tiktokProblem(base, info, 30)).toMatch(/Your brand/);
    expect(tiktokProblem({ ...base, isBrandedContent: true }, info, 30)).toMatch(/can't be private/);
    expect(tiktokProblem({ ...base, isYourBrand: true }, info, 30)).toBeNull();
  });
});

describe("toTikTokOptions", () => {
  it("never sends interactions the creator disabled, or disclosures with the switch off", () => {
    const opts = toTikTokOptions(
      { ...EMPTY_TIKTOK_DRAFT, privacyLevel: "PUBLIC_TO_EVERYONE", allowComments: true, allowDuet: true, isBrandedContent: true },
      info,
    );
    expect(opts).toEqual({
      privacyLevel: "PUBLIC_TO_EVERYONE",
      allowComments: true,
      allowDuet: false,
      allowStitch: false,
      isYourBrand: false,
      isBrandedContent: false,
    });
  });
});

describe("commercialLabel", () => {
  it("matches TikTok's labels", () => {
    expect(commercialLabel({ ...EMPTY_TIKTOK_DRAFT, commercial: true, isYourBrand: true })).toBe("Promotional content");
    expect(commercialLabel({ ...EMPTY_TIKTOK_DRAFT, commercial: true, isYourBrand: true, isBrandedContent: true })).toBe("Paid partnership");
    expect(commercialLabel(EMPTY_TIKTOK_DRAFT)).toBeNull();
  });
});
