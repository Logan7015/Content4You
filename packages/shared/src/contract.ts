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
  CLIP_KINDS,
  CLIP_STATUSES,
  PLANS,
  PLATFORMS,
  POST_STATUSES,
  SUBSCRIPTION_STATUSES,
  VIDEO_STATUSES,
  WORKSPACE_ROLES,
} from "./enums";

// ---------- Shared shapes ----------

const isoDate = z.string(); // ISO-8601 timestamps travel as strings

export const userSchema = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string(),
  image: z.string().nullable(),
});

export const workspaceSchema = z.object({
  id: z.string(),
  name: z.string(),
  role: z.enum(WORKSPACE_ROLES),
  plan: z.enum(PLANS),
  subscriptionStatus: z.enum(SUBSCRIPTION_STATUSES).nullable(),
});

export const videoSchema = z.object({
  id: z.string(),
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
  platform: z.enum(PLATFORMS),
  displayName: z.string(),
  connectedAt: isoDate,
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
    }),
    response: z.object({ video: videoSchema, uploadUrl: z.string() }),
  }),

  /** Step 2 of an upload: marks the file as uploaded and starts processing. */
  completeUpload: endpoint({
    method: "POST",
    path: "/api/videos/:id/complete",
    params: idParams,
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
    body: z.object({ platform: z.enum(PLATFORMS) }),
    response: z.object({ authorizeUrl: z.string() }),
  }),

  disconnectSocialAccount: endpoint({
    method: "DELETE",
    path: "/api/social-accounts/:id",
    params: idParams,
    response: z.object({ ok: z.literal(true) }),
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
export type User = z.infer<typeof userSchema>;
export type Workspace = z.infer<typeof workspaceSchema>;
