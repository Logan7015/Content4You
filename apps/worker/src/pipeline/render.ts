import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { eq, schema, type Db } from "@c4y/db";
import { brandKitSchema, storageKeys, type BrandKit } from "@c4y/shared";
import type { WorkerEnv } from "../env.js";
import { probe, renderArgs, run, thumbnailArgs, type RenderPlan } from "../ffmpeg.js";
import type { Storage } from "../storage.js";
import { buildAss } from "./captions.js";
import { analyzeReframe, cropCenterExpr, isReframe, reframeCovers, type Reframe } from "./reframe.js";
import { mapWordsToOutput, normalizeRanges, totalDuration, type Range, type TimedWord } from "./timeline.js";

type Deps = { env: WorkerEnv; db: Db; storage: Storage; log?: (msg: string) => void };

/**
 * Renders one clip to MP4 + JPG thumbnail and uploads both:
 * cut (and jump-cut long edits), reframe shorts to 9:16, burn in captions.
 */
export async function renderClip(deps: Deps, clipId: string) {
  const { env, db, storage } = deps;
  const log = deps.log ?? (() => {});
  const [row] = await db
    .select({ clip: schema.clip, video: schema.video })
    .from(schema.clip)
    .innerJoin(schema.video, eq(schema.video.id, schema.clip.videoId))
    .where(eq(schema.clip.id, clipId));
  if (!row) throw new Error(`Clip ${clipId} not found`);
  const { clip, video } = row;
  const kit = clip.clientId ? await loadBrandKit(db, clip.clientId) : null;

  await db.update(schema.clip).set({ status: "rendering", error: null }).where(eq(schema.clip.id, clipId));
  const dir = await mkdtemp(join(tmpdir(), "c4y-render-"));
  try {
    const input = await storage.readUrl(video.sourceKey);
    const meta = await probe(env.FFPROBE_PATH, input);
    const ranges = clipRanges(clip);
    const plan: RenderPlan = { input, output: join(dir, "clip.mp4"), kind: clip.kind, ranges, hasAudio: meta.hasAudio };

    if (clip.kind === "short") {
      const reframe = await getReframe(deps, clip, meta, input).catch((e: Error) => {
        log(`clip ${clipId}: reframe failed, using centre crop: ${e.message}`);
        return null;
      });
      plan.frame =
        reframe?.mode === "track"
          ? { mode: "track", centerExpr: cropCenterExpr(reframe.keyframes, clip.startSec, clip.endSec) }
          : { mode: reframe?.mode ?? "center" };
    }

    const wantsLogo = kit?.logoKey && (clip.kind === "short" ? kit.watermarkShorts : kit.watermarkLong);
    if (kit && wantsLogo) {
      try {
        const path = join(dir, `logo-${basename(kit.logoKey!)}`);
        await download(await storage.readUrl(kit.logoKey!), path);
        plan.logo = { path, position: kit.logoPosition, scale: kit.logoScale, opacity: kit.logoOpacity };
      } catch (e) {
        log(`clip ${clipId}: logo watermark skipped: ${(e as Error).message}`);
      }
    }

    if (clip.captionsEnabled) {
      const words = await captionWords(db, video.id, ranges);
      const ass = buildAss({
        words,
        width: clip.kind === "short" ? 1080 : 1920,
        height: clip.kind === "short" ? 1920 : 1080,
        kind: clip.kind,
        style: clip.captionStyle ?? null,
      });
      if (ass) {
        plan.assPath = join(dir, "captions.ass");
        await writeFile(plan.assPath, ass, "utf8");
        if (kit?.fontKey) {
          try {
            plan.fontsDir = join(dir, "fonts");
            await mkdir(plan.fontsDir);
            await download(await storage.readUrl(kit.fontKey), join(plan.fontsDir, basename(kit.fontKey)));
          } catch (e) {
            plan.fontsDir = undefined;
            log(`clip ${clipId}: brand font skipped: ${(e as Error).message}`);
          }
        }
      }
    }

    await run(env.FFMPEG_PATH, renderArgs(plan));
    const thumb = join(dir, "thumb.jpg");
    await run(env.FFMPEG_PATH, thumbnailArgs(plan.output, thumb, Math.min(1, totalDuration(ranges) / 2)));

    const outputKey = storageKeys.clip(video.workspaceId, video.id, clip.id);
    const thumbnailKey = storageKeys.thumbnail(video.workspaceId, video.id, clip.id);
    await storage.uploadFile(outputKey, plan.output, "video/mp4");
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

type ClipRow = typeof schema.clip.$inferSelect;

/**
 * The source ranges to render. editSegments are clamped to the clip's
 * current start/end, so a user trim in the editor still applies to a
 * multi-cut long edit.
 */
export function clipRanges(clip: Pick<ClipRow, "startSec" | "endSec" | "editSegments">): Range[] {
  const whole = [{ startSec: clip.startSec, endSec: clip.endSec }];
  if (!clip.editSegments?.length) return whole;
  const ranges = normalizeRanges(clip.editSegments, clip.startSec, clip.endSec);
  return ranges.length ? ranges : whole;
}

/** Reuses the stored reframe if it covers the clip, otherwise analyses and stores it. */
async function getReframe(
  deps: Deps,
  clip: ClipRow,
  meta: { width: number | null; height: number | null },
  input: string,
): Promise<Reframe | null> {
  if (isReframe(clip.reframe) && reframeCovers(clip.reframe, clip.startSec, clip.endSec)) return clip.reframe;
  if (!meta.width || !meta.height) return null;
  const reframe = await analyzeReframe({
    env: deps.env,
    input,
    startSec: clip.startSec,
    endSec: clip.endSec,
    srcWidth: meta.width,
    srcHeight: meta.height,
  });
  // Only cache real analysis; a centre fallback (e.g. no API key yet) should be retried next time.
  if (reframe.mode !== "center" || meta.width / meta.height <= 9 / 16 + 0.02) {
    await deps.db
      .update(schema.clip)
      .set({ reframe: reframe as unknown as Record<string, unknown> })
      .where(eq(schema.clip.id, clip.id));
  }
  return reframe;
}

async function captionWords(db: Db, videoId: string, ranges: Range[]): Promise<TimedWord[]> {
  const [t] = await db.select().from(schema.transcript).where(eq(schema.transcript.videoId, videoId));
  if (!t) return [];
  const words = t.segments.flatMap((s) => s.words ?? []);
  return mapWordsToOutput(words, ranges);
}

/** The client's brand kit with defaults filled in, or null if the client is gone. */
export async function loadBrandKit(db: Db, clientId: string): Promise<BrandKit | null> {
  const [c] = await db.select({ brandKit: schema.client.brandKit }).from(schema.client).where(eq(schema.client.id, clientId));
  if (!c) return null;
  const parsed = brandKitSchema.safeParse(c.brandKit ?? {});
  return parsed.success ? parsed.data : null;
}

async function download(url: string, path: string) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`download failed: ${res.status}`);
  await writeFile(path, Buffer.from(await res.arrayBuffer()));
}
