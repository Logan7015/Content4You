/**
 * Client approval of clips (agency workflow).
 *
 * A clip for a client whose `requireApproval` is on can't be posted until it is
 * approved. Posts scheduled before then are saved as `awaiting_approval` and
 * not queued; approving the clip releases them (immediately if their time has
 * passed). Asking for changes or editing the clip keeps them held.
 */
import { and, eq, schema, sql } from "@c4y/db";
import { PLAN_LIMITS, QUEUES, type ApprovalStatus } from "@c4y/shared";
import type { AppContext } from "./context.js";

type ClipRow = typeof schema.clip.$inferSelect;

/** True when posting this clip has to wait for the client's approval. */
export async function clipNeedsApproval(ctx: AppContext, clip: Pick<ClipRow, "clientId" | "approvalStatus" | "workspaceId">) {
  if (!clip.clientId || clip.approvalStatus === "approved") return false;
  const [row] = await ctx.db
    .select({ requireApproval: schema.client.requireApproval, plan: schema.workspace.plan })
    .from(schema.client)
    .innerJoin(schema.workspace, eq(schema.workspace.id, schema.client.workspaceId))
    .where(and(eq(schema.client.id, clip.clientId), eq(schema.client.workspaceId, clip.workspaceId)));
  // A workspace that downgraded off approvals posts normally.
  return !!row && row.requireApproval && PLAN_LIMITS[row.plan].approvals;
}

/** Queues every post that was waiting for this clip's approval. */
export async function releaseHeldPosts(ctx: AppContext, workspaceId: string, clipId: string) {
  const released = await ctx.db
    .update(schema.scheduledPost)
    .set({ status: "scheduled", scheduledFor: sql`greatest(${schema.scheduledPost.scheduledFor}, now())` })
    .where(
      and(
        eq(schema.scheduledPost.workspaceId, workspaceId),
        eq(schema.scheduledPost.clipId, clipId),
        eq(schema.scheduledPost.status, "awaiting_approval"),
      ),
    )
    .returning({ id: schema.scheduledPost.id, scheduledFor: schema.scheduledPost.scheduledFor });
  for (const p of released) {
    await ctx.queues.enqueue(
      QUEUES.publishPost,
      { postId: p.id },
      // Fresh job id: a post held by the worker already has a finished job under its own id.
      { delayMs: Math.max(0, p.scheduledFor.getTime() - Date.now()), jobId: `${p.id}-approved-${Date.now()}` },
    );
  }
  return released.length;
}

export type Decision = "approve" | "request_changes" | "reset";

const STATUS_FOR: Record<Decision, ApprovalStatus> = {
  approve: "approved",
  request_changes: "changes_requested",
  reset: "not_requested",
};

/** Records a decision on a clip (already checked to belong to workspaceId) and releases held posts on approval. */
export async function decideClip(
  ctx: AppContext,
  workspaceId: string,
  clipId: string,
  decision: Decision,
  by: string | null,
  note?: string | null,
) {
  const [clip] = await ctx.db
    .update(schema.clip)
    .set({
      approvalStatus: STATUS_FOR[decision],
      approvalNote: decision === "request_changes" ? (note?.trim() || null) : null,
      approvalBy: decision === "reset" ? null : by,
      approvalUpdatedAt: new Date(),
    })
    .where(and(eq(schema.clip.id, clipId), eq(schema.clip.workspaceId, workspaceId)))
    .returning();
  if (clip && decision === "approve") await releaseHeldPosts(ctx, workspaceId, clipId);
  return clip;
}
