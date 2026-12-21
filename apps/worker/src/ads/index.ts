/**
 * generate-ads job: turns one batch of pending ad rows into finished images.
 *
 * 1. Claude writes one concept per conceptIndex from the business profile.
 * 2. The image model makes one picture per concept and shape (square / tall).
 * 3. compose.ts lays the copy, button and logo over it for each format.
 *
 * Safe to retry: rows that are already ready are skipped and written copy is reused.
 */
import { and, asc, eq, schema, type Db } from "@c4y/db";
import { storageKeys, type AdFormat } from "@c4y/shared";
import { loadBusinessProfile } from "../business.js";
import type { WorkerEnv } from "../env.js";
import type { Storage } from "../storage.js";
import { writeAdConcepts, type AdConcept } from "./copy.js";
import { composeAd } from "./compose.js";
import { generateAdImage, generationSize } from "./image.js";

interface Deps {
  env: WorkerEnv;
  db: Db;
  storage: Storage;
  log: (msg: string) => void;
}

type AdRow = typeof schema.ad.$inferSelect;

export async function generateAds(deps: Deps, batchId: string): Promise<void> {
  const { env, db, storage, log } = deps;
  const rows = await db.select().from(schema.ad).where(eq(schema.ad.batchId, batchId)).orderBy(asc(schema.ad.conceptIndex));
  const todo = rows.filter((r) => r.status !== "ready");
  if (!todo.length) return;
  const first = rows[0]!;

  const { profile, logoKey } = await loadBusinessProfile(db, first.workspaceId, first.clientId);
  if (!profile) {
    await markFailed(db, todo, "The business profile was removed before the ads were made.");
    return;
  }
  const logo = logoKey ? await fetchBytes(await storage.readUrl(logoKey)).catch(() => null) : null;

  // 1. Copy, one concept per conceptIndex. Reuse copy written by an earlier attempt.
  const byConcept = new Map<number, AdRow[]>();
  for (const r of rows) byConcept.set(r.conceptIndex, [...(byConcept.get(r.conceptIndex) ?? []), r]);
  const needCopy = [...byConcept.entries()].filter(([, rs]) => !rs[0]!.headline).map(([i]) => i);
  const fresh = needCopy.length
    ? await writeAdConcepts({ env, profile, count: needCopy.length, brief: first.brief, log })
    : [];
  const concepts = new Map<number, AdConcept>();
  for (const [i, rs] of byConcept) {
    const r = rs[0]!;
    const c: AdConcept | undefined = r.headline
      ? { headline: r.headline, body: r.body ?? "", callToAction: r.callToAction ?? "", caption: r.caption ?? "", imagePrompt: r.imagePrompt ?? "" }
      : fresh[needCopy.indexOf(i)];
    if (!c) continue;
    concepts.set(i, c);
    if (!r.headline) {
      await db
        .update(schema.ad)
        .set({ headline: c.headline, body: c.body, callToAction: c.callToAction, caption: c.caption, imagePrompt: c.imagePrompt })
        .where(and(eq(schema.ad.batchId, batchId), eq(schema.ad.conceptIndex, i)));
    }
  }

  // 2 + 3. Picture per concept and shape, then one composed image per format.
  for (const [i, rs] of byConcept) {
    const concept = concepts.get(i);
    const pending = rs.filter((r) => r.status !== "ready");
    if (!concept) {
      await markFailed(db, pending, "No ad copy was written for this idea.");
      continue;
    }
    const pictures = new Map<string, Promise<Buffer | null>>();
    const picture = (format: AdFormat) => {
      const size = generationSize(format);
      if (!pictures.has(size)) pictures.set(size, generateAdImage({ env, prompt: concept.imagePrompt, size }));
      return pictures.get(size)!;
    };

    for (const r of pending) {
      try {
        await db.update(schema.ad).set({ status: "rendering", error: null }).where(eq(schema.ad.id, r.id));
        let background: Buffer | null = null;
        try {
          background = await picture(r.format);
        } catch (err) {
          // Keep going with the branded background rather than failing the ad.
          log(`ad ${r.id}: picture failed, using plain background: ${(err as Error).message}`);
        }
        const png = await composeAd({
          format: r.format,
          background,
          headline: concept.headline,
          body: concept.body,
          callToAction: concept.callToAction,
          primaryColor: profile.primaryColor,
          secondaryColor: profile.secondaryColor,
          logo,
        });
        const key = storageKeys.ad(r.workspaceId, r.id);
        await storage.uploadBuffer(key, png, "image/png");
        await db.update(schema.ad).set({ status: "ready", outputKey: key }).where(eq(schema.ad.id, r.id));
      } catch (err) {
        log(`ad ${r.id} failed: ${(err as Error).message}`);
        await markFailed(db, [r], "Couldn't make this ad. Try generating again.");
      }
    }
  }
}

async function markFailed(db: Db, rows: AdRow[], error: string) {
  for (const r of rows) await db.update(schema.ad).set({ status: "failed", error }).where(eq(schema.ad.id, r.id));
}

async function fetchBytes(url: string): Promise<Buffer> {
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}
