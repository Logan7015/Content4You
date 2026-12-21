import { and, eq, inArray, schema, type Db } from "@c4y/db";
import type { WorkerEnv } from "../env.js";
import type { Storage } from "../storage.js";
import { loadBrandKit, renderClip } from "./render.js";
import { selectClips, type ClipCandidate } from "./selectClips.js";
import { businessContext } from "../business.js";
import type { Range } from "./timeline.js";

type Deps = { env: WorkerEnv; db: Db; storage: Storage; log: (msg: string) => void };

/**
 * Re-picks a processed video's shorts at a new target length and renders
 * them. Reuses the stored transcript (no new transcription cost), keeps the
 * long edits, and keeps any short that is scheduled or already posted, since
 * deleting it would delete its posts too.
 */
export async function regenerateShorts(deps: Deps, videoId: string, shortClipSec: number) {
  const { env, db, storage, log } = deps;
  const [video] = await db.select().from(schema.video).where(eq(schema.video.id, videoId));
  if (!video) throw new Error(`Video ${videoId} not found`);
  const setVideo = (set: Partial<typeof schema.video.$inferInsert>) =>
    db.update(schema.video).set(set).where(eq(schema.video.id, videoId));

  try {
    const [transcript] = await db.select().from(schema.transcript).where(eq(schema.transcript.videoId, videoId));
    const candidates = await selectClips({
      env,
      durationSec: video.durationSec ?? 0,
      segments: transcript?.segments ?? null,
      videoTitle: video.title,
      businessContext: await businessContext(db, video.workspaceId, video.clientId),
      log,
      shortClipSec,
    });

    const oldShorts = await db
      .select()
      .from(schema.clip)
      .where(and(eq(schema.clip.videoId, videoId), eq(schema.clip.kind, "short")));
    const posted = oldShorts.length
      ? await db
          .selectDistinct({ clipId: schema.scheduledPost.clipId })
          .from(schema.scheduledPost)
          .where(inArray(schema.scheduledPost.clipId, oldShorts.map((c) => c.id)))
      : [];
    const keepIds = new Set(posted.map((p) => p.clipId));
    const kept = oldShorts.filter((c) => keepIds.has(c.id));
    const fresh = pickNewShorts(candidates, kept);
    // Keep the caption look the user (or their brand kit) set on this video's shorts.
    const captionStyle =
      oldShorts.find((c) => c.captionStyle)?.captionStyle ??
      (video.clientId ? ((await loadBrandKit(db, video.clientId))?.captionStyle ?? null) : null);

    const toDelete = oldShorts.filter((c) => !keepIds.has(c.id)).map((c) => c.id);
    if (toDelete.length) await db.delete(schema.clip).where(inArray(schema.clip.id, toDelete));
    const inserted = fresh.length
      ? await db
          .insert(schema.clip)
          .values(fresh.map((c) => ({ ...c, videoId, workspaceId: video.workspaceId, clientId: video.clientId, captionsEnabled: true, captionStyle })))
          .returning({ id: schema.clip.id })
      : [];

    await setVideo({ status: "rendering" });
    for (const c of inserted) {
      await renderClip({ env, db, storage, log }, c.id).catch((e: Error) => log(`clip ${c.id} failed: ${e.message}`));
    }
    await setVideo({ status: "ready", error: null });
    log(`video ${videoId}: ${inserted.length} new shorts at ~${shortClipSec}s, kept ${kept.length} posted`);
  } catch (err) {
    // The video itself is still fine; put it back to ready and say what went wrong.
    await setVideo({ status: "ready", error: `Regenerating shorts failed: ${(err as Error).message}`.slice(0, 1000) });
    throw err;
  }
}

/** New shorts from a selection, minus any that mostly overlap a short being kept. Pure, unit-tested. */
export function pickNewShorts(candidates: ClipCandidate[], kept: Range[]): ClipCandidate[] {
  const overlap = (a: Range, b: Range) => Math.max(0, Math.min(a.endSec, b.endSec) - Math.max(a.startSec, b.startSec));
  return candidates
    .filter((c) => c.kind === "short")
    .filter((c) => !kept.some((k) => overlap(c, k) > 0.5 * Math.min(c.endSec - c.startSec, k.endSec - k.startSec)));
}
