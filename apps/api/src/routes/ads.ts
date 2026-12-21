/**
 * Business profile and image ads. A business (or an agency's client) fills in
 * its details once; "Generate" queues a batch that the worker turns into
 * finished image ads (apps/worker/src/ads).
 */
import type { FastifyInstance } from "fastify";
import { and, desc, eq, schema } from "@c4y/db";
import { QUEUES, storageKeys } from "@c4y/shared";
import { requireRole, requireUser, type AppContext } from "../context.js";
import { HttpError, notFound, route } from "../lib/http.js";
import { assertCanMakeAds, getUsage } from "../limits.js";
import { parseBusinessProfile, toAd } from "../serializers.js";

const IMAGE_URL_TTL_SEC = 6 * 3600;

/** A profile needs at least a name or a description to write ads from. */
export function profileIsUsable(p: ReturnType<typeof parseBusinessProfile>): boolean {
  return !!p && !!(p.businessName || p.description || p.offers);
}

export function adRoutes(app: FastifyInstance, ctx: AppContext) {
  const { db, storage } = ctx;

  const serialize = async (a: typeof schema.ad.$inferSelect) =>
    toAd(a, a.status === "ready" && a.outputKey ? await storage.presignDownload(a.outputKey, IMAGE_URL_TTL_SEC) : null);

  route(app, "getBusinessProfile", async (_i, req) => {
    const { workspaceId } = await requireUser(ctx, req);
    const [ws] = await db
      .select({ profile: schema.workspace.businessProfile })
      .from(schema.workspace)
      .where(eq(schema.workspace.id, workspaceId));
    const profile = parseBusinessProfile(ws?.profile);
    return { profile, logoUrl: profile?.logoKey ? await storage.presignDownload(profile.logoKey, 24 * 3600) : null };
  });

  route(app, "updateBusinessProfile", async ({ body }, req) => {
    const me = await requireUser(ctx, req);
    requireRole(me, "admin", "edit the business profile");
    if (body.profile.logoKey && !body.profile.logoKey.startsWith(storageKeys.brandAssetPrefix(me.workspaceId))) {
      throw new HttpError(400, "invalid_asset", "That file doesn't belong to this workspace. Upload it again.");
    }
    await db.update(schema.workspace).set({ businessProfile: body.profile }).where(eq(schema.workspace.id, me.workspaceId));
    return { profile: body.profile };
  });

  route(app, "listAds", async (_i, req) => {
    const { workspaceId } = await requireUser(ctx, req);
    const rows = await db
      .select()
      .from(schema.ad)
      .where(eq(schema.ad.workspaceId, workspaceId))
      .orderBy(desc(schema.ad.createdAt), schema.ad.conceptIndex)
      .limit(300);
    return { ads: await Promise.all(rows.map(serialize)) };
  });

  route(app, "generateAds", async ({ body }, req) => {
    const { user, workspaceId } = await requireUser(ctx, req);
    const formats = [...new Set(body.formats)];

    let profile;
    if (body.clientId) {
      const [c] = await db
        .select({ profile: schema.client.businessProfile, archivedAt: schema.client.archivedAt })
        .from(schema.client)
        .where(and(eq(schema.client.id, body.clientId), eq(schema.client.workspaceId, workspaceId)));
      if (!c) throw notFound("Client");
      if (c.archivedAt) throw new HttpError(400, "client_archived", "This client is archived. Restore them to make ads.");
      profile = parseBusinessProfile(c.profile);
    } else {
      const [ws] = await db
        .select({ profile: schema.workspace.businessProfile })
        .from(schema.workspace)
        .where(eq(schema.workspace.id, workspaceId));
      profile = parseBusinessProfile(ws?.profile);
    }
    if (!profileIsUsable(profile)) {
      throw new HttpError(400, "no_profile", "Fill in the business profile first (at least the name and what the business does).");
    }

    assertCanMakeAds(await getUsage(ctx, workspaceId), body.count * formats.length);

    const batchId = crypto.randomUUID();
    const values = [];
    for (let conceptIndex = 0; conceptIndex < body.count; conceptIndex++) {
      for (const format of formats) {
        values.push({
          workspaceId,
          clientId: body.clientId ?? null,
          createdById: user.id,
          batchId,
          conceptIndex,
          format,
          brief: body.brief || null,
        });
      }
    }
    const rows = await db.insert(schema.ad).values(values).returning();
    await ctx.queues.enqueue(QUEUES.generateAds, { batchId }, { jobId: `ads-${batchId}` });
    return { ads: rows.map((r) => toAd(r)) };
  });

  const findAd = async (workspaceId: string, id: string) => {
    const [row] = await db.select().from(schema.ad).where(and(eq(schema.ad.id, id), eq(schema.ad.workspaceId, workspaceId)));
    if (!row) throw notFound("Ad");
    return row;
  };

  route(app, "deleteAd", async ({ params }, req) => {
    const { workspaceId } = await requireUser(ctx, req);
    const row = await findAd(workspaceId, params.id);
    await db.delete(schema.ad).where(eq(schema.ad.id, row.id));
    if (row.outputKey) await storage.delete(row.outputKey).catch(() => undefined);
    return { ok: true as const };
  });

  route(app, "getAdDownload", async ({ params }, req) => {
    const { workspaceId } = await requireUser(ctx, req);
    const row = await findAd(workspaceId, params.id);
    if (row.status !== "ready" || !row.outputKey) throw new HttpError(409, "not_ready", "This ad isn't finished yet");
    const name = `${(row.headline ?? "ad").replace(/[^\w\- ]+/g, "").trim().slice(0, 60) || "ad"}-${row.format}.png`;
    return { url: await storage.presignDownload(row.outputKey, 3600, name) };
  });
}
