"use client";
import { useEffect, useState } from "react";
import { clampShortTarget, SHORT_LENGTH, shortLengthWindow } from "@c4y/shared";

const STORAGE_KEY = "c4y.shortClipSec";

/** The target short-clip length, remembered in this browser between visits. */
export function useShortClipLength() {
  const [sec, setSec] = useState<number>(SHORT_LENGTH.defaultSec);
  useEffect(() => {
    const saved = Number(window.localStorage.getItem(STORAGE_KEY));
    if (saved) setSec(clampShortTarget(saved));
  }, []);
  const update = (v: number) => {
    const next = clampShortTarget(v);
    setSec(next);
    window.localStorage.setItem(STORAGE_KEY, String(next));
  };
  return [sec, update] as const;
}

/**
 * Slider for how long the AI should make each short clip. Applies to videos
 * uploaded after it is set; each clip can still be trimmed in the editor.
 */
export function ShortLengthSlider({ value, onChange }: { value: number; onChange: (sec: number) => void }) {
  const { minSec, maxSec } = shortLengthWindow(value);
  return (
    <div className="rounded-xl border border-ink-700 bg-ink-900/60 px-4 py-3">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <label htmlFor="short-length" className="text-sm font-medium">
          Short clip length
        </label>
        <span className="text-sm tabular-nums text-brand-300">about {value}s</span>
      </div>
      <input
        id="short-length"
        type="range"
        min={SHORT_LENGTH.minSec}
        max={SHORT_LENGTH.maxSec}
        step={SHORT_LENGTH.stepSec}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-valuetext={`${value} seconds`}
        className="w-full cursor-pointer accent-brand-500"
      />
      <div className="mt-1.5 flex justify-between text-xs text-zinc-500">
        <span>{SHORT_LENGTH.minSec}s</span>
        <span>
          Shorts will run {minSec} to {maxSec}s, ending on a full sentence. You can still trim each one.
        </span>
        <span>{SHORT_LENGTH.maxSec}s</span>
      </div>
    </div>
  );
}
