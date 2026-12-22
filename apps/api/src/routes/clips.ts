import type { FastifyInstance } from "fastify";
import { and, eq, schema } from "@c4y/db";
import { QUEUES } from "@c4y/shared";
import { requireUser, type AppContext } from "../context.js";
import { HttpError, notFound, route } from "../lib/http.js";
import { requirePlan } from "../limits.js";
import { toClip } from "../serializers.js";

export function clipRoutes(app: FastifyInstance, ctx: AppContext) {
  const findClip = async (workspaceId: string, id: string) => {
    const [row] = await ctx.db
      .select()
      .from(schema.clip)
      .where(and(eq(schema.clip.id, id), eq(schema.clip.workspaceId, workspaceId)));
    if (!row) throw notFound("Clip");
    return row;
  };

  route(app, "updateClip", async ({ params, body }, req) => {
    const { workspaceId } = await requireUser(ctx, req);
    const existing = await findClip(workspaceId, params.id);
    const start = body.startSec ?? existing.startSec;
    const end = body.endSec ?? existing.endSec;
    if (end <= start) throw new HttpError(400, "invalid_range", "endSec must be after startSec");
    // Changing what the video looks like sends an approved (or rejected) clip back to the client.
    const changesVideo =
      (body.startSec !== undefined && body.startSec !== existing.startSec) ||
      (body.endSec !== undefined && body.endSec !== existing.endSec) ||
      (body.captionsEnabled !== undefined && body.captionsEnabled !== existing.captionsEnabled) ||
      (body.captionStyle !== undefined && JSON.stringify(body.captionStyle) !== JSON.stringify(existing.captionStyle));
    const reReview =
      changesVideo && (existing.approvalStatus === "approved" || existing.approvalStatus === "changes_requested")
        ? { approvalStatus: "pending" as const, approvalBy: null, approvalUpdatedAt: new Date() }
        : {};
    const [row] = await ctx.db
      .update(schema.clip)
      .set({ ...body, startSec: start, endSec: end, ...reReview })
      .where(eq(schema.clip.id, existing.id))
      .returning();
    return { clip: toClip(row!) };
  });

  route(app, "renderClip", async ({ params }, req) => {
    const { workspaceId } = await requireUser(ctx, req);
    const existing = await findClip(workspaceId, params.id);
    await requirePlan(ctx, workspaceId);
    const [row] = await ctx.db
      .update(schema.clip)
      .set({ status: "pending", error: null })
      .where(eq(schema.clip.id, existing.id))
      .returning();
    await ctx.queues.enqueue(QUEUES.renderClip, { clipId: existing.id });
    return { clip: toClip(row!) };
  });

  route(app, "getClipDownload", async ({ params }, req) => {
    const { workspaceId } = await requireUser(ctx, req);
    const c = await findClip(workspaceId, params.id);
    if (c.status !== "ready" || !c.outputKey) throw new HttpError(409, "not_ready", "Clip is not rendered yet");
    const safeName = c.title.replace(/[^\w\- ]/g, "").slice(0, 80) || "clip";
    return { url: await ctx.storage.presignDownload(c.outputKey, 3600, `${safeName}.mp4`) };
  });
}
