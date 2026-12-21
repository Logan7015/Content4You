import { eq, schema, type Db } from "@c4y/db";
import type { VideoStatus } from "@c4y/shared";
import type { WorkerEnv } from "../env.js";
import { probe } from "../ffmpeg.js";
import type { Storage } from "../storage.js";
import { loadBrandKit, renderClip } from "./render.js";
import { selectClips } from "./selectClips.js";
import { businessContext } from "../business.js";
import { transcribe } from "./transcribe.js";

type Deps = { env: WorkerEnv; db: Db; storage: Storage; log: (msg: string) => void };

/**
 * Full processing for one uploaded video:
 *   probe -> transcribe (Deepgram) -> select clips (Claude) -> render each
 *   clip (cuts, 9:16 speaker reframe, burned-in captions) -> ready
 */
export async function runVideoPipeline(deps: Deps, videoId: string, opts: { shortClipSec?: number } = {}) {
  const { env, db, storage, log } = deps;
  const setStatus = (status: VideoStatus, extra: Partial<typeof schema.video.$inferInsert> = {}) =>
    db.update(schema.video).set({ status, ...extra }).where(eq(schema.video.id, videoId));

  const [video] = await db.select().from(schema.video).where(eq(schema.video.id, videoId));
  if (!video) throw new Error(`Video ${videoId} not found`);

  try {
    const sourceUrl = await storage.readUrl(video.sourceKey);

    log(`probing ${videoId}`);
    const meta = await probe(env.FFPROBE_PATH, sourceUrl);
    await setStatus("transcribing", { durationSec: meta.durationSec, width: meta.width, height: meta.height, error: null });

    const t = await transcribe(env, sourceUrl, { hasAudio: meta.hasAudio });
    if (t) {
      await db
        .insert(schema.transcript)
        .values({ videoId, language: t.language, segments: t.segments, provider: t.provider })
        .onConflictDoUpdate({
          target: schema.transcript.videoId,
          set: { language: t.language, segments: t.segments, provider: t.provider },
        });
    }

    await setStatus("selecting_clips");
    const candidates = await selectClips({
      shortClipSec: opts.shortClipSec,
      env,
      durationSec: meta.durationSec,
      segments: t?.segments ?? null,
      videoTitle: video.title,
      businessContext: await businessContext(db, video.workspaceId, video.clientId),
      log,
    });
    // An agency client's brand kit sets the caption look of every new clip.
    const kit = video.clientId ? await loadBrandKit(db, video.clientId) : null;
    await db.delete(schema.clip).where(eq(schema.clip.videoId, videoId));
    const clips = candidates.length
      ? await db
          .insert(schema.clip)
          .values(
            candidates.map((c) => ({
              ...c,
              videoId,
              workspaceId: video.workspaceId,
              clientId: video.clientId,
              captionStyle: kit?.captionStyle ?? null,
              // Burned-in captions are the norm on shorts; YouTube long-form uses its own CC.
              captionsEnabled: c.kind === "short",
            })),
          )
          .returning({ id: schema.clip.id })
      : [];

    await setStatus("rendering");
    // Render sequentially; one failed clip doesn't fail the whole video.
    for (const c of clips) {
      await renderClip({ env, db, storage, log }, c.id).catch((e: Error) => log(`clip ${c.id} failed: ${e.message}`));
    }

    await setStatus("ready");
    log(`video ${videoId} ready with ${clips.length} clips`);
  } catch (err) {
    await setStatus("failed", { error: (err as Error).message.slice(0, 1000) });
    throw err;
  }
}
