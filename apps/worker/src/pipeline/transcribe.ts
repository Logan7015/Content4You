import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TranscriptSegment } from "@c4y/shared";
import type { WorkerEnv } from "../env.js";
import { run } from "../ffmpeg.js";
import { round } from "./timeline.js";

export interface TranscriptResult {
  language: string | null;
  segments: TranscriptSegment[];
  provider: string;
}

const DEEPGRAM_MODEL = "nova-3";

/**
 * Speech to text with word-level timestamps (Deepgram).
 *
 * Audio is extracted with ffmpeg first (mono, 16 kHz, 48 kbps MP3, roughly
 * 20 MB per hour) and sent as bytes, so it works the same with local storage
 * that Deepgram can't reach and with R2/S3 in production.
 *
 * Returns null when no provider is configured or the video has no audio.
 */
export async function transcribe(
  env: WorkerEnv,
  sourceUrl: string,
  opts: { hasAudio: boolean },
): Promise<TranscriptResult | null> {
  if (!env.DEEPGRAM_API_KEY || !opts.hasAudio) return null;

  const dir = await mkdtemp(join(tmpdir(), "c4y-audio-"));
  try {
    const audio = join(dir, "audio.mp3");
    await run(env.FFMPEG_PATH, [
      "-y", "-i", sourceUrl,
      "-vn", "-ac", "1", "-ar", "16000",
      "-c:a", "libmp3lame", "-b:a", "48k",
      audio,
    ]);

    const params = new URLSearchParams({
      model: DEEPGRAM_MODEL,
      smart_format: "true",
      punctuate: "true",
      detect_language: "true",
    });
    const res = await fetch(`https://api.deepgram.com/v1/listen?${params}`, {
      method: "POST",
      headers: { Authorization: `Token ${env.DEEPGRAM_API_KEY}`, "Content-Type": "audio/mpeg" },
      body: await readFile(audio),
      signal: AbortSignal.timeout(15 * 60_000),
    });
    if (!res.ok) throw new Error(`Deepgram ${res.status}: ${(await res.text()).slice(0, 500)}`);
    const json = (await res.json()) as DeepgramResponse;

    return {
      language: json.results?.channels?.[0]?.detected_language ?? null,
      segments: segmentsFromDeepgram(json),
      provider: `deepgram:${DEEPGRAM_MODEL}`,
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

interface DeepgramWord {
  word: string;
  punctuated_word?: string;
  start: number;
  end: number;
}
export interface DeepgramResponse {
  results?: {
    channels?: { detected_language?: string; alternatives?: { words?: DeepgramWord[] }[] }[];
  };
}

/**
 * Turns Deepgram's flat word list into sentence-sized segments.
 * A segment ends at sentence punctuation, at a pause over 1s, or after 40
 * words. Sentence-sized segments are what clip selection snaps to.
 */
export function segmentsFromDeepgram(json: DeepgramResponse): TranscriptSegment[] {
  const words = json.results?.channels?.[0]?.alternatives?.[0]?.words ?? [];
  const segments: TranscriptSegment[] = [];
  let cur: { startSec: number; endSec: number; text: string }[] = [];

  const flush = () => {
    if (!cur.length) return;
    segments.push({
      startSec: cur[0]!.startSec,
      endSec: cur[cur.length - 1]!.endSec,
      text: cur.map((w) => w.text).join(" "),
      words: cur,
    });
    cur = [];
  };

  for (const w of words) {
    const text = (w.punctuated_word ?? w.word).trim();
    if (!text) continue;
    const prev = cur[cur.length - 1];
    if (prev && w.start - prev.endSec > 1) flush();
    cur.push({ startSec: round(w.start), endSec: round(w.end), text });
    if (/[.?!]["')\]]?$/.test(text) || cur.length >= 40) flush();
  }
  flush();
  return segments;
}
