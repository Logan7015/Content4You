/**
 * Plan limits: what a workspace has used this billing period versus what its
 * plan allows (PLAN_LIMITS in @c4y/shared). Usage is computed from the data
 * itself, so there is no counter to drift or reset.
 */
import { and, count, eq, gte, isNull, ne, schema, sql } from "@c4y/db";
import { PLAN_LIMITS, extraClients, hasPlan, minutesAllowed, type Plan, type Usage } from "@c4y/shared";
import type { AppContext } from "./context.js";
import { hasPaidAccess } from "./integrations/billing.js";
import { HttpError } from "./lib/http.js";

/**
 * The current billing period. Paid workspaces follow their Stripe period
 * (assumed monthly); everyone else uses the calendar month in UTC.
 */
export function billingPeriod(
  sub: { status: Parameters<typeof hasPaidAccess>[0]; currentPeriodEnd: Date | null } | null | undefined,
  now = new Date(),
): { start: Date; end: Date } {
  if (sub && hasPaidAccess(sub.status) && sub.currentPeriodEnd && sub.currentPeriodEnd > now) {
    const end = sub.currentPeriodEnd;
    const start = new Date(end);
    start.setUTCMonth(start.getUTCMonth() - 1);
    if (start <= now) return { start, end };
  }
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return { start, end };
}

export async function getUsage(ctx: AppContext, workspaceId: string): Promise<Usage> {
  const { db } = ctx;
  const [row] = await db
    .select({ plan: schema.workspace.plan, sub: schema.subscription })
    .from(schema.workspace)
    .leftJoin(schema.subscription, eq(schema.subscription.workspaceId, schema.workspace.id))
    .where(eq(schema.workspace.id, workspaceId));
  if (!row) throw new HttpError(404, "not_found", "Workspace not found");
  const plan: Plan = row.plan;
  const limits = PLAN_LIMITS[plan];
  const period = billingPeriod(row.sub);

  const [[minutes], [clients], [members], [invites], [ads]] = await Promise.all([
    db
      .select({ sec: sql<number>`coalesce(sum(${schema.video.durationSec}), 0)` })
      .from(schema.video)
      .where(
        and(
          eq(schema.video.workspaceId, workspaceId),
          gte(schema.video.createdAt, period.start),
          ne(schema.video.status, "failed"),
        ),
      ),
    db
      .select({ n: count() })
      .from(schema.client)
      .where(and(eq(schema.client.workspaceId, workspaceId), isNull(schema.client.archivedAt))),
    db.select({ n: count() }).from(schema.workspaceMember).where(eq(schema.workspaceMember.workspaceId, workspaceId)),
    db
      .select({ n: count() })
      .from(schema.workspaceInvite)
      .where(
        and(
          eq(schema.workspaceInvite.workspaceId, workspaceId),
          isNull(schema.workspaceInvite.acceptedAt),
          gte(schema.workspaceInvite.expiresAt, new Date()),
        ),
      ),
    db
      .select({ n: count() })
      .from(schema.ad)
      .where(and(eq(schema.ad.workspaceId, workspaceId), gte(schema.ad.createdAt, period.start), ne(schema.ad.status, "failed"))),
  ]);

  const activeClients = Number(clients?.n ?? 0);
  return {
    plan,
    periodStart: period.start.toISOString(),
    periodEnd: period.end.toISOString(),
    minutesUsed: Math.round((Number(minutes?.sec ?? 0) / 60) * 10) / 10,
    minutesAllowed: minutesAllowed(plan, activeClients),
    clients: activeClients,
    maxClients: limits.maxClients,
    includedClients: limits.includedClients,
    extraClients: extraClients(plan, activeClients),
    seatsUsed: Number(members?.n ?? 0) + Number(invites?.n ?? 0),
    seats: limits.seats,
    approvals: limits.approvals,
    whiteLabel: limits.whiteLabel,
    adsUsed: Number(ads?.n ?? 0),
    adsAllowed: limits.adsPerMonth,
  };
}

/** 402 with code plan_limit: the web app shows an upgrade prompt for it. */
export const planLimit = (message: string) => new HttpError(402, "plan_limit", message);

/** Throws unless the plan is a paid one. There is no free tier. */
export function assertHasPlan(plan: Plan) {
  if (!hasPlan(plan)) throw planLimit("Choose a plan to start creating.");
}

/** For routes that make or post content but don't count against a limit. */
export async function requirePlan(ctx: AppContext, workspaceId: string) {
  const [ws] = await ctx.db.select({ plan: schema.workspace.plan }).from(schema.workspace).where(eq(schema.workspace.id, workspaceId));
  if (!ws) throw new HttpError(404, "not_found", "Workspace not found");
  assertHasPlan(ws.plan);
}

export function assertCanUpload(usage: Usage) {
  assertHasPlan(usage.plan);
  if (usage.minutesUsed >= usage.minutesAllowed) {
    throw planLimit(
      `You've used all ${usage.minutesAllowed} minutes of uploads on your plan this month. Upgrade or wait until ${usage.periodEnd.slice(0, 10)}.`,
    );
  }
}

export function assertCanAddClient(usage: Usage) {
  assertHasPlan(usage.plan);
  if (usage.maxClients !== null && usage.clients >= usage.maxClients) {
    throw planLimit(
      `Your plan includes ${usage.maxClients} client${usage.maxClients === 1 ? "" : "s"}. Upgrade to an Agency plan to add more.`,
    );
  }
}

export function assertCanInvite(usage: Usage) {
  assertHasPlan(usage.plan);
  if (usage.seatsUsed >= usage.seats) {
    throw planLimit(`Your plan includes ${usage.seats} team seat${usage.seats === 1 ? "" : "s"}. Upgrade to add more people.`);
  }
}

export function assertFeature(usage: Usage, feature: "approvals" | "whiteLabel") {
  if (!usage[feature]) {
    throw planLimit(
      feature === "approvals"
        ? "Client approvals are on the Pro and Agency plans."
        : "White-label branding and custom domains are on the Agency Pro plan.",
    );
  }
}

/** `adding` = how many ad images this request would make. */
export function assertCanMakeAds(usage: Usage, adding: number) {
  assertHasPlan(usage.plan);
  const used = usage.adsUsed ?? 0;
  const allowed = usage.adsAllowed ?? 0;
  if (used + adding > allowed) {
    const left = Math.max(0, allowed - used);
    throw planLimit(
      left === 0
        ? `You've made all ${allowed} image ads on your plan this month. Upgrade or wait until ${usage.periodEnd.slice(0, 10)}.`
        : `That would make ${adding} ads but your plan has ${left} left this month. Pick fewer ideas or sizes, or upgrade.`,
    );
  }
}
