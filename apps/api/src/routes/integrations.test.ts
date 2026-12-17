import Fastify from "fastify";
import Stripe from "stripe";
import { describe, expect, it } from "vitest";
import type { AppContext } from "../context.js";
import type { Env } from "../env.js";
import { HttpError } from "../lib/http.js";
import { integrationRoutes } from "./integrations.js";

const WEBHOOK_SECRET = "whsec_test";

async function buildApp() {
  const env = {
    NODE_ENV: "test",
    WEB_URL: "https://app.example.com",
    BETTER_AUTH_SECRET: "x".repeat(32),
    STRIPE_SECRET_KEY: "sk_test_123",
    STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
    STRIPE_TRIAL_DAYS: 0,
    INSTAGRAM_GRAPH_VERSION: "v24.0",
  } as Env;
  const app = Fastify();
  app.setErrorHandler((err, _req, reply) =>
    err instanceof HttpError
      ? reply.status(err.status).send({ error: { code: err.code } })
      : reply.status(500).send({ error: { code: "internal" } }),
  );
  integrationRoutes(app, { env } as AppContext);
  await app.ready();
  return app;
}

describe("Stripe webhook", () => {
  const payload = JSON.stringify({ id: "evt_1", object: "event", type: "invoice.paid", data: { object: {} } });

  it("accepts correctly signed events using the raw body", async () => {
    const app = await buildApp();
    const header = Stripe.webhooks.generateTestHeaderString({ payload, secret: WEBHOOK_SECRET });
    const res = await app.inject({
      method: "POST",
      url: "/api/billing/webhook",
      headers: { "content-type": "application/json", "stripe-signature": header },
      payload,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ received: true });
  });

  it("rejects bad signatures", async () => {
    const app = await buildApp();
    const res = await app.inject({
      method: "POST",
      url: "/api/billing/webhook",
      headers: { "content-type": "application/json", "stripe-signature": "t=1,v1=bad" },
      payload,
    });
    expect(res.statusCode).toBe(400);
  });
});

describe("OAuth callback", () => {
  it("sends the browser back with an error for a forged state", async () => {
    const app = await buildApp();
    const res = await app.inject({ method: "GET", url: "/api/social-accounts/callback/youtube?code=abc&state=forged.sig" });
    expect(res.statusCode).toBe(302);
    const loc = new URL(res.headers.location as string);
    expect(loc.origin).toBe("https://app.example.com");
    expect(loc.searchParams.get("connect_error")).toMatch(/expired/);
  });

  it("passes through a denied consent", async () => {
    const app = await buildApp();
    const res = await app.inject({ method: "GET", url: "/api/social-accounts/callback/tiktok?error=access_denied" });
    expect(new URL(res.headers.location as string).searchParams.get("connect_error")).toBe("access_denied");
  });
});
