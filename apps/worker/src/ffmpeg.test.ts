import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { logoOverlayPosition, probe, renderArgs, run } from "./ffmpeg.js";
import { buildAss } from "./pipeline/captions.js";
import { contactSheetArgs, cropCenterExpr } from "./pipeline/reframe.js";
import { mapWordsToOutput } from "./pipeline/timeline.js";

/**
 * Renders real files with ffmpeg so filter-graph mistakes show up in tests,
 * not in production. Skipped when ffmpeg isn't installed.
 */
const hasFfmpeg = (() => {
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();

describe.skipIf(!hasFfmpeg)("ffmpeg render (integration)", () => {
  let dir = "";
  let src = "";
  let silent = "";
  const words = Array.from({ length: 20 }, (_, i) => ({ text: `word${i}${i % 4 === 3 ? "." : ""}`, startSec: i * 0.5, endSec: i * 0.5 + 0.4 }));

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "c4y-ffmpeg-test-"));
    src = join(dir, "src.mp4");
    silent = join(dir, "silent.mp4");
    await run("ffmpeg", ["-y", "-f", "lavfi", "-i", "testsrc2=size=640x360:rate=25:duration=10", "-f", "lavfi", "-i", "sine=frequency=440:duration=10", "-shortest", "-c:v", "libx264", "-preset", "ultrafast", "-c:a", "aac", src]);
    await run("ffmpeg", ["-y", "-f", "lavfi", "-i", "testsrc2=size=640x360:rate=25:duration=6", "-c:v", "libx264", "-preset", "ultrafast", silent]);
  }, 60_000);
  afterAll(() => rm(dir, { recursive: true, force: true }));

  it("renders a speaker-tracked short with captions", async () => {
    const out = join(dir, "short.mp4");
    const ass = join(dir, "short.ass");
    const ranges = [{ startSec: 2, endSec: 8 }];
    await writeFile(ass, buildAss({ words: mapWordsToOutput(words, ranges), width: 1080, height: 1920, kind: "short", style: null })!);
    const centerExpr = cropCenterExpr([{ t: 0, x: 0.2 }, { t: 5, x: 0.8 }], 2, 8);
    await run("ffmpeg", renderArgs({ input: src, output: out, kind: "short", ranges, hasAudio: true, frame: { mode: "track", centerExpr }, assPath: ass }));
    const m = await probe("ffprobe", out);
    expect([m.width, m.height, m.hasAudio]).toEqual([1080, 1920, true]);
    expect(m.durationSec).toBeCloseTo(6, 0);
  }, 60_000);

  it("renders a blurred-background fit short without audio", async () => {
    const out = join(dir, "fit.mp4");
    await run("ffmpeg", renderArgs({ input: silent, output: out, kind: "short", ranges: [{ startSec: 0, endSec: 4 }], hasAudio: false, frame: { mode: "fit" } }));
    const m = await probe("ffprobe", out);
    expect([m.width, m.height, m.hasAudio]).toEqual([1080, 1920, false]);
  }, 60_000);

  it("jump-cuts a long edit from several ranges", async () => {
    const out = join(dir, "long.mp4");
    const ass = join(dir, "long.ass");
    const ranges = [
      { startSec: 1, endSec: 3 },
      { startSec: 5, endSec: 6.5 },
      { startSec: 8, endSec: 9 },
    ];
    await writeFile(ass, buildAss({ words: mapWordsToOutput(words, ranges), width: 1920, height: 1080, kind: "long", style: null })!);
    await run("ffmpeg", renderArgs({ input: src, output: out, kind: "long", ranges, hasAudio: true, assPath: ass }));
    const m = await probe("ffprobe", out);
    expect([m.width, m.height]).toEqual([1920, 1080]);
    expect(m.durationSec).toBeCloseTo(4.5, 0);
  }, 60_000);

  it("burns in a client logo watermark under the captions", async () => {
    const logo = join(dir, "logo.png");
    await run("ffmpeg", ["-y", "-f", "lavfi", "-i", "color=c=red@0.5:size=400x200,format=rgba", "-frames:v", "1", logo]);
    const fontsDir = join(dir, "fonts");
    await mkdir(fontsDir, { recursive: true });
    for (const kind of ["short", "long"] as const) {
      const out = join(dir, `logo-${kind}.mp4`);
      const ass = join(dir, `logo-${kind}.ass`);
      const ranges = [{ startSec: 0, endSec: 4 }];
      const [w, h] = kind === "short" ? [1080, 1920] : [1920, 1080];
      await writeFile(ass, buildAss({ words: mapWordsToOutput(words, ranges), width: w, height: h, kind, style: null })!);
      await run(
        "ffmpeg",
        renderArgs({
          input: src,
          output: out,
          kind,
          ranges,
          hasAudio: true,
          assPath: ass,
          fontsDir,
          logo: { path: logo, position: kind === "short" ? "top-right" : "bottom-left", scale: 0.14, opacity: 0.8 },
        }),
      );
      const m = await probe("ffprobe", out);
      expect([m.width, m.height, m.hasAudio]).toEqual([w, h, true]);
      expect(m.durationSec).toBeCloseTo(4, 0);
    }
  }, 90_000);

  it("builds the contact sheet used for speaker tracking", async () => {
    const out = join(dir, "grid.jpg");
    await run("ffmpeg", contactSheetArgs({ input: src, output: out, startSec: 0, endSec: 10, interval: 1, rows: 2 }));
    expect((await stat(out)).size).toBeGreaterThan(1000);
  }, 60_000);
});

describe("logoOverlayPosition", () => {
  it("keeps short watermarks above the app UI at the bottom", () => {
    expect(logoOverlayPosition("short", "bottom-right")).toEqual({ x: "W-w-43", y: "H-h-384" });
    expect(logoOverlayPosition("long", "top-left")).toEqual({ x: "77", y: "43" });
  });
});
