/**
 * Background job names and payloads shared by apps/api (producer) and
 * apps/worker (consumer). Backed by BullMQ on Redis.
 */
export const QUEUES = {
  /** Full pipeline for one uploaded video: probe, transcribe, pick clips, render. */
  videoPipeline: "video-pipeline",
  /** Re-pick a video's shorts at a new target length, keeping its long edits. */
  regenerateShorts: "regenerate-shorts",
  /** Re-render a single clip after the user edits it. */
  renderClip: "render-clip",
  /** Publish one scheduled post to a social platform. */
  publishPost: "publish-post",
  /** Write and render one batch of image ads from a business profile. */
  generateAds: "generate-ads",
} as const;

export interface VideoPipelineJob {
  videoId: string;
  /** Target length for short clips in seconds; absent = SHORT_LENGTH.defaultSec. */
  shortClipSec?: number;
}
export interface RegenerateShortsJob {
  videoId: string;
  shortClipSec: number;
}
export interface RenderClipJob {
  clipId: string;
}
export interface PublishPostJob {
  postId: string;
}

export interface GenerateAdsJob {
  batchId: string;
}

export type JobPayloads = {
  [QUEUES.videoPipeline]: VideoPipelineJob;
  [QUEUES.regenerateShorts]: RegenerateShortsJob;
  [QUEUES.renderClip]: RenderClipJob;
  [QUEUES.publishPost]: PublishPostJob;
  [QUEUES.generateAds]: GenerateAdsJob;
};

/** Object storage key layout. Keep all key building here. */
export const storageKeys = {
  source: (workspaceId: string, videoId: string, filename: string) =>
    `workspaces/${workspaceId}/videos/${videoId}/source/${filename.replace(/[^\w.\-]/g, "_")}`,
  clip: (workspaceId: string, videoId: string, clipId: string) =>
    `workspaces/${workspaceId}/videos/${videoId}/clips/${clipId}.mp4`,
  thumbnail: (workspaceId: string, videoId: string, clipId: string) =>
    `workspaces/${workspaceId}/videos/${videoId}/clips/${clipId}.jpg`,
  /** Logos and fonts for brand kits and white-label. */
  brandAsset: (workspaceId: string, assetId: string, filename: string) =>
    `workspaces/${workspaceId}/brand/${assetId}-${filename.replace(/[^\w.\-]/g, "_").slice(-80)}`,
  brandAssetPrefix: (workspaceId: string) => `workspaces/${workspaceId}/brand/`,
  ad: (workspaceId: string, adId: string) => `workspaces/${workspaceId}/ads/${adId}.png`,
};
