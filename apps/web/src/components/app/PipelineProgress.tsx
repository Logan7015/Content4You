import type { VideoStatus } from "@c4y/shared";
import { PIPELINE_STEPS, pipelineStepIndex } from "@/lib/format";
import { cx } from "@/components/styles";

/** Step tracker for a video moving through processing. */
export function PipelineProgress({ status, compact }: { status: VideoStatus; compact?: boolean }) {
  const current = pipelineStepIndex(status);
  return (
    <ol className={cx("flex items-center", compact ? "gap-1" : "gap-2")} aria-label="Processing progress">
      {PIPELINE_STEPS.map((step, i) => {
        const done = i < current || status === "ready";
        const active = i === current && status !== "ready";
        return (
          <li key={step.status} className="flex flex-1 flex-col gap-1.5">
            <div
              className={cx(
                "h-1.5 rounded-full",
                done ? "bg-brand-500" : active ? "progress-stripes bg-brand-500/70" : "bg-ink-700",
              )}
            />
            {!compact && (
              <span className={cx("text-xs", done || active ? "text-zinc-200" : "text-zinc-500")}>{step.label}</span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

export function statusTone(status: VideoStatus) {
  return status === "ready" ? "success" : status === "failed" ? "danger" : "brand";
}
