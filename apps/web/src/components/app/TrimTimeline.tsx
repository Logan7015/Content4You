"use client";
import { useRef } from "react";
import { formatTimecode } from "@/lib/format";
import { cx } from "@/components/ui";

const MIN_LEN = 1;

/**
 * Timeline with two draggable handles for the clip's in and out points.
 * Shows a window of the source video around the clip; click the track to seek.
 */
export function TrimTimeline({
  windowStart,
  windowEnd,
  start,
  end,
  current,
  onChange,
  onSeek,
  marks = [],
}: {
  windowStart: number;
  windowEnd: number;
  start: number;
  end: number;
  current: number;
  onChange: (start: number, end: number) => void;
  onSeek: (t: number) => void;
  /** Transcript segment starts, drawn as faint ticks so cuts can land between sentences. */
  marks?: number[];
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const span = Math.max(0.001, windowEnd - windowStart);
  const pct = (t: number) => `${((Math.min(windowEnd, Math.max(windowStart, t)) - windowStart) / span) * 100}%`;

  const timeAt = (clientX: number) => {
    const r = trackRef.current!.getBoundingClientRect();
    const f = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    return Math.round((windowStart + f * span) * 10) / 10;
  };

  function drag(which: "start" | "end") {
    return (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      const el = e.currentTarget;
      el.setPointerCapture(e.pointerId);
      const move = (ev: PointerEvent) => {
        const t = timeAt(ev.clientX);
        if (which === "start") {
          const s = Math.min(t, end - MIN_LEN);
          onChange(s, end);
          onSeek(s);
        } else {
          const en = Math.max(t, start + MIN_LEN);
          onChange(start, en);
          onSeek(Math.max(start, en - 2));
        }
      };
      const up = () => {
        el.removeEventListener("pointermove", move);
        el.removeEventListener("pointerup", up);
      };
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerup", up);
    };
  }

  function nudge(which: "start" | "end", delta: number) {
    if (which === "start") onChange(Math.max(0, Math.min(start + delta, end - MIN_LEN)), end);
    else onChange(start, Math.max(end + delta, start + MIN_LEN));
  }

  const handle = (which: "start" | "end") => (
    <button
      type="button"
      onPointerDown={drag(which)}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 1 : 0.1;
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          nudge(which, -step);
        } else if (e.key === "ArrowRight") {
          e.preventDefault();
          nudge(which, step);
        }
      }}
      aria-label={which === "start" ? `Clip start, ${formatTimecode(start)}` : `Clip end, ${formatTimecode(end)}`}
      className={cx(
        "absolute top-1/2 z-10 flex h-14 w-4 -translate-y-1/2 cursor-ew-resize touch-none items-center justify-center bg-brand-400 focus-visible:outline-2 focus-visible:outline-white",
        which === "start" ? "-translate-x-full rounded-l-md" : "rounded-r-md",
      )}
      style={{ left: pct(which === "start" ? start : end) }}
    >
      <span className="h-5 w-0.5 rounded bg-ink-950/60" />
    </button>
  );

  return (
    <div className="select-none">
      <div
        ref={trackRef}
        onPointerDown={(e) => onSeek(timeAt(e.clientX))}
        className="relative mx-4 h-14 cursor-pointer rounded-md bg-ink-800"
      >
        {marks.map((m) => (
          <span key={m} className="absolute inset-y-3 w-px bg-zinc-600/60" style={{ left: pct(m) }} />
        ))}
        {/* Dim outside the selection */}
        <div className="absolute inset-y-0 left-0 rounded-l-md bg-ink-950/60" style={{ width: pct(start) }} />
        <div className="absolute inset-y-0 right-0 rounded-r-md bg-ink-950/60" style={{ left: pct(end) }} />
        {/* Selection frame */}
        <div
          className="absolute inset-y-0 border-y-2 border-brand-400 bg-brand-500/15"
          style={{ left: pct(start), width: `calc(${pct(end)} - ${pct(start)})` }}
        />
        {handle("start")}
        {handle("end")}
        {/* Playhead */}
        <div className="pointer-events-none absolute -inset-y-1.5 z-20 w-0.5 -translate-x-1/2 rounded bg-white shadow" style={{ left: pct(current) }}>
          <span className="absolute -top-1 left-1/2 size-2.5 -translate-x-1/2 rounded-full bg-white" />
        </div>
      </div>
      <div className="mx-4 mt-1.5 flex justify-between text-[11px] tabular-nums text-zinc-500">
        <span>{formatTimecode(windowStart)}</span>
        <span>{formatTimecode(windowEnd)}</span>
      </div>
    </div>
  );
}
