import type { ReactNode } from "react";
import { PLAN_DETAILS } from "@/lib/plans";
import { IconCheck } from "@/components/icons";
import { cx } from "@/components/styles";

/** Pricing cards, shared by the landing page and billing settings. `action` renders each card's button. */
export function PlanCards({ action }: { action: (plan: (typeof PLAN_DETAILS)[number]) => ReactNode }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {PLAN_DETAILS.map((p) => (
        <div
          key={p.plan}
          className={cx(
            "relative flex flex-col rounded-2xl border p-6",
            p.highlighted ? "border-brand-400 bg-gradient-to-b from-brand-500/15 to-ink-900 shadow-xl shadow-brand-500/10" : "border-ink-700 bg-ink-900",
          )}
        >
          {p.highlighted && (
            <span className="absolute -top-3 left-6 rounded-full bg-brand-500 px-2.5 py-0.5 text-xs font-semibold text-white">Built for agencies</span>
          )}
          <p className="font-semibold">{p.name}</p>
          <p className="mt-1 text-sm text-zinc-400">{p.blurb}</p>
          <p className="mt-5 flex items-baseline gap-1">
            <span className="text-4xl font-bold tracking-tight">${p.price}</span>
            <span className="text-sm text-zinc-400">/ month</span>
          </p>
          {p.priceNote && <p className="mt-1 text-xs text-zinc-400">{p.priceNote}</p>}
          <ul className="my-6 flex flex-1 flex-col gap-2.5 text-sm text-zinc-300">
            {p.features.map((f) => (
              <li key={f} className="flex gap-2">
                <IconCheck className="mt-0.5 size-4 shrink-0 text-brand-400" />
                {f}
              </li>
            ))}
          </ul>
          {action(p)}
        </div>
      ))}
    </div>
  );
}
