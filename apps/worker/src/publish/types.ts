import type { schema } from "@c4y/db";
import type { TikTokPostOptions } from "@c4y/shared";
import type { WorkerEnv } from "../env.js";

export interface PublishInput {
  env: WorkerEnv;
  accessToken: string;
  account: typeof schema.socialAccount.$inferSelect;
  clip: typeof schema.clip.$inferSelect;
  caption: string;
  /** TikTok privacy / interaction settings the user chose; null to use safe defaults. */
  tiktokOptions: TikTokPostOptions | null;
  /** Presigned GET URL of the rendered MP4. */
  videoUrl: string;
  /** Set if an earlier attempt got as far as the platform accepting the upload. */
  externalPostId: string | null;
  /** Records platform-side progress so a retry resumes instead of posting twice. */
  saveProgress(externalPostId: string): Promise<void>;
  log(msg: string): void;
}

export interface PublishResult {
  externalPostId: string;
  publishedUrl: string | null;
}
