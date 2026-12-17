/**
 * The publish-post job: uploads one rendered clip to one social account and
 * records the outcome on scheduled_post.
 *
 * Status flow: scheduled -> publishing -> published | failed.
 * Between retries the post goes back to "scheduled" (with the last error), so it can still be cancelled.
 */
import { UnrecoverableError, type Job } from "bullmq";
import { eq, schema, type Db } from "@c4y/db";
import { PLAN_LIMITS, type PublishPostJob } from "@c4y/shared";
import type { WorkerEnv } from "../env.js";
import type { Storage } from "../storage.js";
import { PublishError } from "./http.js";
import { publishInstagram } from "./instagram.js";
import { publishTikTok } from "./tiktok.js";
import { getAccessToken } from "./tokens.js";
import type { PublishInput, PublishResult } from "./types.js";
import { publishYouTube } from "./youtube.js";

export interface PublishDeps {
  env: WorkerEnv;
  db: Db;
  storage: Storage;
  log: (msg: string) => void;
}

const publishers: Record<PublishInput["account"]["platform"], (i: PublishInput) => Promise<PublishResult>> = {
  youtube: publishYouTube,
  tiktok: publishTikTok,
  instagram: publishInstagram,
};

export async function publishPost(deps: PublishDeps, job: Pick<Job<PublishPostJob>, "data" | "attemptsMade" | "opts">) {
  const { db, storage, env, log } = deps;
  const postId = job.data.postId;
  const [row] = await db
    .select({ post: schema.scheduledPost, account: schema.socialAccount, clip: schema.clip })
    .from(schema.scheduledPost)
    .innerJoin(schema.socialAccount, eq(schema.socialAccount.id, schema.scheduledPost.socialAccountId))
    .innerJoin(schema.clip, eq(schema.clip.id, schema.scheduledPost.clipId))
    .where(eq(schema.scheduledPost.id, postId));

  // Deleted (account disconnected, clip deleted) or already handled: nothing to do.
  if (!row) return log(`post ${postId} no longer exists, skipping`);
  const { post, account, clip } = row;
  if (post.status !== "scheduled" && post.status !== "publishing") {
    return log(`post ${postId} is ${post.status}, skipping`);
  }
  // In case a job runs early (e.g. queue restored from a backup), wait for the real time.
  if (post.scheduledFor.getTime() > Date.now() + 60_000) {
    throw new Error(`post ${postId} is not due until ${post.scheduledFor.toISOString()}`);
  }

  const setPost = (values: Partial<typeof schema.scheduledPost.$inferInsert>) =>
    db.update(schema.scheduledPost).set(values).where(eq(schema.scheduledPost.id, postId));

  // Safety net: the API only queues approved clips, but the clip may have been edited
  // (sending it back to the client) after this job was queued. Approving it re-queues the post.
  if (clip.clientId && clip.approvalStatus !== "approved") {
    const [c] = await db
      .select({ requireApproval: schema.client.requireApproval, plan: schema.workspace.plan })
      .from(schema.client)
      .innerJoin(schema.workspace, eq(schema.workspace.id, schema.client.workspaceId))
      .where(eq(schema.client.id, clip.clientId));
    if (c?.requireApproval && PLAN_LIMITS[c.plan].approvals) {
      await setPost({ status: "awaiting_approval" });
      return log(`post ${postId} held: clip ${clip.id} is waiting for client approval`);
    }
  }

  await setPost({ status: "publishing", attempts: post.attempts + 1, error: null });
  try {
    if (clip.status !== "ready" || !clip.outputKey) throw new PublishError("The clip is not rendered", false);
    const accessToken = await getAccessToken({ env, db }, account);
    const result = await publishers[account.platform]({
      env,
      accessToken,
      account,
      clip,
      caption: post.caption,
      tiktokOptions: post.tiktokOptions ?? null,
      videoUrl: await storage.readUrl(clip.outputKey),
      externalPostId: post.externalPostId,
      saveProgress: (externalPostId) => setPost({ externalPostId }).then(() => undefined),
      log,
    });
    await setPost({
      status: "published",
      externalPostId: result.externalPostId,
      publishedUrl: result.publishedUrl,
      error: null,
    });
    log(`post ${postId} published to ${account.platform}: ${result.publishedUrl ?? result.externalPostId}`);
  } catch (err) {
    const retryable = !(err instanceof PublishError) || err.retryable;
    const lastAttempt = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
    const message = (err as Error).message.slice(0, 1000);
    await setPost({ status: retryable && !lastAttempt ? "scheduled" : "failed", error: message });
    if (!retryable) throw new UnrecoverableError(message);
    throw err;
  }
}
