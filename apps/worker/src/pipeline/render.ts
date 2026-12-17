import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq, schema, type Db } from "@c4y/db";
import { storageKeys } from "@c4y/shared";
import type { WorkerEnv } from "../env.js";
import { renderArgs, run, thumbnailArgs } from "../ffmpeg.js";
import type { Storage } from "../storage.js";

/** Renders one clip to MP4 + JPG thumbnail and uploads both. */
export async function renderClip(deps: { env: WorkerEnv; db: Db; storage: Storage }, clipId: string) {
  const { env, db, storage } = deps;
  const [row] = await db
    .select({ clip: schema.clip, video: schema.video })
    .from(schema.clip)
    .innerJoin(schema.video, eq(schema.video.id, schema.clip.videoId))
    .where(eq(schema.clip.id, clipId));
  if (!row) throw new Error(`Clip ${clipId} not found`);
  const { clip, video } = row;

  await db.update(schema.clip).set({ status: "rendering", error: null }).where(eq(schema.clip.id, clipId));
  const dir = await mkdtemp(join(tmpdir(), "c4y-render-"));
  try {
    const input = await storage.readUrl(video.sourceKey);
    const out = join(dir, "clip.mp4");
    const thumb = join(dir, "thumb.jpg");
    await run(env.FFMPEG_PATH, renderArgs({ input, output: out, startSec: clip.startSec, endSec: clip.endSec, kind: clip.kind }));
    await run(env.FFMPEG_PATH, thumbnailArgs(out, thumb, Math.min(1, (clip.endSec - clip.startSec) / 2)));

    const outputKey = storageKeys.clip(video.workspaceId, video.id, clip.id);
    const thumbnailKey = storageKeys.thumbnail(video.workspaceId, video.id, clip.id);
    await storage.uploadFile(outputKey, out, "video/mp4");
    await storage.uploadFile(thumbnailKey, thumb, "image/jpeg");
    await db.update(schema.clip).set({ status: "ready", outputKey, thumbnailKey }).where(eq(schema.clip.id, clipId));
  } catch (err) {
    await db
      .update(schema.clip)
      .set({ status: "failed", error: (err as Error).message.slice(0, 1000) })
      .where(eq(schema.clip.id, clipId));
    throw err;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
