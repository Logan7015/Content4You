import type { schema } from "@c4y/db";
import { brandKitSchema, type Clip, type ClientBrand, type Video } from "@c4y/shared";

type VideoRow = typeof schema.video.$inferSelect;
type ClipRow = typeof schema.clip.$inferSelect;
type ClientRow = typeof schema.client.$inferSelect;

export const toVideo = (v: VideoRow): Video => ({
  id: v.id,
  clientId: v.clientId,
  title: v.title,
  status: v.status,
  durationSec: v.durationSec,
  error: v.error,
  createdAt: v.createdAt.toISOString(),
});

export const toClip = (c: ClipRow, thumbnailUrl: string | null = null): Clip => ({
  id: c.id,
  videoId: c.videoId,
  kind: c.kind,
  status: c.status,
  title: c.title,
  description: c.description,
  startSec: c.startSec,
  endSec: c.endSec,
  score: c.score,
  captionsEnabled: c.captionsEnabled,
  captionStyle: c.captionStyle ?? null,
  thumbnailUrl,
  createdAt: c.createdAt.toISOString(),
  clientId: c.clientId,
  approvalStatus: c.approvalStatus,
  approvalNote: c.approvalNote,
  approvalBy: c.approvalBy,
});

/** Fills brand kit defaults so older rows always have every field. */
export const parseBrandKit = (raw: unknown) => {
  const r = brandKitSchema.safeParse(raw ?? {});
  return r.success ? r.data : brandKitSchema.parse({});
};

export const toClient = (c: ClientRow, logoUrl: string | null = null): ClientBrand => ({
  id: c.id,
  name: c.name,
  brandKit: parseBrandKit(c.brandKit),
  logoUrl,
  requireApproval: c.requireApproval,
  archived: c.archivedAt !== null,
  createdAt: c.createdAt.toISOString(),
});
