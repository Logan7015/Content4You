/**
 * Target length for short clips, chosen with a slider before a video is
 * processed. The AI picks moments close to the target and placeholder clips
 * use it as their length; each clip can still be trimmed afterwards.
 */
export const SHORT_LENGTH = {
  minSec: 15,
  maxSec: 90,
  stepSec: 5,
  defaultSec: 45,
} as const;

/** Hard limits for any short, whatever the target. */
export const SHORT_HARD_MIN_SEC = 12;
export const SHORT_HARD_MAX_SEC = 90;

/** Clamps and rounds a requested target to the slider's range and step. */
export function clampShortTarget(sec: number | null | undefined): number {
  if (sec == null || !Number.isFinite(sec)) return SHORT_LENGTH.defaultSec;
  const stepped = Math.round(sec / SHORT_LENGTH.stepSec) * SHORT_LENGTH.stepSec;
  return Math.min(SHORT_LENGTH.maxSec, Math.max(SHORT_LENGTH.minSec, stepped));
}

/**
 * The accepted length range around a target. Clips snap to sentence
 * boundaries, so they land near the target rather than exactly on it.
 */
export function shortLengthWindow(targetSec: number | null | undefined): { minSec: number; maxSec: number; targetSec: number } {
  const t = clampShortTarget(targetSec);
  return {
    targetSec: t,
    minSec: Math.max(SHORT_HARD_MIN_SEC, Math.round(t * 0.7)),
    maxSec: Math.min(SHORT_HARD_MAX_SEC, Math.round(t * 1.3)),
  };
}
