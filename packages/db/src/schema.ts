/**
 * Database schema (Postgres, Drizzle ORM).
 *
 * After changing this file run `pnpm db:generate` to create a migration,
 * then `pnpm db:migrate` to apply it. Commit the generated migration.
 *
 * Tenancy: every business is a `workspace`. All customer data hangs off
 * workspace_id, and every API query must filter by it.
 */
import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import {
  AD_FORMATS,
  AD_STATUSES,
  APPROVAL_STATUSES,
  CLIP_KINDS,
  CLIP_STATUSES,
  PLANS,
  PLATFORMS,
  POST_STATUSES,
  SUBSCRIPTION_STATUSES,
  VIDEO_STATUSES,
  WORKSPACE_ROLES,
  type BrandKit,
  type BusinessProfile,
  type CaptionStyle,
  type TikTokPostOptions,
  type TranscriptSegment,
} from "@c4y/shared";

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

// ---------- Enums ----------

export const videoStatus = pgEnum("video_status", VIDEO_STATUSES);
export const clipKind = pgEnum("clip_kind", CLIP_KINDS);
export const clipStatus = pgEnum("clip_status", CLIP_STATUSES);
export const platform = pgEnum("platform", PLATFORMS);
export const postStatus = pgEnum("post_status", POST_STATUSES);
export const plan = pgEnum("plan", PLANS);
export const subscriptionStatus = pgEnum("subscription_status", SUBSCRIPTION_STATUSES);
export const workspaceRole = pgEnum("workspace_role", WORKSPACE_ROLES);
export const approvalStatus = pgEnum("approval_status", APPROVAL_STATUSES);
export const adFormat = pgEnum("ad_format", AD_FORMATS);
export const adStatus = pgEnum("ad_status", AD_STATUSES);

// ---------- Auth (tables required by Better Auth; keep column names) ----------

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    token: text("token").notNull().unique(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("session_user_idx").on(t.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("account_user_idx").on(t.userId)],
);

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

// ---------- Tenancy ----------

export const workspace = pgTable("workspace", {
  id: id(),
  name: text("name").notNull(),
  plan: plan("plan").notNull().default("free"),
  /** Unused: usage is computed from video durations per billing period (see apps/api/src/limits.ts). */
  minutesUsed: integer("minutes_used").notNull().default(0),
  // --- White-label (agency plan) ---
  brandName: text("brand_name"),
  brandLogoKey: text("brand_logo_key"),
  brandAccentColor: text("brand_accent_color"),
  hidePoweredBy: boolean("hide_powered_by").notNull().default(false),
  /** e.g. clips.agency.com, lowercase. Only served once customDomainVerifiedAt is set. */
  customDomain: text("custom_domain").unique(),
  customDomainVerifiedAt: timestamp("custom_domain_verified_at", { withTimezone: true }),
  /** The workspace's own business details, used to make ads. Agency clients keep theirs on `client`. */
  businessProfile: jsonb("business_profile").$type<BusinessProfile>(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** Pending invitations to join a workspace. The link token is derived from the id (HMAC), never stored. */
export const workspaceInvite = pgTable(
  "workspace_invite",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    role: workspaceRole("role").notNull().default("member"),
    invitedById: text("invited_by_id").references(() => user.id, { onDelete: "set null" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("workspace_invite_workspace_idx").on(t.workspaceId)],
);

/**
 * An agency's client (a brand). Videos, clips and social accounts can belong
 * to one. Still scoped by workspaceId like everything else.
 */
export const client = pgTable(
  "client",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    brandKit: jsonb("brand_kit").$type<BrandKit>().notNull().default({} as BrandKit),
    /** The client's business details, used to make ads for them. */
    businessProfile: jsonb("business_profile").$type<BusinessProfile>(),
    requireApproval: boolean("require_approval").notNull().default(true),
    /** Bumped to invalidate the client's review link. */
    reviewLinkVersion: integer("review_link_version").notNull().default(1),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("client_workspace_idx").on(t.workspaceId)],
);

export const workspaceMember = pgTable(
  "workspace_member",
  {
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: workspaceRole("role").notNull().default("member"),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.userId] }), index("workspace_member_user_idx").on(t.userId)],
);

// ---------- Billing (Stripe) ----------

export const subscription = pgTable("subscription", {
  id: id(),
  workspaceId: text("workspace_id")
    .notNull()
    .unique()
    .references(() => workspace.id, { onDelete: "cascade" }),
  stripeCustomerId: text("stripe_customer_id").notNull().unique(),
  stripeSubscriptionId: text("stripe_subscription_id").unique(),
  plan: plan("plan").notNull(),
  status: subscriptionStatus("status").notNull(),
  currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }),
  cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

// ---------- Media ----------

export const video = pgTable(
  "video",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    uploadedById: text("uploaded_by_id").references(() => user.id, { onDelete: "set null" }),
    clientId: text("client_id").references(() => client.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    status: videoStatus("status").notNull().default("awaiting_upload"),
    sourceKey: text("source_key").notNull(),
    contentType: text("content_type").notNull(),
    sizeBytes: doublePrecision("size_bytes").notNull(),
    durationSec: doublePrecision("duration_sec"),
    width: integer("width"),
    height: integer("height"),
    error: text("error"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("video_workspace_idx").on(t.workspaceId, t.createdAt), index("video_client_idx").on(t.clientId)],
);

export const transcript = pgTable("transcript", {
  videoId: text("video_id")
    .primaryKey()
    .references(() => video.id, { onDelete: "cascade" }),
  language: text("language"),
  /** Word-level timestamps, used for clip selection and burned-in captions. */
  segments: jsonb("segments").$type<TranscriptSegment[]>().notNull(),
  provider: text("provider").notNull(),
  createdAt: createdAt(),
});

export const clip = pgTable(
  "clip",
  {
    id: id(),
    videoId: text("video_id")
      .notNull()
      .references(() => video.id, { onDelete: "cascade" }),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    clientId: text("client_id").references(() => client.id, { onDelete: "set null" }),
    kind: clipKind("kind").notNull(),
    status: clipStatus("status").notNull().default("pending"),
    approvalStatus: approvalStatus("approval_status").notNull().default("not_requested"),
    approvalNote: text("approval_note"),
    /** Name the reviewer typed (clients review without an account), or the team member's name. */
    approvalBy: text("approval_by"),
    approvalUpdatedAt: timestamp("approval_updated_at", { withTimezone: true }),
    title: text("title").notNull(),
    description: text("description"),
    startSec: doublePrecision("start_sec").notNull(),
    endSec: doublePrecision("end_sec").notNull(),
    score: doublePrecision("score"),
    /** Why the AI picked this moment; shown to the user, useful for tuning. */
    reasoning: text("reasoning"),
    captionsEnabled: boolean("captions_enabled").notNull().default(true),
    captionStyle: jsonb("caption_style").$type<CaptionStyle>(),
    /** Crop/reframe instructions for 9:16 (e.g. face-tracking keyframes). */
    reframe: jsonb("reframe").$type<Record<string, unknown>>(),
    /**
     * Source-time ranges kept in the edit, in order (long-form edits cut out
     * tangents and dead air). Null means the whole [startSec, endSec] range.
     */
    editSegments: jsonb("edit_segments").$type<{ startSec: number; endSec: number }[]>(),
    outputKey: text("output_key"),
    thumbnailKey: text("thumbnail_key"),
    error: text("error"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("clip_video_idx").on(t.videoId),
    index("clip_workspace_idx").on(t.workspaceId),
    index("clip_client_approval_idx").on(t.clientId, t.approvalStatus),
  ],
);

// ---------- Social posting ----------

export const socialAccount = pgTable(
  "social_account",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    platform: platform("platform").notNull(),
    /** The agency client this account posts for. Null = the workspace's own account. */
    clientId: text("client_id").references(() => client.id, { onDelete: "set null" }),
    /** The platform's id for the channel / account. */
    externalId: text("external_id").notNull(),
    displayName: text("display_name").notNull(),
    /** Encrypted with TOKEN_ENCRYPTION_KEY. Never store plaintext tokens. */
    accessTokenEnc: text("access_token_enc").notNull(),
    refreshTokenEnc: text("refresh_token_enc"),
    tokenExpiresAt: timestamp("token_expires_at", { withTimezone: true }),
    scopes: text("scopes"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("social_account_unique").on(t.workspaceId, t.platform, t.externalId)],
);

export const scheduledPost = pgTable(
  "scheduled_post",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    clipId: text("clip_id")
      .notNull()
      .references(() => clip.id, { onDelete: "cascade" }),
    socialAccountId: text("social_account_id")
      .notNull()
      .references(() => socialAccount.id, { onDelete: "cascade" }),
    status: postStatus("status").notNull().default("scheduled"),
    caption: text("caption").notNull(),
    /** TikTok privacy / interaction settings chosen by the user. Null for other platforms. */
    tiktokOptions: jsonb("tiktok_options").$type<TikTokPostOptions>(),
    scheduledFor: timestamp("scheduled_for", { withTimezone: true }).notNull(),
    externalPostId: text("external_post_id"),
    publishedUrl: text("published_url"),
    error: text("error"),
    attempts: integer("attempts").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("scheduled_post_due_idx").on(t.status, t.scheduledFor),
    index("scheduled_post_workspace_idx").on(t.workspaceId),
  ],
);

// ---------- Image ads ----------

/**
 * One generated image ad in one format. Claude writes the copy from the
 * business profile, an image model makes the picture, and the worker lays the
 * text, button and logo over it.
 */
export const ad = pgTable(
  "ad",
  {
    id: id(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    clientId: text("client_id").references(() => client.id, { onDelete: "set null" }),
    createdById: text("created_by_id").references(() => user.id, { onDelete: "set null" }),
    /** Ads from the same Generate click. Ads with the same batchId and conceptIndex share copy and picture. */
    batchId: text("batch_id").notNull(),
    conceptIndex: integer("concept_index").notNull().default(0),
    format: adFormat("format").notNull(),
    status: adStatus("status").notNull().default("pending"),
    /** What the user asked this batch to focus on. */
    brief: text("brief"),
    headline: text("headline"),
    body: text("body"),
    callToAction: text("call_to_action"),
    caption: text("caption"),
    /** Prompt sent to the image model; kept for tuning. */
    imagePrompt: text("image_prompt"),
    outputKey: text("output_key"),
    error: text("error"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("ad_workspace_idx").on(t.workspaceId, t.createdAt), index("ad_batch_idx").on(t.batchId)],
);
