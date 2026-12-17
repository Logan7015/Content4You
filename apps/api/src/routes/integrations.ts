/**
 * Social posting and billing. Owned by the integrations thread.
 * Every endpoint is wired to the contract; the list endpoints work, the rest
 * return 501 until implemented.
 */
import type { FastifyInstance } from "fastify";
import { desc, eq, schema } from "@c4y/db";
import { requireUser, type AppContext } from "../context.js";
import { notImplemented, route } from "../lib/http.js";

export function integrationRoutes(app: FastifyInstance, ctx: AppContext) {
  route(app, "listSocialAccounts", async (_i, req) => {
    const { workspaceId } = await requireUser(ctx, req);
    const rows = await ctx.db
      .select()
      .from(schema.socialAccount)
      .where(eq(schema.socialAccount.workspaceId, workspaceId));
    return {
      accounts: rows.map((r) => ({
        id: r.id,
        platform: r.platform,
        displayName: r.displayName,
        connectedAt: r.createdAt.toISOString(),
      })),
    };
  });

  route(app, "listPosts", async (_i, req) => {
    const { workspaceId } = await requireUser(ctx, req);
    const rows = await ctx.db
      .select({ post: schema.scheduledPost, platform: schema.socialAccount.platform })
      .from(schema.scheduledPost)
      .innerJoin(schema.socialAccount, eq(schema.socialAccount.id, schema.scheduledPost.socialAccountId))
      .where(eq(schema.scheduledPost.workspaceId, workspaceId))
      .orderBy(desc(schema.scheduledPost.scheduledFor))
      .limit(200);
    return {
      posts: rows.map(({ post, platform }) => ({
        id: post.id,
        clipId: post.clipId,
        socialAccountId: post.socialAccountId,
        platform,
        status: post.status,
        caption: post.caption,
        scheduledFor: post.scheduledFor.toISOString(),
        publishedUrl: post.publishedUrl,
        error: post.error,
      })),
    };
  });

  // TODO(integrations): OAuth flow per platform; store tokens encrypted with TOKEN_ENCRYPTION_KEY.
  route(app, "connectSocialAccount", async (_i, req) => {
    await requireUser(ctx, req);
    throw notImplemented("Connecting social accounts");
  });
  route(app, "disconnectSocialAccount", async (_i, req) => {
    await requireUser(ctx, req);
    throw notImplemented("Disconnecting social accounts");
  });
  // TODO(integrations): insert scheduled_post, enqueue QUEUES.publishPost with a delay.
  route(app, "schedulePost", async (_i, req) => {
    await requireUser(ctx, req);
    throw notImplemented("Scheduling posts");
  });
  route(app, "cancelPost", async (_i, req) => {
    await requireUser(ctx, req);
    throw notImplemented("Cancelling posts");
  });
  // TODO(integrations): Stripe Checkout + Billing Portal + webhook at /api/billing/webhook.
  route(app, "createCheckoutSession", async (_i, req) => {
    await requireUser(ctx, req);
    throw notImplemented("Billing checkout");
  });
  route(app, "createBillingPortalSession", async (_i, req) => {
    await requireUser(ctx, req);
    throw notImplemented("Billing portal");
  });
}
