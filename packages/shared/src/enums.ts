/**
 * Enum values shared by the database, API and frontend.
 * Change these here; @c4y/db builds its Postgres enums from the same arrays.
 */
export const VIDEO_STATUSES = [
  "awaiting_upload", // row created, browser is uploading to storage
  "uploaded", // file is in storage, waiting for the worker
  "transcribing",
  "selecting_clips",
  "rendering",
  "ready",
  "failed",
] as const;
export type VideoStatus = (typeof VIDEO_STATUSES)[number];

/** short = vertical 9:16 clip (TikTok, Reels, Shorts). long = horizontal YouTube edit. */
export const CLIP_KINDS = ["short", "long"] as const;
export type ClipKind = (typeof CLIP_KINDS)[number];

export const CLIP_STATUSES = ["pending", "rendering", "ready", "failed"] as const;
export type ClipStatus = (typeof CLIP_STATUSES)[number];

export const PLATFORMS = ["youtube", "tiktok", "instagram"] as const;
export type Platform = (typeof PLATFORMS)[number];

/** Who can see a TikTok post. The creator's account decides which of these are allowed (see getTikTokCreatorInfo). */
export const TIKTOK_PRIVACY_LEVELS = [
  "PUBLIC_TO_EVERYONE",
  "MUTUAL_FOLLOW_FRIENDS",
  "FOLLOWER_OF_CREATOR",
  "SELF_ONLY",
] as const;
export type TikTokPrivacyLevel = (typeof TIKTOK_PRIVACY_LEVELS)[number];

export const POST_STATUSES = ["scheduled", "publishing", "published", "failed", "cancelled"] as const;
export type PostStatus = (typeof POST_STATUSES)[number];

export const PLANS = ["free", "starter", "pro", "agency"] as const;
export type Plan = (typeof PLANS)[number];

export const SUBSCRIPTION_STATUSES = [
  "trialing",
  "active",
  "past_due",
  "canceled",
  "incomplete",
] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export const WORKSPACE_ROLES = ["owner", "admin", "member"] as const;
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];
