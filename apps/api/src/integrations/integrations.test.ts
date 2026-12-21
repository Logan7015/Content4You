import { describe, expect, it } from "vitest";
import type Stripe from "stripe";
import type { Env } from "../env.js";
import { hasPaidAccess, mapStatus, periodEnd, planForPrice, priceForPlan, subscriptionIdForEvent } from "./billing.js";
import { createState, verifyState } from "./oauthState.js";
import { providers, redirectUriFor } from "./providers.js";

const env = {
  WEB_URL: "https://app.example.com",
  BETTER_AUTH_SECRET: "x".repeat(32),
  YOUTUBE_CLIENT_ID: "yt-id",
  YOUTUBE_CLIENT_SECRET: "yt-secret",
  TIKTOK_CLIENT_KEY: "tt-key",
  TIKTOK_CLIENT_SECRET: "tt-secret",
  INSTAGRAM_APP_ID: "ig-id",
  INSTAGRAM_APP_SECRET: "ig-secret",
  INSTAGRAM_GRAPH_VERSION: "v24.0",
  STRIPE_PRICE_STARTER: "price_s",
  STRIPE_PRICE_PRO: "price_p",
  STRIPE_PRICE_AGENCY: "price_a",
  STRIPE_PRICE_AGENCY_PRO: "price_ap",
} as Env;

describe("OAuth state", () => {
  const input = { workspaceId: "ws1", userId: "u1", platform: "youtube" as const };

  it("round-trips", () => {
    const s = createState(input, "secret");
    expect(verifyState(s, "secret")).toMatchObject(input);
  });

  it("rejects tampering, other secrets and expiry", () => {
    const s = createState(input, "secret");
    const [payload, sig] = s.split(".");
    const forged = Buffer.from(JSON.stringify({ ...input, workspaceId: "ws2", exp: Date.now() + 1e6 })).toString("base64url");
    expect(verifyState(`${forged}.${sig}`, "secret")).toBeNull();
    expect(verifyState(`${payload}.${sig}`, "other")).toBeNull();
    expect(verifyState(s, "secret", Date.now() + 16 * 60_000)).toBeNull();
    expect(verifyState("garbage", "secret")).toBeNull();
  });
});

describe("providers", () => {
  it("builds consent URLs with offline access and the right scopes", () => {
    const yt = new URL(providers.youtube.authorizeUrl(env, redirectUriFor(env, "youtube"), "st"));
    expect(yt.searchParams.get("access_type")).toBe("offline");
    expect(yt.searchParams.get("scope")).toContain("youtube.upload");
    expect(yt.searchParams.get("redirect_uri")).toBe("https://app.example.com/api/social-accounts/callback/youtube");

    const tt = new URL(providers.tiktok.authorizeUrl(env, "https://r", "st"));
    expect(tt.searchParams.get("client_key")).toBe("tt-key");
    expect(tt.searchParams.get("scope")).toBe("user.info.basic,video.publish");

    const ig = new URL(providers.instagram.authorizeUrl(env, "https://r", "st"));
    expect(ig.host).toBe("www.instagram.com");
    expect(ig.searchParams.get("scope")).toContain("instagram_business_content_publish");
  });

  it("uses OAUTH_REDIRECT_BASE_URL when set", () => {
    expect(redirectUriFor({ ...env, OAUTH_REDIRECT_BASE_URL: "https://abc.ngrok.app/" }, "tiktok")).toBe(
      "https://abc.ngrok.app/api/social-accounts/callback/tiktok",
    );
  });

  it("reports configuration", () => {
    expect(providers.youtube.isConfigured(env)).toBe(true);
    expect(providers.tiktok.isConfigured({ ...env, TIKTOK_CLIENT_SECRET: undefined })).toBe(false);
  });
});

describe("billing", () => {
  it("maps plans and prices both ways", () => {
    expect(priceForPlan(env, "pro")).toBe("price_p");
    expect(planForPrice(env, "price_a")).toBe("agency");
    expect(planForPrice(env, "price_ap")).toBe("agency_pro");
    expect(planForPrice(env, "price_unknown")).toBeNull();
  });

  it("maps Stripe statuses and access", () => {
    expect(mapStatus("unpaid")).toBe("past_due");
    expect(mapStatus("incomplete_expired")).toBe("canceled");
    expect(mapStatus("paused")).toBe("canceled");
    expect(hasPaidAccess(mapStatus("trialing"))).toBe(true);
    expect(hasPaidAccess(mapStatus("past_due"))).toBe(true);
    expect(hasPaidAccess(mapStatus("canceled"))).toBe(false);
    expect(hasPaidAccess(mapStatus("incomplete"))).toBe(false);
  });

  it("reads the period end from subscription items", () => {
    const sub = { items: { data: [{ current_period_end: 1_800_000_000 }] } } as unknown as Stripe.Subscription;
    expect(periodEnd(sub)?.toISOString()).toBe(new Date(1_800_000_000_000).toISOString());
  });

  it("finds the subscription an event is about", () => {
    const ev = (type: string, object: object) => ({ type, data: { object } }) as unknown as Stripe.Event;
    expect(subscriptionIdForEvent(ev("checkout.session.completed", { mode: "subscription", subscription: "sub_1" }))).toBe("sub_1");
    expect(subscriptionIdForEvent(ev("checkout.session.async_payment_succeeded", { mode: "subscription", subscription: { id: "sub_2" } }))).toBe("sub_2");
    expect(subscriptionIdForEvent(ev("checkout.session.completed", { mode: "payment", subscription: null }))).toBeNull();
    expect(subscriptionIdForEvent(ev("customer.subscription.updated", { id: "sub_3" }))).toBe("sub_3");
    expect(subscriptionIdForEvent(ev("invoice.payment_failed", { parent: { subscription_details: { subscription: "sub_4" } } }))).toBe("sub_4");
    expect(subscriptionIdForEvent(ev("invoice.paid", { parent: null }))).toBeNull();
    expect(subscriptionIdForEvent(ev("charge.refunded", { id: "ch_1" }))).toBeNull();
  });
});
