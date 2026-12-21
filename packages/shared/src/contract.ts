/**
 * The API contract between apps/web and apps/api.
 *
 * Every endpoint is described once here: method, path, request schema and
 * response schema. The API validates against these schemas and the web app's
 * typed client (`createApiClient`) is generated from them, so both sides
 * break at compile time if they drift apart.
 *
 * To add an endpoint: add it to `contract`, implement it in apps/api/src/routes,
 * then call it from the web app with `api.<name>(...)`.
 */
import { z } from "zod";
import {
  AD_FORMATS,
  AD_STATUSES,
  APPROVAL_STATUSES,
  BRAND_ASSET_KINDS,
  CLIP_KINDS,
  LOGO_POSITIONS,
  CLIP_STATUSES,
  PLANS,
  PLATFORMS,
  POST_STATUSES,
  SUBSCRIPTION_STATUSES,
  TIKTOK_PRIVACY_LEVELS,
  VIDEO_STATUSES,
  WORKSPACE_ROLES,
} from "./enums";
import { SHORT_LENGTH } from "./clipLength";

// ---------- Shared shapes ----------

const isoDate = z.string(); // ISO-8601 timestamps travel as strings

export const userSchema = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string(),
  image: z.string().nullable(),
});

/** White-label settings. Shown instead of Content4You branding where set (agency plan). */
export const brandingSchema = z.object({
  /** Shown in the app header and on client review pages. Null = "Content4You". */
  brandName: z.string().nullable(),
  logoUrl: z.string().nullable(),
  /** Hex colour, e.g. #6D5BFF. */
  accentColor: z.string().nullable(),
  /** Hides "Powered by Content4You" on client-facing pages. */
  hidePoweredBy: z.boolean(),
});

export const workspaceSchema = z.object({
  id: z.string(),
  name: z.string(),
  role: z.enum(WORKSPACE_ROLES),
  plan: z.enum(PLANS),
  subscriptionStatus: z.enum(SUBSCRIPTION_STATUSES).nullable(),
  /** Null when the workspace uses the default branding. */
  branding: brandingSchema.nullable().optional(),
});

export const videoSchema = z.object({
  id: z.string(),
  /** The agency client this video belongs to. Null = the workspace's own content. */
  clientId: z.string().nullable().optional(),
  title: z.string(),
  status: z.enum(VIDEO_STATUSES),
  durationSec: z.number().nullable(),
  error: z.string().nullable(),
  createdAt: isoDate,
});

export const captionStyleSchema = z.object({
  preset: z.string().default("bold"),
  fontFamily: z.string().optional(),
  primaryColor: z.string().optional(),
  highlightColor: z.string().optional(),
  position: z.enum(["top", "middle", "bottom"]).default("bottom"),
});

export const clipSchema = z.object({
  id: z.string(),
  videoId: z.string(),
  kind: z.enum(CLIP_KINDS),
  status: z.enum(CLIP_STATUSES),
  title: z.string(),
  description: z.string().nullable(),
  startSec: z.number(),
  endSec: z.number(),
  /** 0-100, how likely the AI thinks this clip performs well */
  score: z.number().nullable(),
  captionsEnabled: z.boolean(),
  captionStyle: captionStyleSchema.nullable(),
  thumbnailUrl: z.string().nullable(),
  createdAt: isoDate,
  clientId: z.string().nullable().optional(),
  approvalStatus: z.enum(APPROVAL_STATUSES).optional(),
  /** The client's note when they asked for changes. */
  approvalNote: z.string().nullable().optional(),
  /** Who approved or asked for changes, as they typed their name. */
  approvalBy: z.string().nullable().optional(),
});

/** A client's look, applied to every clip made for them. */
export const brandKitSchema = z.object({
  /** Default caption look for new clips. */
  captionStyle: captionStyleSchema.nullable().optional(),
  /** Storage key of an uploaded .ttf/.otf; set captionStyle.fontFamily to the font's family name. */
  fontKey: z.string().nullable().optional(),
  /** Storage key of an uploaded PNG logo, burned in as a watermark. */
  logoKey: z.string().nullable().optional(),
  logoPosition: z.enum(LOGO_POSITIONS).default("top-right"),
  /** Logo width as a fraction of the video width. */
  logoScale: z.number().min(0.05).max(0.4).default(0.14),
  logoOpacity: z.number().min(0.1).max(1).default(0.9),
  watermarkShorts: z.boolean().default(true),
  watermarkLong: z.boolean().default(true),
  /** Added to the end of every post caption by default, e.g. hashtags or a link. */
  captionFooter: z.string().max(1000).nullable().optional(),
});

/**
 * What a business told us about itself. Used to write image ads and to make
 * clip titles and descriptions fit the business. Every field is optional so a
 * half-filled profile still saves.
 */
export const businessProfileSchema = z.object({
  businessName: z.string().trim().max(120).optional(),
  /** e.g. "Dental clinic", "Coffee roaster". */
  industry: z.string().trim().max(120).optional(),
  /** What they sell and what makes them different. */
  description: z.string().trim().max(2000).optional(),
  /** Who they sell to. */
  audience: z.string().trim().max(1000).optional(),
  /** Products, services or current offers to promote, one per line. */
  offers: z.string().trim().max(2000).optional(),
  /** City or area served, if local. */
  location: z.string().trim().max(200).optional(),
  website: z.string().trim().max(300).optional(),
  /** How the brand sounds, e.g. "friendly and plain-spoken". */
  tone: z.string().trim().max(300).optional(),
  /** Default call to action, e.g. "Book a free consult". */
  callToAction: z.string().trim().max(80).optional(),
  /** Hex colours, e.g. #1F6FEB. Ads use these for text panels and buttons. */
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  secondaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  /** Anything the ads must avoid or always mention. */
  notes: z.string().trim().max(2000).optional(),
  /**
   * Storage key of the business logo (upload with createBrandAssetUpload).
   * Agency clients without one fall back to their brand kit logo.
   */
  logoKey: z.string().nullable().optional(),
});

/** One generated image ad. */
export const adSchema = z.object({
  id: z.string(),
  clientId: z.string().nullable(),
  /** Ads made in the same Generate click share a batch id. */
  batchId: z.string(),
  /** Ads with the same batchId and conceptIndex are one idea in different sizes. */
  conceptIndex: z.number().int(),
  format: z.enum(AD_FORMATS),
  status: z.enum(AD_STATUSES),
  headline: z.string().nullable(),
  body: z.string().nullable(),
  callToAction: z.string().nullable(),
  /** Suggested post text to go with the image. */
  caption: z.string().nullable(),
  /** Presigned link to the finished image (PNG). */
  imageUrl: z.string().nullable(),
  error: z.string().nullable(),
  createdAt: isoDate,
});

export const clientSchema = z.object({
  id: z.string(),
  name: z.string(),
  brandKit: brandKitSchema,
  /** The client's business details, used to make ads for them. */
  businessProfile: businessProfileSchema.nullable().optional(),
  /** Presigned preview of brandKit.logoKey. */
  logoUrl: z.string().nullable(),
  /** Posts wait for the client to approve the clip. */
  requireApproval: z.boolean(),
  archived: z.boolean(),
  createdAt: isoDate,
});

export const memberSchema = z.object({
  userId: z.string(),
  name: z.string(),
  email: z.string(),
  role: z.enum(WORKSPACE_ROLES),
  joinedAt: isoDate,
});

export const inviteSchema = z.object({
  id: z.string(),
  email: z.string(),
  role: z.enum(WORKSPACE_ROLES).exclude(["owner"]),
  /** Share this with the person; it signs them into the workspace. */
  url: z.string(),
  expiresAt: isoDate,
  createdAt: isoDate,
});

export const usageSchema = z.object({
  plan: z.enum(PLANS),
  periodStart: isoDate,
  periodEnd: isoDate,
  minutesUsed: z.number(),
  minutesAllowed: z.number(),
  clients: z.number(),
  /** null = unlimited */
  maxClients: z.number().nullable(),
  includedClients: z.number(),
  extraClients: z.number(),
  seatsUsed: z.number(),
  seats: z.number(),
  approvals: z.boolean(),
  whiteLabel: z.boolean(),
  /** Image ads made this period. */
  adsUsed: z.number().optional(),
  adsAllowed: z.number().optional(),
});

export const whiteLabelSchema = brandingSchema.extend({
  logoKey: z.string().nullable(),
  customDomain: z.string().nullable(),
  customDomainVerified: z.boolean(),
  /** DNS records the agency must add for the custom domain. */
  dns: z
    .object({
      cname: z.object({ host: z.string(), value: z.string() }).nullable(),
      txt: z.object({ host: z.string(), value: z.string() }),
    })
    .nullable(),
});

/** What a client sees on their review page (no sign-in). */
export const reviewClipSchema = z.object({
  id: z.string(),
  videoTitle: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  kind: z.enum(CLIP_KINDS),
  durationSec: z.number(),
  videoUrl: z.string().nullable(),
  thumbnailUrl: z.string().nullable(),
  approvalStatus: z.enum(APPROVAL_STATUSES),
  approvalNote: z.string().nullable(),
  approvalBy: z.string().nullable(),
  updatedAt: isoDate,
});

export const transcriptSegmentSchema = z.object({
  startSec: z.number(),
  endSec: z.number(),
  text: z.string(),
  words: z
    .array(z.object({ startSec: z.number(), endSec: z.number(), text: z.string() }))
    .optional(),
});

export const socialAccountSchema = z.object({
  id: z.string(),
  /** Which client this account posts for. Null = the workspace's own account. */
  clientId: z.string().nullable().optional(),
  platform: z.enum(PLATFORMS),
  displayName: z.string(),
  connectedAt: isoDate,
});

/**
 * TikTok-only post settings. TikTok's Direct Post rules require the user to
 * choose these on the posting screen (no preselected privacy level).
 */
export const tiktokPostOptionsSchema = z.object({
  /** Must be one of the account's privacyLevelOptions from getTikTokCreatorInfo. */
  privacyLevel: z.enum(TIKTOK_PRIVACY_LEVELS),
  allowComments: z.boolean().default(true),
  allowDuet: z.boolean().default(true),
  allowStitch: z.boolean().default(true),
  /** Commercial content disclosure: promoting the creator's own business. */
  isYourBrand: z.boolean().default(false),
  /** Commercial content disclosure: paid partnership. Cannot be combined with SELF_ONLY. */
  isBrandedContent: z.boolean().default(false),
});

/** What a TikTok account allows right now (TikTok creator_info). */
export const tiktokCreatorInfoSchema = z.object({
  username: z.string(),
  nickname: z.string(),
  avatarUrl: z.string().nullable(),
  privacyLevelOptions: z.array(z.enum(TIKTOK_PRIVACY_LEVELS)),
  /** true when the creator has turned these off in their TikTok settings; grey out the toggle. */
  commentDisabled: z.boolean(),
  duetDisabled: z.boolean(),
  stitchDisabled: z.boolean(),
  maxVideoPostDurationSec: z.number().nullable(),
});

export const scheduledPostSchema = z.object({
  id: z.string(),
  clipId: z.string(),
  socialAccountId: z.string(),
  platform: z.enum(PLATFORMS),
  status: z.enum(POST_STATUSES),
  caption: z.string(),
  scheduledFor: isoDate,
  publishedUrl: z.string().nullable(),
  error: z.string().nullable(),
  tiktok: tiktokPostOptionsSchema.nullable().optional(),
});

// ---------- Endpoint definitions ----------

type HttpMethod = "GET" | "POST" | "PATCH" | "DELETE";

export interface Endpoint<
  P extends z.ZodType = z.ZodType,
  B extends z.ZodType = z.ZodType,
  R extends z.ZodType = z.ZodType,
> {
  method: HttpMethod;
  /** Express-style path, e.g. /api/videos/:id */
  path: string;
  params?: P;
  body?: B;
  response: R;
}

/** Identity helper that keeps the exact shape (with or without params/body) for type inference. */
const endpoint = <const E extends Endpoint>(e: E) => e;

const idParams = z.object({ id: z.string() });

export const contract = {
  health: endpoint({
    method: "GET",
    path: "/api/health",
    response: z.object({ ok: z.literal(true), version: z.string() }),
  }),

  /** Current user and their active workspace. 401 if signed out. */
  me: endpoint({
    method: "GET",
    path: "/api/me",
    response: z.object({ user: userSchema, workspace: workspaceSchema }),
  }),

  // --- Workspaces and team (agency) ---

  /** Every workspace the user belongs to (their own plus agencies that invited them). */
  listWorkspaces: endpoint({
    method: "GET",
    path: "/api/workspaces",
    response: z.object({
      workspaces: z.array(z.object({ id: z.string(), name: z.string(), role: z.enum(WORKSPACE_ROLES), active: z.boolean() })),
    }),
  }),

  /** Makes a workspace the active one for this browser (stored in a cookie). */
  switchWorkspace: endpoint({
    method: "POST",
    path: "/api/workspaces/switch",
    body: z.object({ workspaceId: z.string() }),
    response: z.object({ ok: z.literal(true) }),
  }),

  renameWorkspace: endpoint({
    method: "PATCH",
    path: "/api/workspace",
    body: z.object({ name: z.string().trim().min(1).max(100) }),
    response: z.object({ ok: z.literal(true) }),
  }),

  /** Plan limits and what the workspace has used this billing period. */
  getUsage: endpoint({
    method: "GET",
    path: "/api/usage",
    response: usageSchema,
  }),

  listMembers: endpoint({
    method: "GET",
    path: "/api/team",
    response: z.object({ members: z.array(memberSchema), invites: z.array(inviteSchema) }),
  }),

  /** Owners and admins only. Returns a link to send to the person (no email is sent yet). */
  inviteMember: endpoint({
    method: "POST",
    path: "/api/team/invites",
    body: z.object({
      email: z.string().trim().toLowerCase().pipe(z.email()),
      role: z.enum(WORKSPACE_ROLES).exclude(["owner"]).default("member"),
    }),
    response: z.object({ invite: inviteSchema }),
  }),

  revokeInvite: endpoint({
    method: "DELETE",
    path: "/api/team/invites/:id",
    params: idParams,
    response: z.object({ ok: z.literal(true) }),
  }),

  updateMemberRole: endpoint({
    method: "PATCH",
    path: "/api/team/members/:userId",
    params: z.object({ userId: z.string() }),
    body: z.object({ role: z.enum(WORKSPACE_ROLES) }),
    response: z.object({ ok: z.literal(true) }),
  }),

  /** Remove someone from the workspace. Members can remove themselves (leave). */
  removeMember: endpoint({
    method: "DELETE",
    path: "/api/team/members/:userId",
    params: z.object({ userId: z.string() }),
    response: z.object({ ok: z.literal(true) }),
  }),

  /** Public: who is inviting, for the invite page. */
  getInvite: endpoint({
    method: "GET",
    path: "/api/public/invites/:token",
    params: z.object({ token: z.string() }),
    response: z.object({
      workspaceName: z.string(),
      email: z.string(),
      role: z.enum(WORKSPACE_ROLES),
      expired: z.boolean(),
      branding: brandingSchema.nullable(),
    }),
  }),

  /** Signed in: joins the workspace from an invite link and makes it active. */
  acceptInvite: endpoint({
    method: "POST",
    path: "/api/team/invites/accept",
    body: z.object({ token: z.string() }),
    response: z.object({ workspaceId: z.string() }),
  }),

  // --- Clients and brand kits (agency) ---

  listClients: endpoint({
    method: "GET",
    path: "/api/clients",
    response: z.object({ clients: z.array(clientSchema) }),
  }),

  createClient: endpoint({
    method: "POST",
    path: "/api/clients",
    body: z.object({
      name: z.string().trim().min(1).max(100),
      brandKit: brandKitSchema.optional(),
      businessProfile: businessProfileSchema.optional(),
      requireApproval: z.boolean().optional(),
    }),
    response: z.object({ client: clientSchema }),
  }),

  updateClient: endpoint({
    method: "PATCH",
    path: "/api/clients/:id",
    params: idParams,
    body: z.object({
      name: z.string().trim().min(1).max(100).optional(),
      brandKit: brandKitSchema.optional(),
      businessProfile: businessProfileSchema.optional(),
      requireApproval: z.boolean().optional(),
      /** Archived clients don't count toward the plan and can't get new uploads. */
      archived: z.boolean().optional(),
    }),
    response: z.object({ client: clientSchema }),
  }),

  /**
   * Presigned upload for a logo (PNG, JPEG or WebP) or caption font (TTF/OTF).
   * PUT the file to uploadUrl, then save `key` on the brand kit or white-label settings.
   */
  createBrandAssetUpload: endpoint({
    method: "POST",
    path: "/api/brand-assets",
    body: z.object({
      kind: z.enum(BRAND_ASSET_KINDS),
      filename: z.string().min(1).max(200),
      contentType: z.string().min(1).max(100),
      sizeBytes: z.number().int().positive(),
    }),
    response: z.object({ key: z.string(), uploadUrl: z.string() }),
  }),

  /** The link a client uses to review and approve clips, without signing in. */
  getClientReviewLink: endpoint({
    method: "GET",
    path: "/api/clients/:id/review-link",
    params: idParams,
    response: z.object({ url: z.string() }),
  }),

  /** Makes a new review link; the old one stops working. */
  resetClientReviewLink: endpoint({
    method: "POST",
    path: "/api/clients/:id/review-link",
    params: idParams,
    response: z.object({ url: z.string() }),
  }),

  // --- Approvals ---

  /** Clips waiting on or decided by clients, newest first. */
  listApprovals: endpoint({
    method: "GET",
    path: "/api/approvals",
    response: z.object({
      clips: z.array(clipSchema.extend({ videoTitle: z.string(), clientName: z.string().nullable() })),
    }),
  }),

  /** Sends clips to their client for review (status pending). */
  requestApproval: endpoint({
    method: "POST",
    path: "/api/approvals/request",
    body: z.object({ clipIds: z.array(z.string()).min(1).max(200) }),
    response: z.object({ clips: z.array(clipSchema) }),
  }),

  /** Owners and admins: record a decision on the client's behalf (e.g. they approved by email). */
  setClipApproval: endpoint({
    method: "POST",
    path: "/api/clips/:id/approval",
    params: idParams,
    body: z.object({
      decision: z.enum(["approve", "request_changes", "reset"]),
      note: z.string().max(2000).optional(),
    }),
    response: z.object({ clip: clipSchema }),
  }),

  /** Public, by review link: the client's clips to review. */
  getReview: endpoint({
    method: "GET",
    path: "/api/public/review/:token",
    params: z.object({ token: z.string() }),
    response: z.object({
      clientName: z.string(),
      agencyName: z.string(),
      branding: brandingSchema.nullable(),
      clips: z.array(reviewClipSchema),
    }),
  }),

  /** Public, by review link: approve a clip or ask for changes. */
  submitReview: endpoint({
    method: "POST",
    path: "/api/public/review/:token",
    params: z.object({ token: z.string() }),
    body: z.object({
      clipId: z.string(),
      decision: z.enum(["approve", "request_changes"]),
      note: z.string().max(2000).optional(),
      reviewerName: z.string().trim().min(1).max(100),
    }),
    response: z.object({ clip: reviewClipSchema }),
  }),

  // --- White-label (agency plan) ---

  getWhiteLabel: endpoint({
    method: "GET",
    path: "/api/white-label",
    response: whiteLabelSchema,
  }),

  updateWhiteLabel: endpoint({
    method: "PATCH",
    path: "/api/white-label",
    body: z.object({
      brandName: z.string().trim().max(100).nullable().optional(),
      logoKey: z.string().nullable().optional(),
      accentColor: z
        .string()
        .regex(/^#[0-9a-fA-F]{6}$/, "Use a hex colour like #6D5BFF")
        .nullable()
        .optional(),
      hidePoweredBy: z.boolean().optional(),
      /** e.g. clips.youragency.com. Null removes it. */
      customDomain: z
        .string()
        .trim()
        .toLowerCase()
        .regex(/^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/, "Enter a domain like clips.youragency.com")
        .nullable()
        .optional(),
    }),
    response: whiteLabelSchema,
  }),

  /** Checks the DNS records for the custom domain and marks it verified. */
  verifyCustomDomain: endpoint({
    method: "POST",
    path: "/api/white-label/verify-domain",
    response: whiteLabelSchema.extend({ problems: z.array(z.string()) }),
  }),

  /** Public: branding for a custom domain, so sign-in pages can show the agency's look. */
  getPublicBranding: endpoint({
    method: "GET",
    path: "/api/public/branding/:host",
    params: z.object({ host: z.string() }),
    response: z.object({ branding: brandingSchema.nullable() }),
  }),

  // --- Videos ---

  /**
   * Step 1 of an upload: creates the video row and returns a presigned URL.
   * The browser PUTs the file straight to storage, then calls completeUpload.
   */
  createUpload: endpoint({
    method: "POST",
    path: "/api/videos",
    body: z.object({
      filename: z.string().min(1),
      contentType: z.string().regex(/^video\//, "Must be a video file"),
      sizeBytes: z.number().int().positive(),
      title: z.string().min(1).max(200).optional(),
      /** Upload for this agency client; their brand kit is applied to the clips. */
      clientId: z.string().optional(),
    }),
    response: z.object({ video: videoSchema, uploadUrl: z.string() }),
  }),

  /**
   * Step 2 of an upload: marks the file as uploaded and starts processing.
   * `shortClipSec` is the target length for short clips (slider in the uploader).
   */
  completeUpload: endpoint({
    method: "POST",
    path: "/api/videos/:id/complete",
    params: idParams,
    body: z
      .object({ shortClipSec: z.number().int().min(SHORT_LENGTH.minSec).max(SHORT_LENGTH.maxSec).optional() })
      .optional(),
    response: z.object({ video: videoSchema }),
  }),

  /**
   * Re-picks a ready video's shorts at a new target length and renders them.
   * Long edits are kept, and so are shorts that are scheduled or posted.
   * 409 while the video is still processing.
   */
  regenerateShorts: endpoint({
    method: "POST",
    path: "/api/videos/:id/regenerate-shorts",
    params: idParams,
    body: z.object({ shortClipSec: z.number().int().min(SHORT_LENGTH.minSec).max(SHORT_LENGTH.maxSec) }),
    response: z.object({ video: videoSchema }),
  }),

  listVideos: endpoint({
    method: "GET",
    path: "/api/videos",
    response: z.object({ videos: z.array(videoSchema) }),
  }),

  getVideo: endpoint({
    method: "GET",
    path: "/api/videos/:id",
    params: idParams,
    response: z.object({
      video: videoSchema,
      clips: z.array(clipSchema),
      sourceUrl: z.string().nullable(),
    }),
  }),

  deleteVideo: endpoint({
    method: "DELETE",
    path: "/api/videos/:id",
    params: idParams,
    response: z.object({ ok: z.literal(true) }),
  }),

  getTranscript: endpoint({
    method: "GET",
    path: "/api/videos/:id/transcript",
    params: idParams,
    response: z.object({
      language: z.string().nullable(),
      segments: z.array(transcriptSegmentSchema),
    }),
  }),

  // --- Clips ---

  updateClip: endpoint({
    method: "PATCH",
    path: "/api/clips/:id",
    params: idParams,
    body: z.object({
      title: z.string().min(1).max(200).optional(),
      description: z.string().max(5000).nullable().optional(),
      startSec: z.number().nonnegative().optional(),
      endSec: z.number().positive().optional(),
      captionsEnabled: z.boolean().optional(),
      captionStyle: captionStyleSchema.nullable().optional(),
    }),
    response: z.object({ clip: clipSchema }),
  }),

  /** Re-renders a clip after edits. */
  renderClip: endpoint({
    method: "POST",
    path: "/api/clips/:id/render",
    params: idParams,
    response: z.object({ clip: clipSchema }),
  }),

  getClipDownload: endpoint({
    method: "GET",
    path: "/api/clips/:id/download",
    params: idParams,
    response: z.object({ url: z.string() }),
  }),

  // --- Business profile and image ads ---

  /** The workspace's own business details (agency clients keep theirs on the client). */
  getBusinessProfile: endpoint({
    method: "GET",
    path: "/api/business-profile",
    /** logoUrl: presigned preview of profile.logoKey. */
    response: z.object({ profile: businessProfileSchema.nullable(), logoUrl: z.string().nullable() }),
  }),

  updateBusinessProfile: endpoint({
    method: "PATCH",
    path: "/api/business-profile",
    body: z.object({ profile: businessProfileSchema }),
    response: z.object({ profile: businessProfileSchema }),
  }),

  /** Ads for the workspace, newest first. Filter by client in the browser. */
  listAds: endpoint({
    method: "GET",
    path: "/api/ads",
    response: z.object({ ads: z.array(adSchema) }),
  }),

  /**
   * Makes `count` ad ideas from the business profile, each rendered in every
   * requested format. Returns the new ads as pending; poll listAds.
   * 400 no_profile when the business (or client) has no profile yet.
   */
  generateAds: endpoint({
    method: "POST",
    path: "/api/ads",
    body: z.object({
      /** Make ads for this agency client. Absent = the workspace's own business. */
      clientId: z.string().optional(),
      count: z.number().int().min(1).max(6).default(3),
      formats: z.array(z.enum(AD_FORMATS)).min(1).max(3),
      /** Optional focus for this batch, e.g. "Black Friday 20% off". */
      brief: z.string().trim().max(500).optional(),
    }),
    response: z.object({ ads: z.array(adSchema) }),
  }),

  deleteAd: endpoint({
    method: "DELETE",
    path: "/api/ads/:id",
    params: idParams,
    response: z.object({ ok: z.literal(true) }),
  }),

  getAdDownload: endpoint({
    method: "GET",
    path: "/api/ads/:id/download",
    params: idParams,
    response: z.object({ url: z.string() }),
  }),

  // --- Social posting (owned by the integrations thread) ---

  listSocialAccounts: endpoint({
    method: "GET",
    path: "/api/social-accounts",
    response: z.object({ accounts: z.array(socialAccountSchema) }),
  }),

  /** Returns the platform's OAuth URL; the browser redirects there. */
  connectSocialAccount: endpoint({
    method: "POST",
    path: "/api/social-accounts/connect",
    body: z.object({
      platform: z.enum(PLATFORMS),
      /** Connect the account for this agency client. */
      clientId: z.string().optional(),
    }),
    response: z.object({ authorizeUrl: z.string() }),
  }),

  /** Move a connected account to a client (or back to the workspace with null). */
  updateSocialAccount: endpoint({
    method: "PATCH",
    path: "/api/social-accounts/:id",
    params: idParams,
    body: z.object({ clientId: z.string().nullable() }),
    response: z.object({ account: socialAccountSchema }),
  }),

  disconnectSocialAccount: endpoint({
    method: "DELETE",
    path: "/api/social-accounts/:id",
    params: idParams,
    response: z.object({ ok: z.literal(true) }),
  }),

  /** Live posting limits for a TikTok account. Call when the posting screen opens. */
  getTikTokCreatorInfo: endpoint({
    method: "GET",
    path: "/api/social-accounts/:id/tiktok-creator-info",
    params: idParams,
    response: tiktokCreatorInfoSchema,
  }),

  listPosts: endpoint({
    method: "GET",
    path: "/api/posts",
    response: z.object({ posts: z.array(scheduledPostSchema) }),
  }),

  schedulePost: endpoint({
    method: "POST",
    path: "/api/posts",
    body: z.object({
      clipId: z.string(),
      socialAccountId: z.string(),
      caption: z.string().max(5000),
      /** Omit to publish now. */
      scheduledFor: isoDate.optional(),
      /** Only for TikTok accounts. Strongly recommended there: TikTok's audit requires the user to pick these. */
      tiktok: tiktokPostOptionsSchema.optional(),
    }),
    response: z.object({ post: scheduledPostSchema }),
  }),

  cancelPost: endpoint({
    method: "DELETE",
    path: "/api/posts/:id",
    params: idParams,
    response: z.object({ ok: z.literal(true) }),
  }),

  // --- Billing (owned by the integrations thread) ---

  createCheckoutSession: endpoint({
    method: "POST",
    path: "/api/billing/checkout",
    body: z.object({ plan: z.enum(PLANS).exclude(["free"]) }),
    response: z.object({ url: z.string() }),
  }),

  createBillingPortalSession: endpoint({
    method: "POST",
    path: "/api/billing/portal",
    response: z.object({ url: z.string() }),
  }),
} as const;

export type Contract = typeof contract;
export type EndpointName = keyof Contract;

export type ParamsOf<N extends EndpointName> = Contract[N] extends { params: infer P extends z.ZodType }
  ? z.infer<P>
  : never;
export type BodyOf<N extends EndpointName> = Contract[N] extends { body: infer B extends z.ZodType }
  ? z.infer<B>
  : never;
export type ResponseOf<N extends EndpointName> = z.infer<Contract[N]["response"]>;

/** Standard error body for every non-2xx response. */
export const apiErrorSchema = z.object({
  error: z.object({ code: z.string(), message: z.string() }),
});
export type ApiErrorBody = z.infer<typeof apiErrorSchema>;

export type Video = z.infer<typeof videoSchema>;
export type Clip = z.infer<typeof clipSchema>;
export type CaptionStyle = z.infer<typeof captionStyleSchema>;
export type TranscriptSegment = z.infer<typeof transcriptSegmentSchema>;
export type SocialAccount = z.infer<typeof socialAccountSchema>;
export type ScheduledPost = z.infer<typeof scheduledPostSchema>;
export type TikTokPostOptions = z.infer<typeof tiktokPostOptionsSchema>;
export type TikTokCreatorInfo = z.infer<typeof tiktokCreatorInfoSchema>;
export type User = z.infer<typeof userSchema>;
export type Branding = z.infer<typeof brandingSchema>;
export type BrandKit = z.infer<typeof brandKitSchema>;
export type BusinessProfile = z.infer<typeof businessProfileSchema>;
export type Ad = z.infer<typeof adSchema>;
export type ClientBrand = z.infer<typeof clientSchema>;
export type Member = z.infer<typeof memberSchema>;
export type Invite = z.infer<typeof inviteSchema>;
export type Usage = z.infer<typeof usageSchema>;
export type WhiteLabel = z.infer<typeof whiteLabelSchema>;
export type ReviewClip = z.infer<typeof reviewClipSchema>;
export type Workspace = z.infer<typeof workspaceSchema>;
