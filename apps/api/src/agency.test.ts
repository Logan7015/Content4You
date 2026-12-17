import { describe, expect, it } from "vitest";
import { appOrigin, normalizeHost } from "./branding.js";
import type { Env } from "./env.js";
import { createLinkToken, domainVerificationValue, verifyLinkToken } from "./lib/signedLinks.js";
import { billingPeriod } from "./limits.js";

const SECRET = "test-secret-test-secret-test-secret";

describe("signed link tokens", () => {
  it("round-trips id and version", () => {
    const t = createLinkToken("review", "client_123", 4, SECRET);
    expect(verifyLinkToken("review", t, SECRET)).toEqual({ id: "client_123", version: 4 });
  });

  it("rejects tampering, the wrong purpose and the wrong secret", () => {
    const t = createLinkToken("invite", "inv_1", 0, SECRET);
    const [id, , sig] = t.split(".");
    expect(verifyLinkToken("invite", `${id}.1.${sig}`, SECRET)).toBeNull();
    expect(verifyLinkToken("invite", `other.0.${sig}`, SECRET)).toBeNull();
    expect(verifyLinkToken("review", t, SECRET)).toBeNull();
    expect(verifyLinkToken("invite", t, `${SECRET}x`)).toBeNull();
    expect(verifyLinkToken("invite", "garbage", SECRET)).toBeNull();
  });

  it("gives each workspace its own stable domain verification value", () => {
    const a = domainVerificationValue("ws_a", SECRET);
    expect(a).toMatch(/^c4y-verify=[0-9a-f]{32}$/);
    expect(domainVerificationValue("ws_a", SECRET)).toBe(a);
    expect(domainVerificationValue("ws_b", SECRET)).not.toBe(a);
  });
});

describe("billingPeriod", () => {
  const now = new Date("2026-12-17T10:00:00Z");

  it("uses the calendar month without a paid subscription", () => {
    const p = billingPeriod(null, now);
    expect(p.start.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(p.end.toISOString()).toBe("2027-01-01T00:00:00.000Z");
  });

  it("follows the Stripe period for an active subscription", () => {
    const end = new Date("2027-01-05T00:00:00Z");
    const p = billingPeriod({ status: "active", currentPeriodEnd: end }, now);
    expect(p.start.toISOString()).toBe("2026-12-05T00:00:00.000Z");
    expect(p.end).toEqual(end);
  });

  it("falls back to the calendar month for a cancelled subscription", () => {
    const p = billingPeriod({ status: "canceled", currentPeriodEnd: new Date("2027-01-05T00:00:00Z") }, now);
    expect(p.start.toISOString()).toBe("2026-12-01T00:00:00.000Z");
  });
});

describe("white-label hosts", () => {
  it("normalizes hosts", () => {
    expect(normalizeHost(" Clips.Agency.com:443 ")).toBe("clips.agency.com");
    expect(normalizeHost("clips.agency.com.")).toBe("clips.agency.com");
  });

  it("only links to a verified custom domain on the agency plan", () => {
    const env = { WEB_URL: "https://app.example.com/" } as Env;
    const verified = new Date();
    expect(appOrigin(env, { plan: "agency_pro", customDomain: "clips.agency.com", customDomainVerifiedAt: verified })).toBe("https://clips.agency.com");
    expect(appOrigin(env, { plan: "agency_pro", customDomain: "clips.agency.com", customDomainVerifiedAt: null })).toBe("https://app.example.com");
    expect(appOrigin(env, { plan: "agency", customDomain: "clips.agency.com", customDomainVerifiedAt: verified })).toBe("https://app.example.com");
    expect(appOrigin(env, { plan: "pro", customDomain: "clips.agency.com", customDomainVerifiedAt: verified })).toBe("https://app.example.com");
  });
});
