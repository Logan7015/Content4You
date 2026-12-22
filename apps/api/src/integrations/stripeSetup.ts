/**
 * One-off Stripe setup: creates (or updates) the product catalogue, the Billing
 * Portal configuration and, optionally, the webhook endpoint, then prints the env
 * vars to paste into .env. Safe to run again: prices are found by lookup key, the
 * portal configuration and webhook endpoint are updated in place.
 *
 *   pnpm --filter @c4y/api stripe:setup                                   # catalogue + portal
 *   pnpm --filter @c4y/api stripe:setup --webhook-url https://app.example.com/api/billing/webhook
 *
 * Reads STRIPE_SECRET_KEY from the repo-root .env. Run it once with a sandbox/test key
 * and once with a live key. The key needs write access to Products, Prices,
 * Customer portal and Webhook endpoints (the app's own key needs less; see docs).
 */
import Stripe from "stripe";
import { PLAN_PRICES, type PaidPlan } from "@c4y/shared";
import { WEBHOOK_EVENTS } from "./billing.js";

/** Stripe tax code "Software as a service (SaaS) - business use". */
const SAAS_TAX_CODE = "txcd_10103001";
const CURRENCY = "usd";

/**
 * Fixed rand prices for South African customers, VAT included, so checkout shows a
 * whole number instead of a converted amount like R614.93. Rounded up from the
 * USD price at R18.44/$ plus 15% VAT (Logan, 2026-12-21). Customers in other
 * countries still pay in USD (or Stripe's converted local price).
 */
const ZAR_INCL_VAT: Record<string, number> = {
  starter: 615,
  pro: 1676,
  agency: 10581,
  agency_pro: 21184,
  extra_client: 1273,
};

const PLAN_NAMES: Record<PaidPlan, string> = {
  starter: "Content4You Starter",
  pro: "Content4You Pro",
  agency: "Content4You Agency",
  agency_pro: "Content4You Agency Pro",
};
const PLAN_ENV: Record<PaidPlan, string> = {
  starter: "STRIPE_PRICE_STARTER",
  pro: "STRIPE_PRICE_PRO",
  agency: "STRIPE_PRICE_AGENCY",
  agency_pro: "STRIPE_PRICE_AGENCY_PRO",
};

interface CatalogItem {
  key: string; // our id, stored as product metadata
  lookupKey: string;
  name: string;
  description: string;
  amountUsd: number;
  envVar: string;
}

const zarOptions = (item: CatalogItem): Stripe.PriceCreateParams["currency_options"] => {
  const zar = ZAR_INCL_VAT[item.key];
  return zar ? { zar: { unit_amount: zar * 100, tax_behavior: "inclusive" } } : undefined;
};

const zarMatches = (price: Stripe.Price, item: CatalogItem) => {
  const want = ZAR_INCL_VAT[item.key];
  const have = price.currency_options?.zar;
  return want ? have?.unit_amount === want * 100 && have.tax_behavior === "inclusive" : true;
};

function catalog(): CatalogItem[] {
  const plans: CatalogItem[] = (Object.keys(PLAN_PRICES) as PaidPlan[]).map((plan) => ({
    key: plan,
    lookupKey: `c4y_${plan}_monthly_${CURRENCY}`,
    name: PLAN_NAMES[plan],
    description: `${PLAN_NAMES[plan]} plan, billed monthly`,
    amountUsd: PLAN_PRICES[plan].monthly,
    envVar: PLAN_ENV[plan],
  }));
  const extra = PLAN_PRICES.agency.perExtraClient;
  if (extra) {
    plans.push({
      key: "extra_client",
      lookupKey: `c4y_extra_client_monthly_${CURRENCY}`,
      name: "Content4You extra client",
      description: "Each client brand above your plan's included number",
      amountUsd: extra,
      envVar: "STRIPE_PRICE_AGENCY_EXTRA_CLIENT",
    });
  }
  return plans;
}

/** Finds the price by lookup key, or creates it (moving the lookup key if the amount changed). */
async function ensurePrice(stripe: Stripe, item: CatalogItem): Promise<Stripe.Price> {
  const amount = Math.round(item.amountUsd * 100);
  const { data } = await stripe.prices.list({
    lookup_keys: [item.lookupKey],
    active: true,
    expand: ["data.product", "data.currency_options"],
  });
  const existing = data[0];
  const zarLabel = ZAR_INCL_VAT[item.key] ? `, R${ZAR_INCL_VAT[item.key]} incl. VAT` : "";
  if (existing && existing.unit_amount === amount && existing.currency === CURRENCY) {
    if (zarMatches(existing, item)) {
      console.log(`  = ${item.name}: ${existing.id} ($${item.amountUsd}${zarLabel}/mo)`);
      return existing;
    }
    // Same USD amount, rand amount missing or changed: update the price in place.
    try {
      const updated = await stripe.prices.update(existing.id, { currency_options: zarOptions(item) });
      console.log(`  ~ ${item.name}: ${existing.id} (rand price set${zarLabel})`);
      return updated;
    } catch (err) {
      // Stripe can refuse to change a currency option that is already in use; make a new price instead.
      const msg = err instanceof Error ? err.message : String(err);
      console.log(`  ! ${item.name}: couldn't update the rand price (${msg}); creating a new price`);
    }
  }

  let productId = existing ? (typeof existing.product === "string" ? existing.product : existing.product.id) : null;
  if (!productId) {
    const product = await stripe.products.create({
      name: item.name,
      description: item.description,
      tax_code: SAAS_TAX_CODE,
      metadata: { c4y_item: item.key },
    });
    productId = product.id;
  }
  const price = await stripe.prices.create({
    product: productId,
    currency: CURRENCY,
    unit_amount: amount,
    recurring: { interval: "month" },
    tax_behavior: "exclusive",
    currency_options: zarOptions(item),
    lookup_key: item.lookupKey,
    transfer_lookup_key: true,
    metadata: { c4y_item: item.key },
  });
  if (existing) await stripe.prices.update(existing.id, { active: false });
  console.log(`  + ${item.name}: ${price.id} ($${item.amountUsd}${zarLabel}/mo)${existing ? ` (replaces ${existing.id})` : ""}`);
  return price;
}

async function ensurePortal(stripe: Stripe, planPrices: Stripe.Price[]): Promise<string> {
  const params = {
    business_profile: { headline: "Manage your Content4You subscription" },
    features: {
      customer_update: { enabled: true, allowed_updates: ["email", "name", "address", "tax_id"] },
      invoice_history: { enabled: true },
      payment_method_update: { enabled: true },
      subscription_cancel: { enabled: true, mode: "at_period_end" },
      subscription_update: {
        enabled: true,
        default_allowed_updates: ["price"],
        proration_behavior: "create_prorations",
        products: planPrices.map((p) => ({
          product: typeof p.product === "string" ? p.product : p.product.id,
          prices: [p.id],
        })),
      },
    },
    metadata: { c4y: "portal" },
  } satisfies Stripe.BillingPortal.ConfigurationCreateParams;

  const { data } = await stripe.billingPortal.configurations.list({ active: true, limit: 100 });
  const mine = data.find((c) => c.metadata?.c4y === "portal");
  if (mine) {
    await stripe.billingPortal.configurations.update(mine.id, params);
    console.log(`  = Billing Portal: ${mine.id} (updated)`);
    return mine.id;
  }
  const created = await stripe.billingPortal.configurations.create(params);
  console.log(`  + Billing Portal: ${created.id}`);
  return created.id;
}

async function ensureWebhook(stripe: Stripe, url: string): Promise<string | null> {
  const { data } = await stripe.webhookEndpoints.list({ limit: 100 });
  const existing = data.find((w) => w.url === url);
  const enabled_events = [...WEBHOOK_EVENTS];
  if (existing) {
    await stripe.webhookEndpoints.update(existing.id, { enabled_events, disabled: false });
    console.log(`  = Webhook ${url}: ${existing.id} (events updated; keep your existing signing secret)`);
    return null;
  }
  const created = await stripe.webhookEndpoints.create({
    url,
    enabled_events,
    api_version: Stripe.API_VERSION as Stripe.WebhookEndpointCreateParams.ApiVersion,
    description: "Content4You billing",
  });
  console.log(`  + Webhook ${url}: ${created.id}`);
  return created.secret ?? null;
}

async function main() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("Set STRIPE_SECRET_KEY in the repo-root .env first");
  const urlFlag = process.argv.indexOf("--webhook-url");
  const webhookUrl = urlFlag > 0 ? process.argv[urlFlag + 1] : undefined;
  if (urlFlag > 0 && !webhookUrl?.startsWith("https://")) throw new Error("--webhook-url must be an https URL");

  const live = /^[sr]k_live_/.test(key);
  const stripe = new Stripe(key, { appInfo: { name: "Content4You setup" } });
  console.log(`Stripe setup (${live ? "LIVE mode" : "test mode"}, API ${Stripe.API_VERSION})\n\nProducts and prices:`);

  const items = catalog();
  const prices = new Map<string, Stripe.Price>();
  for (const item of items) prices.set(item.key, await ensurePrice(stripe, item));

  const planPrices = (Object.keys(PLAN_PRICES) as PaidPlan[]).map((p) => prices.get(p)!);
  // The portal can't change plans on a subscription with several items, so the
  // extra-client price stays out of it; agencies with extra clients change plan via support.
  console.log("\nCustomer portal:");
  const portalId = await ensurePortal(stripe, planPrices);

  let webhookSecret: string | null = null;
  if (webhookUrl) {
    console.log("\nWebhook:");
    webhookSecret = await ensureWebhook(stripe, webhookUrl);
  }

  console.log("\nAdd these to .env:\n");
  for (const item of items) console.log(`${item.envVar}=${prices.get(item.key)!.id}`);
  console.log(`STRIPE_PORTAL_CONFIGURATION=${portalId}`);
  if (webhookSecret) console.log(`STRIPE_WEBHOOK_SECRET=${webhookSecret}`);
  else if (!webhookUrl) console.log("# STRIPE_WEBHOOK_SECRET: locally use the whsec_ printed by `stripe listen`");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
