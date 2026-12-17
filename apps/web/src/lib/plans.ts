import { PLAN_LIMITS, PLAN_PRICES, type Plan } from "@c4y/shared";

const hours = (min: number) => `${Math.round(min / 60)} hours of uploads a month`;
const L = PLAN_LIMITS;

/**
 * Plan copy shown on the landing page and billing screen. Prices and limits
 * come from @c4y/shared (PLAN_PRICES, PLAN_LIMITS), which the API enforces;
 * they must also match the Stripe prices (docs/integrations-setup.md).
 */
export const PLAN_DETAILS: {
  plan: Exclude<Plan, "free">;
  name: string;
  price: number;
  /** e.g. "+$40 per client after 10" */
  priceNote?: string;
  blurb: string;
  features: string[];
  highlighted?: boolean;
}[] = [
  {
    plan: "starter",
    name: "Starter",
    price: PLAN_PRICES.starter.monthly,
    blurb: "For one business posting every week.",
    features: [hours(L.starter.minutesPerMonth), "Unlimited shorts", "1 brand kit", `${L.starter.seats} team seats`],
  },
  {
    plan: "pro",
    name: "Pro",
    price: PLAN_PRICES.pro.monthly,
    blurb: "For brands and small teams posting daily.",
    features: [
      hours(L.pro.minutesPerMonth),
      `Up to ${L.pro.maxClients} brands with their own brand kits`,
      "Client approval before posting",
      `${L.pro.seats} team seats`,
    ],
  },
  {
    plan: "agency",
    name: "Agency",
    price: PLAN_PRICES.agency.monthly,
    priceNote: `+$${PLAN_PRICES.agency.perExtraClient} per client after ${L.agency.includedClients}`,
    blurb: "For agencies running content for many clients.",
    features: [
      `${L.agency.includedClients} clients included, add as many as you need`,
      `${hours(L.agency.minutesPerMonth)}, +${Math.round(L.agency.minutesPerExtraClient / 60)} per extra client`,
      "Brand kits, logo watermarks and client approvals",
      "White-label: your logo and your own domain",
      `${L.agency.seats} team seats with roles`,
    ],
    highlighted: true,
  },
];
