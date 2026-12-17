"use client";
import type { Usage } from "@c4y/shared";
import { PLAN_PRICES } from "@c4y/shared";
import { Card, ProgressBar } from "@/components/ui";

/** What the workspace has used this billing period against its plan. */
export function UsagePanel({ usage }: { usage: Usage }) {
  const rows: { label: string; used: number; max: number | null; unit?: string }[] = [
    { label: "Upload minutes this month", used: usage.minutesUsed, max: usage.minutesAllowed, unit: "min" },
    { label: "Clients", used: usage.clients, max: usage.maxClients },
    { label: "Team seats (incl. pending invites)", used: usage.seatsUsed, max: usage.seats },
  ];
  const resets = new Date(usage.periodEnd).toLocaleDateString(undefined, { day: "numeric", month: "short" });
  return (
    <Card className="mb-6 grid gap-5 p-5 sm:grid-cols-3">
      {rows.map((r) => (
        <div key={r.label} className="text-sm">
          <p className="text-zinc-400">{r.label}</p>
          <p className="mt-1 font-semibold tabular-nums">
            {Math.round(r.used).toLocaleString()}
            {r.max === null ? (
              <span className="font-normal text-zinc-500"> · no limit</span>
            ) : (
              <span className="font-normal text-zinc-500">
                {" "}
                / {r.max.toLocaleString()} {r.unit ?? ""}
              </span>
            )}
          </p>
          {r.max !== null && <ProgressBar className="mt-2" value={r.max ? r.used / r.max : 1} />}
        </div>
      ))}
      <p className="text-xs text-zinc-500 sm:col-span-3">
        Minutes reset on {resets}.
        {usage.extraClients > 0 &&
          ` ${usage.extraClients} client${usage.extraClients === 1 ? "" : "s"} over the ${usage.includedClients} included, billed at $${PLAN_PRICES.agency.perExtraClient} each.`}
      </p>
    </Card>
  );
}
