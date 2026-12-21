import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().default("us-east-1"),
  S3_BUCKET: z.string().min(1),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
  S3_FORCE_PATH_STYLE: z
    .string()
    .optional()
    .transform((v) => v === "true"),
  WORKER_CONCURRENCY: z.coerce.number().default(2),
  FFMPEG_PATH: z.string().default("ffmpeg"),
  FFPROBE_PATH: z.string().default("ffprobe"),
  /** OpenAI: makes the pictures for image ads. Without it, ads use a plain branded background. */
  OPENAI_API_KEY: z.string().optional(),
  IMAGE_AI_MODEL: z.string().default("gpt-image-2"),
  /** low (~$0.01), medium (~$0.05) or high (~$0.21) per 1024px image at list price, Oct 2026. */
  IMAGE_AI_QUALITY: z.enum(["low", "medium", "high"]).default("medium"),
  /** Claude: picks clips and tracks the speaker for 9:16 reframing. Without it, placeholder clips + center crop. */
  ANTHROPIC_API_KEY: z.string().optional(),
  CLIP_AI_MODEL: z.string().default("claude-opus-5-5"),
  /** Deepgram: speech to text with word timestamps. Without it, no transcript and no captions. */
  DEEPGRAM_API_KEY: z.string().optional(),

  // --- Publishing (integrations). Needed to refresh tokens and upload. ---
  TOKEN_ENCRYPTION_KEY: z.string().optional(),
  YOUTUBE_CLIENT_ID: z.string().optional(),
  YOUTUBE_CLIENT_SECRET: z.string().optional(),
  TIKTOK_CLIENT_KEY: z.string().optional(),
  TIKTOK_CLIENT_SECRET: z.string().optional(),
  INSTAGRAM_GRAPH_VERSION: z.string().default("v24.0"),
  PUBLISH_CONCURRENCY: z.coerce.number().default(3),
});

export type WorkerEnv = z.infer<typeof schema>;

export function loadEnv(): WorkerEnv {
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    console.error("Invalid environment variables. Did you copy .env.example to .env?");
    console.error(z.prettifyError(parsed.error));
    process.exit(1);
  }
  return parsed.data;
}
