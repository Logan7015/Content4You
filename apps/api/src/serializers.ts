import type { schema } from "@c4y/db";
import type { Clip, Video } from "@c4y/shared";

type VideoRow = typeof schema.video.$inferSelect;
type ClipRow = typeof schema.clip.$inferSelect;

export const toVideo = (v: VideoRow): Video => ({
  id: v.id,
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
});
