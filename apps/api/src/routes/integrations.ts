/**
 * Social posting and billing. Owned by the integrations thread.
 *
 * Contract endpoints are registered with `route()`. Two extra routes are not in
 * the contract because the browser never calls them through the typed client:
 *  - GET  /api/social-accounts/callback/:platform  (the platforms redirect the browser here)
 *  - POST /api/billing/webhook                      (Stripe calls this server-to-server, raw body)
 */
import { randomInt } from "node:crypto";
import type { FastifyInstance, FastifyReply } from "fastify";
import type Stripe from "stripe";
import { and, decryptToken, desc, encryptToken, eq, inArray, parseTokenKey, schema } from "@c4y/db";
import { PLATFORMS, QUEUES, extraClients, type Platform } from "@c4y/shared";
import { requireUser, type AppContext } from "../context.js";
import { HttpError, notFound, route } from "../lib/http.js";
import { clipNeedsApproval } from "../approvals.js";
import {
  createStripe,
  hasPaidAccess,
  priceForPlan,
  subscriptionIdForEvent,
  syncExtraClients,
  syncSubscription,
} from "../integrations/billing.js";
import { getUsage, requirePlan } from "../limits.js";
import { createState, verifyState } from "../integrations/oauthState.js";
import { ProviderError } from "../integrations/http.js";
import { providers, redirectUriFor } from "../integrations/providers.js";
import { getCreatorInfo } from "../integrations/tiktok.js";

/** Where the browser lands after connecting an account or finishing checkout. */
const ACCOUNTS_PAGE = "/settings";
const BILLING_PAGE = "/settings";

/** Max caption length each platform accepts (YouTube: description). */
export const CAPTION_LIMITS: Record<Platform, number> = { youtube: 5000, tiktok: 2200, instagram: 2200 };
/** How far ahead a post may be scheduled. */
const MAX_SCHEDULE_AHEAD_MS = 180 * 24 * 3600_000;

const notConfigured = (what: string) =>
  new HttpError(503, "not_configured", `${what} is not set up on this server yet`);

export function integrationRoutes(app: FastifyInstance, ctx: AppContext) {
  const { env, db } = ctx;
  const stripe = createStripe(env);
  const tokenKey = () => {
    try {
      return parseTokenKey(env.TOKEN_ENCRYPTION_KEY);
    } catch {
      throw notConfigured("Token encryption (TOKEN_ENCRYPTION_KEY)");
    }
  };

  const findClient = async (workspaceId: string, clientId: string) => {
    const [c] = await db
      .select({ id: schema.client.id })
      .from(schema.client)
      .where(and(eq(schema.client.id, clientId), eq(schema.client.workspaceId, workspaceId)));
    if (!c) throw notFound("Client");
    return c;
  };

  // ---------- Social accounts ----------

  route(app, "listSocialAccounts", async (_i, req) => {
    const { workspaceId } = await requireUser(ctx, req);
    const rows = await db
      .select()
      .from(schema.socialAccount)
      .where(eq(schema.socialAccount.workspaceId, workspaceId));
    return {
      accounts: rows.map((r) => ({
        id: r.id,
        clientId: r.clientId,
        platform: r.platform,
        displayName: r.displayName,
        connectedAt: r.createdAt.toISOString(),
      })),
    };
  });

  route(app, "connectSocialAccount", async ({ body }, req) => {
    const { workspaceId, user } = await requireUser(ctx, req);
    await requirePlan(ctx, workspaceId);
    const provider = providers[body.platform];
    if (!provider.isConfigured(env)) throw notConfigured(`${provider.label} posting`);
    tokenKey(); // fail before sending the user away if tokens could not be stored
    if (body.clientId) await findClient(workspaceId, body.clientId);
    const state = createState(
      { workspaceId, userId: user.id, platform: body.platform, clientId: body.clientId ?? null },
      env.BETTER_AUTH_SECRET,
    );
    return { authorizeUrl: provider.authorizeUrl(env, redirectUriFor(env, body.platform), state) };
  });

  app.get<{ Params: { platform: string }; Querystring: Record<string, string | undefined> }>(
    "/api/social-accounts/callback/:platform",
    async (req, reply) => {
      const back = (q: Record<string, string>) => redirectToWeb(reply, env.WEB_URL, ACCOUNTS_PAGE, q);
      const platform = req.params.platform as Platform;
      if (!PLATFORMS.includes(platform)) return back({ connect_error: "Unknown platform" });
      const { code, state, error, error_description, error_reason } = req.query;

      if (error) return back({ connect_error: error_description || error_reason || error, platform });
      const parsed = state ? verifyState(state, env.BETTER_AUTH_SECRET) : null;
      if (!parsed || parsed.platform !== platform || !code) {
        return back({ connect_error: "The connect link expired. Please try again.", platform });
      }
      // The browser comes back with the user's session cookie; it must be the same person.
      const me = await requireUser(ctx, req).catch(() => null);
      if (!me) return back({ connect_error: "Please sign in and try again.", platform });
      const { workspaceId, user } = me;
      if (workspaceId !== parsed.workspaceId || user.id !== parsed.userId) {
        return back({ connect_error: "Signed in as a different user. Please try again.", platform });
      }

      try {
        const key = tokenKey();
        const acct = await providers[platform].exchangeCode(env, code, redirectUriFor(env, platform));
        const values = {
          displayName: acct.displayName,
          accessTokenEnc: encryptToken(acct.accessToken, key),
          refreshTokenEnc: acct.refreshToken ? encryptToken(acct.refreshToken, key) : null,
          tokenExpiresAt: acct.expiresAt,
          scopes: acct.scopes,
        };
        await db
          .insert(schema.socialAccount)
          .values({ workspaceId, platform, externalId: acct.externalId, clientId: parsed.clientId ?? null, ...values })
          .onConflictDoUpdate({
            target: [schema.socialAccount.workspaceId, schema.socialAccount.platform, schema.socialAccount.externalId],
            // Reconnecting from a client's page moves the account to that client.
            set: { ...values, ...(parsed.clientId ? { clientId: parsed.clientId } : {}) },
          });
        return back({ connected: platform });
      } catch (err) {
        req.log.warn({ err, platform }, "social connect failed");
        return back({ connect_error: (err as Error).message.slice(0, 300), platform });
      }
    },
  );

  route(app, "disconnectSocialAccount", async ({ params }, req) => {
    const { workspaceId } = await requireUser(ctx, req);
    const [row] = await db
      .delete(schema.socialAccount)
      .where(and(eq(schema.socialAccount.id, params.id), eq(schema.socialAccount.workspaceId, workspaceId)))
      .returning();
    if (!row) throw notFound("Social account");
    // Best effort: tell the platform to drop our access too.
    const revoke = providers[row.platform].revoke;
    if (revoke && env.TOKEN_ENCRYPTION_KEY) {
      try {
        await revoke(env, decryptToken(row.accessTokenEnc, parseTokenKey(env.TOKEN_ENCRYPTION_KEY)));
      } catch (err) {
        req.log.warn({ err }, "token revoke failed");
      }
    }
    return { ok: true as const };
  });

  route(app, "updateSocialAccount", async ({ params, body }, req) => {
    const { workspaceId } = await requireUser(ctx, req);
    if (body.clientId) await findClient(workspaceId, body.clientId);
    const [row] = await db
      .update(schema.socialAccount)
      .set({ clientId: body.clientId })
      .where(and(eq(schema.socialAccount.id, params.id), eq(schema.socialAccount.workspaceId, workspaceId)))
      .returning();
    if (!row) throw notFound("Social account");
    return {
      account: { id: row.id, clientId: row.clientId, platform: row.platform, displayName: row.displayName, connectedAt: row.createdAt.toISOString() },
    };
  });

  route(app, "getTikTokCreatorInfo", async ({ params }, req) => {
    const { workspaceId } = await requireUser(ctx, req);
    const [account] = await db
      .select()
      .from(schema.socialAccount)
      .where(and(eq(schema.socialAccount.id, params.id), eq(schema.socialAccount.workspaceId, workspaceId)));
    if (!account) throw notFound("Social account");
    if (account.platform !== "tiktok") throw new HttpError(400, "wrong_platform", "This is not a TikTok account");
    tokenKey();
    try {
      return await getCreatorInfo(db, env, account);
    } catch (err) {
      if (err instanceof ProviderError) throw new HttpError(502, "tiktok_error", err.message);
      throw err;
    }
  });

  // ---------- Posts ----------

  route(app, "listPosts", async (_i, req) => {
    const { workspaceId } = await requireUser(ctx, req);
    const rows = await db
      .select({ post: schema.scheduledPost, platform: schema.socialAccount.platform })
      .from(schema.scheduledPost)
      .innerJoin(schema.socialAccount, eq(schema.socialAccount.id, schema.scheduledPost.socialAccountId))
      .where(eq(schema.scheduledPost.workspaceId, workspaceId))
      .orderBy(desc(schema.scheduledPost.scheduledFor))
      .limit(200);
    return { posts: rows.map(({ post, platform }) => serializePost(post, platform)) };
  });

  route(app, "schedulePost", async ({ body }, req) => {
    const { workspaceId } = await requireUser(ctx, req);
    await requirePlan(ctx, workspaceId);
    const [clip] = await db
      .select()
      .from(schema.clip)
      .where(and(eq(schema.clip.id, body.clipId), eq(schema.clip.workspaceId, workspaceId)));
    if (!clip) throw notFound("Clip");
    const [account] = await db
      .select()
      .from(schema.socialAccount)
      .where(and(eq(schema.socialAccount.id, body.socialAccountId), eq(schema.socialAccount.workspaceId, workspaceId)));
    if (!account) throw notFound("Social account");

    if (clip.status !== "ready" || !clip.outputKey) {
      throw new HttpError(409, "clip_not_ready", "This clip has not finished rendering yet");
    }
    if (clip.clientId && account.clientId && clip.clientId !== account.clientId) {
      throw new HttpError(400, "wrong_client", "This account posts for a different client than the clip");
    }
    if (clip.kind === "long" && account.platform !== "youtube") {
      throw new HttpError(400, "wrong_format", "Long-form edits can only be posted to YouTube");
    }
    if (body.tiktok && account.platform !== "tiktok") {
      throw new HttpError(400, "invalid_request", "TikTok settings can only be used with a TikTok account");
    }
    if (body.tiktok?.isBrandedContent && body.tiktok.privacyLevel === "SELF_ONLY") {
      throw new HttpError(400, "invalid_request", "Branded content cannot be posted as private (only me)");
    }
    const limit = CAPTION_LIMITS[account.platform];
    if (body.caption.length > limit) {
      throw new HttpError(400, "caption_too_long", `Captions on ${account.platform} can be at most ${limit} characters`);
    }

    const now = Date.now();
    let when = now;
    if (body.scheduledFor) {
      when = Date.parse(body.scheduledFor);
      if (Number.isNaN(when)) throw new HttpError(400, "invalid_request", "scheduledFor must be an ISO-8601 date");
      if (when - now > MAX_SCHEDULE_AHEAD_MS) {
        throw new HttpError(400, "too_far_ahead", "Posts can be scheduled at most 180 days ahead");
      }
      when = Math.max(when, now); // a time in the past means "now"
    }

    // Held until the client approves the clip; approving queues it (see approvals.ts).
    const held = await clipNeedsApproval(ctx, clip);
    const [post] = await db
      .insert(schema.scheduledPost)
      .values({
        workspaceId,
        clipId: clip.id,
        socialAccountId: account.id,
        caption: body.caption,
        tiktokOptions: body.tiktok ?? null,
        scheduledFor: new Date(when),
        status: held ? "awaiting_approval" : "scheduled",
      })
      .returning();
    if (!held) await ctx.queues.enqueue(QUEUES.publishPost, { postId: post!.id }, { delayMs: when - now, jobId: post!.id });
    return { post: serializePost(post!, account.platform) };
  });

  route(app, "cancelPost", async ({ params }, req) => {
    const { workspaceId } = await requireUser(ctx, req);
    const where = and(eq(schema.scheduledPost.id, params.id), eq(schema.scheduledPost.workspaceId, workspaceId));
    // Only posts that have not started publishing can be cancelled. The worker skips cancelled posts.
    const [cancelled] = await db
      .update(schema.scheduledPost)
      .set({ status: "cancelled" })
      .where(and(where, inArray(schema.scheduledPost.status, ["scheduled", "awaiting_approval"])))
      .returning({ id: schema.scheduledPost.id });
    if (cancelled) return { ok: true as const };
    const [existing] = await db.select({ status: schema.scheduledPost.status }).from(schema.scheduledPost).where(where);
    if (!existing) throw notFound("Post");
    if (existing.status === "cancelled") return { ok: true as const };
    throw new HttpError(409, "post_not_cancellable", `This post is already ${existing.status}`);
  });

  // ---------- Billing ----------

  route(app, "createCheckoutSession", async ({ body }, req) => {
    const { workspaceId, user, role } = await requireUser(ctx, req);
    if (role === "member") throw new HttpError(403, "forbidden", "Only workspace owners and admins can manage billing");
    if (!stripe) throw notConfigured("Billing");
    const price = priceForPlan(env, body.plan);
    if (!price) throw notConfigured(`The ${body.plan} plan`);

    const [existing] = await db
      .select()
      .from(schema.subscription)
      .where(eq(schema.subscription.workspaceId, workspaceId));
    if (existing?.stripeSubscriptionId && hasPaidAccess(existing.status)) {
      throw new HttpError(409, "already_subscribed", "You already have a subscription. Change plans in the billing portal.");
    }

    let customerId = existing?.stripeCustomerId;
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: user.email,
        name: user.name || undefined,
        metadata: { workspaceId },
      });
      customerId = customer.id;
      await db
        .insert(schema.subscription)
        .values({ workspaceId, stripeCustomerId: customerId, plan: body.plan, status: "incomplete" })
        .onConflictDoNothing({ target: schema.subscription.workspaceId });
      // A concurrent request may have won the insert; use whichever customer was stored.
      const [row] = await db
        .select({ c: schema.subscription.stripeCustomerId })
        .from(schema.subscription)
        .where(eq(schema.subscription.workspaceId, workspaceId));
      customerId = row?.c ?? customerId;
    }

    // Agency: clients over the included number are billed per client from day one.
    const lineItems: { price: string; quantity: number }[] = [{ price, quantity: 1 }];
    // Counted against the plan being bought: the workspace has no plan yet at this point.
    if (env.STRIPE_PRICE_AGENCY_EXTRA_CLIENT) {
      const extra = extraClients(body.plan, (await getUsage(ctx, workspaceId)).clients);
      if (extra > 0) lineItems.push({ price: env.STRIPE_PRICE_AGENCY_EXTRA_CLIENT, quantity: extra });
    }

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      client_reference_id: workspaceId,
      line_items: lineItems,
      allow_promotion_codes: true,
      // Agencies need their VAT/tax number and company name on invoices.
      tax_id_collection: { enabled: true },
      billing_address_collection: env.STRIPE_AUTOMATIC_TAX ? "required" : "auto",
      customer_update: { name: "auto", address: "auto" },
      ...(env.STRIPE_AUTOMATIC_TAX ? { automatic_tax: { enabled: true } } : {}),
      // Tags sessions so this flow can be told apart in the Dashboard.
      integration_identifier: `c4y-subscribe-${randomLetters(8)}`,
      metadata: { workspaceId },
      subscription_data: {
        metadata: { workspaceId },
        ...(env.STRIPE_TRIAL_DAYS > 0 ? { trial_period_days: env.STRIPE_TRIAL_DAYS } : {}),
      },
      success_url: `${env.WEB_URL}${BILLING_PAGE}?billing=success`,
      cancel_url: `${env.WEB_URL}${BILLING_PAGE}?billing=cancelled`,
    });
    if (!session.url) throw new HttpError(502, "stripe_error", "Stripe did not return a checkout URL");
    return { url: session.url };
  });

  route(app, "createBillingPortalSession", async (_i, req) => {
    const { workspaceId, role } = await requireUser(ctx, req);
    if (role === "member") throw new HttpError(403, "forbidden", "Only workspace owners and admins can manage billing");
    if (!stripe) throw notConfigured("Billing");
    const [sub] = await db
      .select({ customerId: schema.subscription.stripeCustomerId })
      .from(schema.subscription)
      .where(eq(schema.subscription.workspaceId, workspaceId));
    if (!sub) throw new HttpError(404, "no_subscription", "Choose a plan first");
    const session = await stripe.billingPortal.sessions.create({
      customer: sub.customerId,
      return_url: `${env.WEB_URL}${BILLING_PAGE}`,
      ...(env.STRIPE_PORTAL_CONFIGURATION ? { configuration: env.STRIPE_PORTAL_CONFIGURATION } : {}),
    });
    return { url: session.url };
  });

  // Stripe webhook. Needs the raw body for signature checks, so it gets its own JSON parser.
  app.register(async (scope) => {
    scope.removeContentTypeParser("application/json");
    scope.addContentTypeParser("application/json", { parseAs: "buffer" }, (_req, body, done) => done(null, body));
    scope.post("/api/billing/webhook", async (req, reply) => {
      if (!stripe || !env.STRIPE_WEBHOOK_SECRET) throw notConfigured("Billing webhook");
      const sig = req.headers["stripe-signature"];
      let event: Stripe.Event;
      try {
        event = stripe.webhooks.constructEvent(req.body as Buffer, String(sig ?? ""), env.STRIPE_WEBHOOK_SECRET);
      } catch {
        throw new HttpError(400, "bad_signature", "Invalid Stripe signature");
      }
      await handleStripeEvent(event);
      return reply.send({ received: true });
    });
  });

  async function handleStripeEvent(event: Stripe.Event) {
    if (!stripe) return;
    switch (event.type) {
      case "charge.dispute.created":
      case "charge.refunded":
      case "radar.early_fraud_warning.created":
        return logMoneyAtRisk(stripe, event);
    }
    const subscriptionId = subscriptionIdForEvent(event);
    if (!subscriptionId) return;
    // Always re-read: events can arrive out of order or be retried.
    const sub = await stripe.subscriptions.retrieve(subscriptionId);
    const workspaceId = await syncSubscription(db, env, sub);
    if (!workspaceId) app.log.warn({ subscriptionId }, "Stripe subscription with no matching workspace");
    // After a plan change (e.g. leaving Agency), add or drop the extra-client item to match.
    else await syncExtraClients(db, env, stripe, workspaceId).catch((err) => app.log.error({ err }, "extra client sync failed"));
  }

  /**
   * Disputes, refunds and early fraud warnings. Nothing is refunded or cancelled
   * automatically; the event is logged with the workspace so the owner can act in
   * the Stripe Dashboard. Resolved through charge -> customer -> our subscription row.
   */
  async function logMoneyAtRisk(stripe: Stripe, event: Stripe.Event) {
    const obj = event.data.object as { charge?: string | Stripe.Charge; object: string; id: string };
    const charge =
      obj.object === "charge"
        ? (obj as unknown as Stripe.Charge)
        : typeof obj.charge === "string"
          ? await stripe.charges.retrieve(obj.charge)
          : obj.charge;
    const customerId = typeof charge?.customer === "string" ? charge.customer : charge?.customer?.id;
    const [row] = customerId
      ? await db
          .select({ workspaceId: schema.subscription.workspaceId, subscriptionId: schema.subscription.stripeSubscriptionId })
          .from(schema.subscription)
          .where(eq(schema.subscription.stripeCustomerId, customerId))
      : [];
    const log = event.type === "charge.refunded" ? app.log.info.bind(app.log) : app.log.error.bind(app.log);
    log(
      { stripeEvent: event.type, objectId: obj.id, chargeId: charge?.id, customerId, ...row },
      event.type === "charge.refunded"
        ? "Stripe refund recorded"
        : "Stripe payment at risk: review in the Stripe Dashboard (consider refunding and cancelling on a fraud warning)",
    );
  }
}

const LETTERS = "abcdefghijklmnopqrstuvwxyz";
const randomLetters = (n: number) => Array.from({ length: n }, () => LETTERS[randomInt(LETTERS.length)]).join("");

function serializePost(post: typeof schema.scheduledPost.$inferSelect, platform: Platform) {
  return {
    id: post.id,
    clipId: post.clipId,
    socialAccountId: post.socialAccountId,
    platform,
    status: post.status,
    caption: post.caption,
    scheduledFor: post.scheduledFor.toISOString(),
    publishedUrl: post.publishedUrl,
    error: post.error,
    tiktok: post.tiktokOptions ?? null,
  };
}

function redirectToWeb(reply: FastifyReply, webUrl: string, path: string, query: Record<string, string>) {
  const url = new URL(path, webUrl);
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
  return reply.redirect(url.toString(), 302);
}
