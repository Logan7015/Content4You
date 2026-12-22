/**
 * Stripe subscription billing: plan <-> price mapping and syncing a Stripe
 * subscription into our `subscription` table and `workspace.plan`.
 *
 * Stripe is the source of truth. Every webhook re-reads the subscription from
 * Stripe and writes its current state, so out-of-order or repeated events are harmless.
 */
import Stripe from "stripe";
import { and, count, eq, isNull, schema, type Db } from "@c4y/db";
import { extraClients, type PaidPlan, type Plan, type SubscriptionStatus } from "@c4y/shared";
import type { Env } from "../env.js";

export function createStripe(env: Env): Stripe | null {
  return env.STRIPE_SECRET_KEY
    ? new Stripe(env.STRIPE_SECRET_KEY, { appInfo: { name: "Content4You" }, maxNetworkRetries: 2 })
    : null;
}

/**
 * Webhook events the app acts on. Subscribe the Stripe webhook endpoint to exactly
 * these (the setup script does this). Anything else is acknowledged and ignored.
 */
export const WEBHOOK_EVENTS = [
  // Subscription lifecycle: re-sync the subscription into our tables.
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
  "invoice.paid",
  "invoice.payment_failed",
  // Money at risk: logged with the workspace so someone can act (refund, cancel, submit evidence).
  "charge.dispute.created",
  "charge.refunded",
  "radar.early_fraud_warning.created",
] as const satisfies readonly Stripe.Event.Type[];

/** The subscription a lifecycle event is about, or null if the event isn't about one. */
export function subscriptionIdForEvent(event: Stripe.Event): string | null {
  const id = (ref: string | { id: string } | null | undefined) => (ref == null ? null : typeof ref === "string" ? ref : ref.id);
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
    case "checkout.session.async_payment_failed":
      return event.data.object.mode === "subscription" ? id(event.data.object.subscription) : null;
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
    case "customer.subscription.paused":
    case "customer.subscription.resumed":
      return event.data.object.id;
    case "invoice.paid":
    case "invoice.payment_failed":
      // Since API 2025-03-31 the subscription lives under invoice.parent.
      return id(event.data.object.parent?.subscription_details?.subscription);
    default:
      return null;
  }
}

export function priceForPlan(env: Env, plan: PaidPlan): string | undefined {
  return { starter: env.STRIPE_PRICE_STARTER, pro: env.STRIPE_PRICE_PRO, agency: env.STRIPE_PRICE_AGENCY, agency_pro: env.STRIPE_PRICE_AGENCY_PRO }[plan];
}

export function planForPrice(env: Env, priceId: string | undefined): PaidPlan | null {
  if (!priceId) return null;
  if (priceId === env.STRIPE_PRICE_STARTER) return "starter";
  if (priceId === env.STRIPE_PRICE_PRO) return "pro";
  if (priceId === env.STRIPE_PRICE_AGENCY) return "agency";
  if (priceId === env.STRIPE_PRICE_AGENCY_PRO) return "agency_pro";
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

  // The agency plan has a second item (extra clients); the plan is whichever item maps to one.
  const plan = sub.items.data.map((i) => planForPrice(env, i.price.id)).find((p) => p !== null) ?? null;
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
    // "free" = no active plan: the workspace keeps its data but has to subscribe to create more.
    const effectivePlan: Plan = hasPaidAccess(status) ? (plan ?? existing?.plan ?? "starter") : "free";
    await tx.update(schema.workspace).set({ plan: effectivePlan }).where(eq(schema.workspace.id, workspaceId));
  });
  return workspaceId;
}

/**
 * Agency plan: keeps the "extra client" subscription item's quantity equal to
 * active clients over the included number. Stripe prorates the change.
 * Best effort: callers log failures; the next client change corrects it.
 */
export async function syncExtraClients(db: Db, env: Env, stripe: Stripe | null, workspaceId: string) {
  if (!stripe || !env.STRIPE_PRICE_AGENCY_EXTRA_CLIENT) return;
  const [row] = await db
    .select({ plan: schema.workspace.plan, sub: schema.subscription })
    .from(schema.workspace)
    .innerJoin(schema.subscription, eq(schema.subscription.workspaceId, schema.workspace.id))
    .where(eq(schema.workspace.id, workspaceId));
  if (!row?.sub.stripeSubscriptionId || !hasPaidAccess(row.sub.status)) return;

  const [clients] = await db
    .select({ n: count() })
    .from(schema.client)
    .where(and(eq(schema.client.workspaceId, workspaceId), isNull(schema.client.archivedAt)));
  const wanted = extraClients(row.plan, Number(clients?.n ?? 0));

  const sub = await stripe.subscriptions.retrieve(row.sub.stripeSubscriptionId);
  const item = sub.items.data.find((i) => i.price.id === env.STRIPE_PRICE_AGENCY_EXTRA_CLIENT);
  if (wanted > 0 && !item) {
    await stripe.subscriptionItems.create({
      subscription: sub.id,
      price: env.STRIPE_PRICE_AGENCY_EXTRA_CLIENT,
      quantity: wanted,
      proration_behavior: "create_prorations",
    });
  } else if (wanted > 0 && item && item.quantity !== wanted) {
    await stripe.subscriptionItems.update(item.id, { quantity: wanted, proration_behavior: "create_prorations" });
  } else if (wanted === 0 && item) {
    await stripe.subscriptionItems.del(item.id, { proration_behavior: "create_prorations" });
  }
}
