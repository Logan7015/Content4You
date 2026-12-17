/**
 * Stripe subscription billing: plan <-> price mapping and syncing a Stripe
 * subscription into our `subscription` table and `workspace.plan`.
 *
 * Stripe is the source of truth. Every webhook re-reads the subscription from
 * Stripe and writes its current state, so out-of-order or repeated events are harmless.
 */
import Stripe from "stripe";
import { eq, schema, type Db } from "@c4y/db";
import type { Plan, SubscriptionStatus } from "@c4y/shared";
import type { Env } from "../env.js";

export type PaidPlan = Exclude<Plan, "free">;

export function createStripe(env: Env): Stripe | null {
  return env.STRIPE_SECRET_KEY ? new Stripe(env.STRIPE_SECRET_KEY) : null;
}

export function priceForPlan(env: Env, plan: PaidPlan): string | undefined {
  return { starter: env.STRIPE_PRICE_STARTER, pro: env.STRIPE_PRICE_PRO, agency: env.STRIPE_PRICE_AGENCY }[plan];
}

export function planForPrice(env: Env, priceId: string | undefined): PaidPlan | null {
  if (!priceId) return null;
  if (priceId === env.STRIPE_PRICE_STARTER) return "starter";
  if (priceId === env.STRIPE_PRICE_PRO) return "pro";
  if (priceId === env.STRIPE_PRICE_AGENCY) return "agency";
  return null;
}

/** Collapses Stripe's statuses into ours. */
export function mapStatus(status: Stripe.Subscription.Status): SubscriptionStatus {
  switch (status) {
    case "trialing":
      return "trialing";
    case "active":
      return "active";
    case "past_due":
      return "past_due";
    case "incomplete":
      return "incomplete";
    case "unpaid":
      return "past_due";
    default: // canceled, incomplete_expired, paused (trial ended without a card)
      return "canceled";
  }
}

/** Statuses that keep paid features on. past_due keeps access while Stripe retries the card. */
export const hasPaidAccess = (status: SubscriptionStatus) =>
  status === "active" || status === "trialing" || status === "past_due";

/** Subscription period end. Since API 2025-03-31 it lives on the items, not the subscription. */
export function periodEnd(sub: Stripe.Subscription): Date | null {
  const ends = sub.items.data
    .map((i) => (i as { current_period_end?: number }).current_period_end)
    .filter((n): n is number => typeof n === "number");
  const legacy = (sub as { current_period_end?: number }).current_period_end;
  const end = ends.length ? Math.max(...ends) : legacy;
  return end ? new Date(end * 1000) : null;
}

/** Writes a Stripe subscription into our tables. Returns the workspace it applied to, or null if unknown. */
export async function syncSubscription(db: Db, env: Env, sub: Stripe.Subscription): Promise<string | null> {
  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  let workspaceId: string | undefined = sub.metadata?.workspaceId;
  if (!workspaceId) {
    const [row] = await db
      .select({ workspaceId: schema.subscription.workspaceId })
      .from(schema.subscription)
      .where(eq(schema.subscription.stripeCustomerId, customerId));
    workspaceId = row?.workspaceId;
  }
  if (!workspaceId) return null;

  const plan = planForPrice(env, sub.items.data[0]?.price.id);
  const status = mapStatus(sub.status);
  const values = {
    stripeCustomerId: customerId,
    stripeSubscriptionId: sub.id,
    status,
    currentPeriodEnd: periodEnd(sub),
    cancelAtPeriodEnd: sub.cancel_at_period_end || sub.cancel_at != null,
    ...(plan ? { plan } : {}),
  };

  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(schema.subscription)
      .where(eq(schema.subscription.workspaceId, workspaceId));
    // A workspace has one subscription row. Ignore stale events for an older, replaced subscription.
    if (existing?.stripeSubscriptionId && existing.stripeSubscriptionId !== sub.id && !hasPaidAccess(status)) return;

    if (existing) {
      await tx.update(schema.subscription).set(values).where(eq(schema.subscription.workspaceId, workspaceId));
    } else {
      await tx.insert(schema.subscription).values({ workspaceId, plan: plan ?? "starter", ...values });
    }
    const effectivePlan: Plan = hasPaidAccess(status) ? (plan ?? existing?.plan ?? "starter") : "free";
    await tx.update(schema.workspace).set({ plan: effectivePlan }).where(eq(schema.workspace.id, workspaceId));
  });
  return workspaceId;
}
