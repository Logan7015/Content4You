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

/**
 * awaiting_approval: the clip's client must approve it first. The post is not
 * queued until then; approving the clip moves it to scheduled.
 */
export const POST_STATUSES = ["scheduled", "publishing", "published", "failed", "cancelled", "awaiting_approval"] as const;
export type PostStatus = (typeof POST_STATUSES)[number];

/**
 * "free" means "no active plan": new workspaces and ended subscriptions. There is
 * no free tier; use `hasPlan()` to check. The value stays because it is in the database enum.
 */
export const PLANS = ["free", "starter", "pro", "agency", "agency_pro"] as const;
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

/** Client sign-off on a clip before it can be posted (agency workflow). */
export const APPROVAL_STATUSES = ["not_requested", "pending", "approved", "changes_requested"] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

/** Corner for a client's logo watermark on rendered clips. */
export const LOGO_POSITIONS = ["top-left", "top-right", "bottom-left", "bottom-right"] as const;
export type LogoPosition = (typeof LOGO_POSITIONS)[number];

/** Files an agency can upload for branding. */
export const BRAND_ASSET_KINDS = ["logo", "font"] as const;
export type BrandAssetKind = (typeof BRAND_ASSET_KINDS)[number];

/** Image ad sizes: square feed post, 4:5 portrait feed post, 9:16 story/reel cover. */
export const AD_FORMATS = ["square", "portrait", "story"] as const;
export type AdFormat = (typeof AD_FORMATS)[number];

/** Output size in pixels for each ad format. */
export const AD_FORMAT_SIZES: Record<AdFormat, { width: number; height: number; label: string }> = {
  square: { width: 1080, height: 1080, label: "Square 1:1" },
  portrait: { width: 1080, height: 1350, label: "Portrait 4:5" },
  story: { width: 1080, height: 1920, label: "Story 9:16" },
};

export const AD_STATUSES = ["pending", "rendering", "ready", "failed"] as const;
export type AdStatus = (typeof AD_STATUSES)[number];
