/**
 * What each plan includes. The API enforces these limits and the web app shows
 * them, so they live here once.
 *
 * Prices are what we display; Stripe is what actually charges. When you change
 * a price here, change the matching Stripe price too (see docs/integrations-setup.md).
 * Launch pricing, set 2026-12-17 (subject to change). Enterprise is a custom
 * quote outside these plans.
 */
import type { Plan } from "./enums";

export type PaidPlan = Exclude<Plan, "free">;

/** False until the workspace has a paid subscription ("free" is stored for "no plan"). */
export const hasPlan = (plan: Plan): plan is PaidPlan => plan !== "free";

export interface PlanLimits {
  /** Client brands the workspace can manage. null = unlimited (extra clients are billed). */
  maxClients: number | null;
  /** Clients covered by the base price. Only matters when extra clients are billed. */
  includedClients: number;
  /** Team members, counting pending invites. */
  seats: number;
  /** Minutes of source video processed per billing period (the "hours per month" allowance; 60 = 1 hour). */
  minutesPerMonth: number;
  /** Extra minutes per month for each billed extra client. */
  minutesPerExtraClient: number;
  /** Image ads generated per billing period (each format counts as one). */
  adsPerMonth: number;
  /** Clients sign off on clips before they post. */
  approvals: boolean;
  /** Agency logo, colours and custom domain instead of Content4You branding. */
  whiteLabel: boolean;
}

export const PLAN_LIMITS: Record<Plan, PlanLimits> = {
  // No active plan: can sign in, see and download existing work, and choose a plan. Nothing else.
  free: {
    maxClients: 0,
    includedClients: 0,
    seats: 1, // the owner
    minutesPerMonth: 0,
    minutesPerExtraClient: 0,
    adsPerMonth: 0,
    approvals: false,
    whiteLabel: false,
  },
  starter: {
    maxClients: 1,
    includedClients: 1,
    seats: 2,
    minutesPerMonth: 240,
    minutesPerExtraClient: 0,
    adsPerMonth: 60,
    approvals: false,
    whiteLabel: false,
  },
  pro: {
    maxClients: 3,
    includedClients: 3,
    seats: 5,
    minutesPerMonth: 900,
    minutesPerExtraClient: 0,
    adsPerMonth: 240,
    approvals: true,
    whiteLabel: false,
  },
  agency: {
    maxClients: null,
    includedClients: 5,
    seats: 25,
    minutesPerMonth: 3000,
    minutesPerExtraClient: 300,
    adsPerMonth: 1000,
    approvals: true,
    whiteLabel: false,
  },
  agency_pro: {
    maxClients: null,
    includedClients: 15,
    seats: 50,
    minutesPerMonth: 9000,
    minutesPerExtraClient: 300,
    adsPerMonth: 3000,
    approvals: true,
    whiteLabel: true,
  },
};

/** Monthly prices in USD, for display. */
export const PLAN_PRICES: Record<PaidPlan, { monthly: number; perExtraClient?: number }> = {
  starter: { monthly: 29 },
  pro: { monthly: 79 },
  agency: { monthly: 499, perExtraClient: 60 },
  agency_pro: { monthly: 999, perExtraClient: 60 },
};

/** Clients beyond the plan's included number (billed on the agency plan). */
export function extraClients(plan: Plan, activeClients: number): number {
  const limits = PLAN_LIMITS[plan];
  return limits.maxClients === null ? Math.max(0, activeClients - limits.includedClients) : 0;
}

/** Minutes allowed this period, including minutes that come with extra clients. */
export function minutesAllowed(plan: Plan, activeClients: number): number {
  const limits = PLAN_LIMITS[plan];
  return limits.minutesPerMonth + extraClients(plan, activeClients) * limits.minutesPerExtraClient;
}
