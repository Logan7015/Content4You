import type { FastifyInstance } from "fastify";
import { and, asc, desc, eq, schema } from "@c4y/db";
import { QUEUES, storageKeys } from "@c4y/shared";
import { findVideo, requireUser, type AppContext } from "../context.js";
import { HttpError, notFound, route } from "../lib/http.js";
import { assertCanUpload, getUsage, requirePlan } from "../limits.js";
import { toClip, toVideo } from "../serializers.js";

const MAX_UPLOAD_BYTES = 5 * 1024 ** 3; // 5 GB, single presigned PUT limit

export function videoRoutes(app: FastifyInstance, ctx: AppContext) {
  route(app, "createUpload", async ({ body }, req) => {
    const { user, workspaceId } = await requireUser(ctx, req);
    if (body.sizeBytes > MAX_UPLOAD_BYTES) throw new HttpError(413, "too_large", "Videos must be under 5 GB");
    assertCanUpload(await getUsage(ctx, workspaceId));
    if (body.clientId) {
      const [c] = await ctx.db
        .select({ archivedAt: schema.client.archivedAt })
        .from(schema.client)
        .where(and(eq(schema.client.id, body.clientId), eq(schema.client.workspaceId, workspaceId)));
      if (!c) throw notFound("Client");
      if (c.archivedAt) throw new HttpError(400, "client_archived", "This client is archived. Restore them to upload.");
    }

    const id = crypto.randomUUID();
    const sourceKey = storageKeys.source(workspaceId, id, body.filename);
    const [row] = await ctx.db
      .insert(schema.video)
      .values({
        id,
        workspaceId,
        uploadedById: user.id,
        clientId: body.clientId ?? null,
        title: body.title ?? body.filename.replace(/\.[^.]+$/, ""),
        sourceKey,
        contentType: body.contentType,
        sizeBytes: body.sizeBytes,
      })
      .returning();
    const uploadUrl = await ctx.storage.presignUpload(sourceKey, body.contentType);
    return { video: toVideo(row!), uploadUrl };
  });

  route(app, "completeUpload", async ({ params, body }, req) => {
    const { workspaceId } = await requireUser(ctx, req);
    const v = await findVideo(ctx, workspaceId, params.id);
    if (!v) throw notFound("Video");
    if (v.status !== "awaiting_upload") return { video: toVideo(v) };
    await requirePlan(ctx, workspaceId);

    const [row] = await ctx.db
      .update(schema.video)
      .set({ status: "uploaded" })
      .where(eq(schema.video.id, v.id))
      .returning();
    await ctx.queues.enqueue(
      QUEUES.videoPipeline,
      { videoId: v.id, shortClipSec: body?.shortClipSec },
      { jobId: `pipeline-${v.id}` },
    );
    return { video: toVideo(row!) };
  });

  route(app, "regenerateShorts", async ({ params, body }, req) => {
    const { workspaceId } = await requireUser(ctx, req);
    const v = await findVideo(ctx, workspaceId, params.id);
    if (!v) throw notFound("Video");
    await requirePlan(ctx, workspaceId);
    if (v.status !== "ready") throw new HttpError(409, "not_ready", "Wait until the video has finished processing");

    // Flip the status first so a double click can't queue two runs.
    const [row] = await ctx.db
      .update(schema.video)
      .set({ status: "selecting_clips", error: null })
      .where(and(eq(schema.video.id, v.id), eq(schema.video.status, "ready")))
      .returning();
    if (!row) throw new HttpError(409, "not_ready", "This video is already being processed");
    await ctx.queues.enqueue(
      QUEUES.regenerateShorts,
      { videoId: v.id, shortClipSec: body.shortClipSec },
      { jobId: `shorts-${v.id}-${Date.now()}` },
    );
    return { video: toVideo(row) };
  });

  route(app, "listVideos", async (_input, req) => {
    const { workspaceId } = await requireUser(ctx, req);
    const rows = await ctx.db
      .select()
      .from(schema.video)
      .where(eq(schema.video.workspaceId, workspaceId))
      .orderBy(desc(schema.video.createdAt))
      .limit(300);
    return { videos: rows.map(toVideo) };
  });

  route(app, "getVideo", async ({ params }, req) => {
    const { workspaceId } = await requireUser(ctx, req);
    const v = await findVideo(ctx, workspaceId, params.id);
    if (!v) throw notFound("Video");
    const clips = await ctx.db
      .select()
      .from(schema.clip)
      .where(eq(schema.clip.videoId, v.id))
      .orderBy(asc(schema.clip.kind), desc(schema.clip.score));
    const withThumbs = await Promise.all(
      clips.map(async (c) => toClip(c, c.thumbnailKey ? await ctx.storage.presignDownload(c.thumbnailKey) : null)),
    );
    const sourceUrl = v.status === "awaiting_upload" ? null : await ctx.storage.presignDownload(v.sourceKey);
    return { video: toVideo(v), clips: withThumbs, sourceUrl };
  });

  route(app, "deleteVideo", async ({ params }, req) => {
    const { workspaceId } = await requireUser(ctx, req);
    const v = await findVideo(ctx, workspaceId, params.id);
    if (!v) throw notFound("Video");
    // TODO(backend): also delete rendered clip files, or add a storage lifecycle rule.
    await ctx.storage.delete(v.sourceKey).catch(() => undefined);
    await ctx.db.delete(schema.video).where(and(eq(schema.video.id, v.id), eq(schema.video.workspaceId, workspaceId)));
    return { ok: true as const };
  });

  route(app, "getTranscript", async ({ params }, req) => {
    const { workspaceId } = await requireUser(ctx, req);
    const v = await findVideo(ctx, workspaceId, params.id);
    if (!v) throw notFound("Video");
    const [t] = await ctx.db.select().from(schema.transcript).where(eq(schema.transcript.videoId, v.id));
    if (!t) throw notFound("Transcript");
    return { language: t.language, segments: t.segments };
  });
}
