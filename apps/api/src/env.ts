import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  API_PORT: z.coerce.number().default(4000),
  API_URL: z.string().url().default("http://localhost:4000"),
  WEB_URL: z.string().url().default("http://localhost:3000"),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  BETTER_AUTH_SECRET: z.string().min(16),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  /** Resend API key for password reset emails. Without it they are printed to the console on localhost, and off elsewhere. */
  RESEND_API_KEY: z.string().optional(),
  /** Sender on a domain verified in Resend, e.g. "Content4You <no-reply@content4you.app>". */
  EMAIL_FROM: z.string().optional(),
  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().default("us-east-1"),
  S3_BUCKET: z.string().min(1),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
  S3_FORCE_PATH_STYLE: z
    .string()
    .optional()
    .transform((v) => v === "true"),

  // --- Integrations (all optional: each feature returns 503 until its keys are set) ---
  /** 32 random bytes, base64. Encrypts social OAuth tokens at rest. */
  TOKEN_ENCRYPTION_KEY: z.string().optional(),
  /** Public origin the platforms redirect back to. Defaults to WEB_URL (which proxies /api/*). Must be https for TikTok and Instagram. */
  OAUTH_REDIRECT_BASE_URL: z.preprocess((v) => (v === "" ? undefined : v), z.string().url().optional()),
  YOUTUBE_CLIENT_ID: z.string().optional(),
  YOUTUBE_CLIENT_SECRET: z.string().optional(),
  TIKTOK_CLIENT_KEY: z.string().optional(),
  TIKTOK_CLIENT_SECRET: z.string().optional(),
  INSTAGRAM_APP_ID: z.string().optional(),
  INSTAGRAM_APP_SECRET: z.string().optional(),
  INSTAGRAM_GRAPH_VERSION: z.string().default("v24.0"),
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  STRIPE_PRICE_STARTER: z.string().optional(),
  STRIPE_PRICE_PRO: z.string().optional(),
  STRIPE_PRICE_AGENCY: z.string().optional(),
  STRIPE_PRICE_AGENCY_PRO: z.string().optional(),
  /** Recurring per-unit price for each client over the agency plans' included number (same price on Agency and Agency Pro). */
  STRIPE_PRICE_AGENCY_EXTRA_CLIENT: z.string().optional(),
  /** Hostname agencies point their custom domain's CNAME at (where the web app is served). */
  CUSTOM_DOMAIN_CNAME_TARGET: z.string().optional(),
  /** Free trial length for new subscriptions; 0 disables trials. */
  STRIPE_TRIAL_DAYS: z.coerce.number().int().nonnegative().default(0),
  /**
   * Turn on Stripe Tax in Checkout. Only set this once Stripe Tax is set up with an
   * active registration: before that Stripe silently collects no tax.
   */
  STRIPE_AUTOMATIC_TAX: z
    .enum(["true", "false", ""])
    .optional()
    .transform((v) => v === "true"),
  /** Billing Portal configuration (bpc_...) made by `pnpm stripe:setup`. Empty = the account's default. */
  STRIPE_PORTAL_CONFIGURATION: z.string().optional(),
});

export type Env = z.infer<typeof schema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    console.error("Invalid environment variables. Did you copy .env.example to .env?");
    console.error(z.prettifyError(parsed.error));
    process.exit(1);
  }
  return parsed.data;
}
