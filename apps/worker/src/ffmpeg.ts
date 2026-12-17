import { spawn } from "node:child_process";

export function run(bin: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    p.stdout.on("data", (d: Buffer) => (out += d));
    p.stderr.on("data", (d: Buffer) => (err += d));
    p.on("error", reject);
    p.on("close", (code) =>
      code === 0 ? resolve(out) : reject(new Error(`${bin} exited with ${code}: ${err.slice(-2000)}`)),
    );
  });
}

export interface ProbeResult {
  durationSec: number;
  width: number | null;
  height: number | null;
  hasAudio: boolean;
}

export async function probe(ffprobe: string, input: string): Promise<ProbeResult> {
  const out = await run(ffprobe, ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", input]);
  const json = JSON.parse(out) as {
    format?: { duration?: string };
    streams?: { codec_type?: string; width?: number; height?: number }[];
  };
  const v = json.streams?.find((s) => s.codec_type === "video");
  return {
    durationSec: Number(json.format?.duration ?? 0),
    width: v?.width ?? null,
    height: v?.height ?? null,
    hasAudio: !!json.streams?.some((s) => s.codec_type === "audio"),
  };
}

export interface RenderPlan {
  input: string;
  output: string;
  kind: "short" | "long";
  /** Source-time ranges to keep, in order (at least one). Played back to back. */
  ranges: { startSec: number; endSec: number }[];
  hasAudio: boolean;
  /**
   * Shorts only. center/track: crop a 9:16 window; centerExpr is an ffmpeg
   * expression in t for the crop centre as a fraction of source width.
   * fit: whole frame over a blurred, zoomed copy of itself.
   */
  frame?: { mode: "center" | "track" | "fit"; centerExpr?: string };
  /** ASS subtitle file to burn in (already on the output timeline). */
  assPath?: string;
  /** Folder of extra fonts for the captions (a client's brand font). */
  fontsDir?: string;
  /** A client's logo burned in as a watermark, under the captions. */
  logo?: {
    path: string;
    position: "top-left" | "top-right" | "bottom-left" | "bottom-right";
    /** Width as a fraction of the output width. */
    scale: number;
    opacity: number;
  };
}

/** Pixel position of a watermark, kept clear of the TikTok/Reels UI on shorts. */
export function logoOverlayPosition(kind: "short" | "long", position: NonNullable<RenderPlan["logo"]>["position"]) {
  const [w, h] = kind === "short" ? [1080, 1920] : [1920, 1080];
  const side = Math.round(w * 0.04);
  const top = Math.round(h * (kind === "short" ? 0.06 : 0.04));
  const bottom = Math.round(h * (kind === "short" ? 0.2 : 0.04));
  const x = position.endsWith("left") ? `${side}` : `W-w-${side}`;
  const y = position.startsWith("top") ? `${top}` : `H-h-${bottom}`;
  return { x, y };
}

/**
 * Builds ffmpeg args for one clip.
 * short: 1080x1920, speaker-tracked crop or blurred-background fit.
 * long:  1920x1080, letterboxed if the source isn't 16:9.
 * Multiple ranges are trimmed and concatenated (jump cuts); captions are
 * burned in last so they sit on top of everything.
 */
export function renderArgs(p: RenderPlan) {
  const first = p.ranges[0]!;
  const last = p.ranges[p.ranges.length - 1]!;
  const base = first.startSec;
  const f: string[] = [];
  let v = "[0:v]";
  let a: string | null = p.hasAudio ? "0:a:0" : null;

  if (p.ranges.length > 1) {
    const parts: string[] = [];
    p.ranges.forEach((r, i) => {
      const s = (r.startSec - base).toFixed(3);
      const e = (r.endSec - base).toFixed(3);
      f.push(`[0:v]trim=start=${s}:end=${e},setpts=PTS-STARTPTS[v${i}]`);
      parts.push(`[v${i}]`);
      if (p.hasAudio) {
        f.push(`[0:a]atrim=start=${s}:end=${e},asetpts=PTS-STARTPTS[a${i}]`);
        parts.push(`[a${i}]`);
      }
    });
    f.push(`${parts.join("")}concat=n=${p.ranges.length}:v=1:a=${p.hasAudio ? 1 : 0}${p.hasAudio ? "[vc][ac]" : "[vc]"}`);
    v = "[vc]";
    a = p.hasAudio ? "[ac]" : null;
  }

  if (p.kind === "short") {
    const mode = p.frame?.mode ?? "center";
    if (mode === "fit") {
      f.push(
        `${v}split[bgsrc][fgsrc]`,
        `[bgsrc]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=30:2,eq=brightness=-0.08[bg]`,
        `[fgsrc]scale=1080:1920:force_original_aspect_ratio=decrease[fg]`,
        `[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1[framed]`,
      );
    } else {
      const cx = mode === "track" && p.frame?.centerExpr ? p.frame.centerExpr : "0.5";
      f.push(
        `${v}crop=w='min(iw,trunc(ih*9/16/2)*2)':h='min(ih,trunc(iw*16/9/2)*2)':x='max(0,min(iw-ow,(${cx})*iw-ow/2))':y='(ih-oh)/2',scale=1080:1920,setsar=1[framed]`,
      );
    }
  } else {
    f.push(`${v}scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,setsar=1[framed]`);
  }
  v = "[framed]";

  if (p.logo) {
    const outW = p.kind === "short" ? 1080 : 1920;
    const logoW = Math.max(16, Math.round((outW * Math.min(0.4, Math.max(0.05, p.logo.scale))) / 2) * 2);
    const opacity = Math.min(1, Math.max(0.1, p.logo.opacity)).toFixed(2);
    const { x, y } = logoOverlayPosition(p.kind, p.logo.position);
    f.push(
      `[1:v]scale=${logoW}:-1,format=rgba,colorchannelmixer=aa=${opacity}[logo]`,
      `${v}[logo]overlay=x=${x}:y=${y}:format=auto,format=yuv420p[branded]`,
    );
    v = "[branded]";
  }

  if (p.assPath) {
    const fonts = p.fontsDir ? `:fontsdir='${escapeFilterPath(p.fontsDir)}'` : "";
    f.push(`${v}ass=filename='${escapeFilterPath(p.assPath)}'${fonts}[vout]`);
    v = "[vout]";
  }

  return [
    "-y",
    "-ss", String(first.startSec),
    "-to", String(last.endSec),
    "-i", p.input,
    ...(p.logo ? ["-i", p.logo.path] : []),
    "-filter_complex", f.join(";"),
    "-map", v,
    ...(a ? ["-map", a] : []),
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-pix_fmt", "yuv420p",
    ...(a ? ["-c:a", "aac", "-b:a", "160k"] : []),
    "-movflags", "+faststart",
    p.output,
  ];
}

/**
 * Makes a file path safe inside an ffmpeg filter option. Backslashes become
 * slashes and quotes are dropped; a Windows drive colon ("C:") must be
 * escaped, or ffmpeg reads it as an option separator even inside quotes.
 */
export const escapeFilterPath = (path: string) => path.replace(/\\/g, "/").replace(/'/g, "").replace(/:/g, "\\:");

export function thumbnailArgs(input: string, output: string, atSec: number) {
  return ["-y", "-ss", String(atSec), "-i", input, "-frames:v", "1", "-q:v", "3", output];
}
