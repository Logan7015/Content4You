import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import type { WorkerEnv } from "../env.js";
import { escapeFilterPath, run } from "../ffmpeg.js";
import { claudeClient, REFUSAL_FALLBACK } from "./ai.js";
import { round } from "./timeline.js";

/**
 * How a horizontal source becomes a 9:16 short. Stored on clip.reframe so a
 * re-render (e.g. after the user trims the clip) doesn't analyse again.
 *
 *   track:  crop follows the speaker. keyframes hold the crop centre (0-1 of
 *           source width) from source time t until the next keyframe. Moves
 *           are hard cuts, like a human editor switching angles, not pans.
 *   center: plain centre crop (already-vertical source, or no AI key).
 *   fit:    nobody on screen (slides, screen recording, b-roll); the whole
 *           frame is shown over a blurred copy of itself.
 */
export interface Reframe {
  version: 1;
  mode: "track" | "center" | "fit";
  sourceStartSec: number;
  sourceEndSec: number;
  keyframes: { t: number; x: number }[];
}

const MAX_SAMPLES = 36;
const GRID_COLS = 6;

export function isReframe(v: unknown): v is Reframe {
  const r = v as Reframe | null;
  return !!r && r.version === 1 && ["track", "center", "fit"].includes(r.mode) && Array.isArray(r.keyframes);
}

/** True when a stored reframe covers [start, end] and can be reused. */
export function reframeCovers(r: Reframe, startSec: number, endSec: number) {
  return r.sourceStartSec <= startSec + 0.5 && r.sourceEndSec >= endSec - 0.5;
}

/**
 * Samples up to 36 frames of the clip into one contact-sheet image and asks
 * Claude where the main subject is in each frame. One request per short.
 */
export async function analyzeReframe(opts: {
  env: WorkerEnv;
  input: string;
  startSec: number;
  endSec: number;
  srcWidth: number;
  srcHeight: number;
}): Promise<Reframe> {
  const { env, input, startSec, endSec, srcWidth, srcHeight } = opts;
  const base = { version: 1 as const, sourceStartSec: startSec, sourceEndSec: endSec };
  const client = claudeClient(env);
  // Already vertical (or close): nothing to track.
  if (!client || srcWidth / srcHeight <= 9 / 16 + 0.02) return { ...base, mode: "center", keyframes: [] };

  const duration = endSec - startSec;
  const interval = Math.max(1, duration / MAX_SAMPLES);
  const count = Math.max(1, Math.min(MAX_SAMPLES, Math.floor(duration / interval)));
  const rows = Math.ceil(count / GRID_COLS);

  const dir = await mkdtemp(join(tmpdir(), "c4y-reframe-"));
  try {
    const grid = join(dir, "grid.jpg");
    await run(env.FFMPEG_PATH, contactSheetArgs({ input, output: grid, startSec, endSec, interval, rows }));
    const image = (await readFile(grid)).toString("base64");

    const response = await client.beta.messages.parse({
      model: env.CLIP_AI_MODEL,
      ...REFUSAL_FALLBACK,
      max_tokens: 8000,
      output_config: { effort: "low", format: betaZodOutputFormat(framesSchema) },
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: "image/jpeg", data: image } },
            {
              type: "text",
              text: `This contact sheet shows ${count} frames of one video clip, ${interval.toFixed(1)}s apart, in reading order (left to right, then top to bottom). Each frame's number is in its top-left corner.

The clip will be cropped to a narrow vertical 9:16 window for TikTok/Reels. For every frame, give subjectX: the horizontal centre of the face of the person the viewer should be watching (whoever is talking or is the clear focus), as a fraction of that frame's width from 0 (left edge) to 1 (right edge). Use null if no person is visible (slides, screen share, b-roll). people: how many people are visible.`,
            },
          ],
        },
      ],
    });
    const frames = response.parsed_output?.frames;
    if (response.stop_reason === "refusal" || !frames) return { ...base, mode: "center", keyframes: [] };

    const samples = frames
      .filter((f) => Number.isInteger(f.index) && f.index >= 0 && f.index < count)
      .sort((a, b) => a.index - b.index)
      .map((f) => ({ t: startSec + f.index * interval, x: f.subjectX }));
    const cropFrac = (srcHeight * 9) / 16 / srcWidth;
    return { ...base, ...planShots(samples, cropFrac) };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Windows ffmpeg builds (e.g. Gyan) have no fontconfig; drawtext crashes without an explicit font file. */
const DEFAULT_FONT_FILE = process.platform === "win32" ? "C:/Windows/Fonts/arial.ttf" : undefined;

/** One JPEG grid of numbered frames sampled every `interval` seconds. */
export function contactSheetArgs(o: {
  input: string;
  output: string;
  startSec: number;
  endSec: number;
  interval: number;
  rows: number;
  fontFile?: string;
}) {
  const fontFile = o.fontFile ?? DEFAULT_FONT_FILE;
  const font = fontFile ? `fontfile='${escapeFilterPath(fontFile)}':` : "";
  return [
    "-y", "-ss", String(o.startSec), "-to", String(o.endSec), "-i", o.input,
    "-vf", `fps=1/${o.interval.toFixed(3)},scale=320:-2,drawtext=${font}text='%{n}':x=6:y=6:fontsize=22:fontcolor=yellow:box=1:boxcolor=black@0.6,tile=${GRID_COLS}x${o.rows}:padding=6:color=black`,
    "-frames:v", "1", "-q:v", "4", o.output,
  ];
}

const framesSchema = z.object({
  frames: z.array(z.object({ index: z.number().int(), subjectX: z.number().nullable(), people: z.number().int() })),
});

/**
 * Turns noisy per-frame subject positions into a few steady crop positions.
 * A new position starts only when the subject has moved far enough that the
 * current crop would lose them, and stays moved on the next sample too (so
 * one bad reading doesn't cause a jump). Positions are at least 1.5s apart.
 * Pure, so it is unit-tested.
 */
export function planShots(
  samples: { t: number; x: number | null }[],
  cropFrac: number,
): Pick<Reframe, "mode" | "keyframes"> {
  const seen = samples.filter((s) => s.x !== null).length;
  if (!samples.length || seen === 0) return { mode: "fit", keyframes: [] };
  if (seen / samples.length < 0.4) return { mode: "fit", keyframes: [] };

  // Fill gaps with the nearest previous (or first) known position.
  let lastKnown = samples.find((s) => s.x !== null)!.x!;
  const xs = samples.map((s) => {
    if (s.x !== null) lastKnown = clamp01(s.x);
    return lastKnown;
  });

  const half = Math.min(0.5, cropFrac / 2);
  const fit = (x: number) => round(Math.min(1 - half, Math.max(half, x)) * 1000) / 1000;
  const threshold = Math.max(0.05, cropFrac * 0.3);

  const keyframes = [{ t: round(samples[0]!.t), x: fit(xs[0]!) }];
  for (let i = 1; i < xs.length; i++) {
    const current = keyframes[keyframes.length - 1]!;
    const moved = Math.abs(fit(xs[i]!) - current.x) > threshold;
    const stays = i === xs.length - 1 || Math.abs(fit(xs[i + 1]!) - current.x) > threshold;
    if (!moved || !stays) continue;
    const target = i < xs.length - 1 ? (xs[i]! + xs[i + 1]!) / 2 : xs[i]!;
    const t = round(samples[i]!.t);
    if (t - current.t < 1.5) {
      // Too soon after the last move: correct that move instead of adding a jump.
      if (keyframes.length > 1) current.x = fit(target);
      else keyframes.push({ t, x: fit(target) });
    } else keyframes.push({ t, x: fit(target) });
  }
  return { mode: "track", keyframes };
}

/**
 * ffmpeg expression for the crop centre over time. t is output time, which
 * starts at 0 at clipStartSec because the input is seeked with -ss.
 */
export function cropCenterExpr(keyframes: { t: number; x: number }[], clipStartSec: number, clipEndSec: number): string {
  // Keep the keyframe in effect at the clip start plus those inside the clip.
  const active: { t: number; x: number }[] = [];
  for (const k of keyframes) {
    if (k.t <= clipStartSec) active[0] = { t: 0, x: k.x };
    else if (k.t < clipEndSec) active.push({ t: round(k.t - clipStartSec), x: k.x });
  }
  if (!active.length) return keyframes.length ? String(keyframes[0]!.x) : "0.5";
  if (active[0]!.t > 0) active.unshift({ t: 0, x: active[0]!.x });
  let expr = String(active[active.length - 1]!.x);
  for (let i = active.length - 2; i >= 0; i--) expr = `if(lt(t,${active[i + 1]!.t}),${active[i]!.x},${expr})`;
  return expr;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
