import type { TranscriptSegment } from "@c4y/shared";
import type { WorkerEnv } from "../env.js";

/**
 * Speech to text with word-level timestamps.
 * TODO(backend): call a real provider (e.g. OpenAI Whisper, Deepgram or
 * AssemblyAI). Extract audio first with ffmpeg (-vn -ac 1 -ar 16000) to keep
 * uploads small. Return null when no provider is configured.
 */
export async function transcribe(
  _env: WorkerEnv,
  _sourceUrl: string,
): Promise<{ language: string | null; segments: TranscriptSegment[]; provider: string } | null> {
  return null;
}
