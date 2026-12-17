import type { Plan } from "@c4y/shared";

/**
 * Plan copy shown on the landing page and billing screen.
 * TODO(integrations): prices and limits are placeholders until Stripe products exist.
 */
export const PLAN_DETAILS: {
  plan: Exclude<Plan, "free">;
  name: string;
  price: number;
  blurb: string;
  features: string[];
  highlighted?: boolean;
}[] = [
  {
    plan: "starter",
    name: "Starter",
    price: 29,
    blurb: "For a business posting every week.",
    features: ["4 hours of uploads a month", "Unlimited shorts", "1 long-form edit per video", "Connect 3 social accounts"],
  },
  {
    plan: "pro",
    name: "Pro",
    price: 79,
    blurb: "For brands that post every day.",
    features: [
      "15 hours of uploads a month",
      "Unlimited shorts",
      "2 long-form edits per video",
      "Connect 10 social accounts",
      "Custom caption styles",
    ],
    highlighted: true,
  },
  {
    plan: "agency",
    name: "Agency",
    price: 199,
    blurb: "For teams managing many clients.",
    features: ["50 hours of uploads a month", "Everything in Pro", "Unlimited social accounts", "Team members", "Priority rendering"],
  },
];
