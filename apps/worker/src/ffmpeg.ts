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
}

export async function probe(ffprobe: string, input: string): Promise<ProbeResult> {
  const out = await run(ffprobe, ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", input]);
  const json = JSON.parse(out) as {
    format?: { duration?: string };
    streams?: { codec_type?: string; width?: number; height?: number }[];
  };
  const v = json.streams?.find((s) => s.codec_type === "video");
  return { durationSec: Number(json.format?.duration ?? 0), width: v?.width ?? null, height: v?.height ?? null };
}

/**
 * Builds ffmpeg args to cut [start, end] and format it.
 * short: center-crop to 9:16 at 1080x1920. long: 1920 wide, keep aspect.
 * TODO(backend): face/speaker-tracked reframe (clip.reframe) and burned-in
 * captions from the transcript (ASS subtitles via the `subtitles` filter).
 */
export function renderArgs(opts: { input: string; output: string; startSec: number; endSec: number; kind: "short" | "long" }) {
  const vf =
    opts.kind === "short"
      ? "crop='min(iw,ih*9/16)':'min(ih,iw*16/9)',scale=1080:1920,setsar=1"
      : "scale=1920:-2,setsar=1";
  return [
    "-y",
    "-ss", String(opts.startSec),
    "-to", String(opts.endSec),
    "-i", opts.input,
    "-vf", vf,
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "21",
    "-c:a", "aac", "-b:a", "160k",
    "-movflags", "+faststart",
    opts.output,
  ];
}

export function thumbnailArgs(input: string, output: string, atSec: number) {
  return ["-y", "-ss", String(atSec), "-i", input, "-frames:v", "1", "-q:v", "3", output];
}
