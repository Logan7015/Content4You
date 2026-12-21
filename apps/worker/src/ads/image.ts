import type { AdFormat } from "@c4y/shared";
import type { WorkerEnv } from "../env.js";

/**
 * Image sizes we ask the model for. Square ads get a square picture; portrait
 * (4:5) and story (9:16) share one tall picture that compose.ts crops.
 */
export function generationSize(format: AdFormat): "1024x1024" | "1024x1536" {
  return format === "square" ? "1024x1024" : "1024x1536";
}

/** Added to every prompt: we lay the text over the picture ourselves, so the model must leave it out. */
export const PROMPT_SUFFIX =
  " Photorealistic advertising photography unless the description says otherwise. Absolutely no text, words, letters, numbers, logos, signage, captions or watermarks anywhere in the image. Leave the lower third calm and uncluttered.";

/**
 * Makes the ad's background picture with OpenAI's image API. Returns null
 * without OPENAI_API_KEY, so the caller falls back to a plain branded
 * background. Throws on API errors.
 */
export async function generateAdImage(opts: {
  env: WorkerEnv;
  prompt: string;
  size: "1024x1024" | "1024x1536";
  fetchImpl?: typeof fetch;
}): Promise<Buffer | null> {
  const { env, prompt, size } = opts;
  if (!env.OPENAI_API_KEY) return null;
  const res = await (opts.fetchImpl ?? fetch)("https://api.openai.com/v1/images/generations", {
    method: "POST",
    headers: { authorization: `Bearer ${env.OPENAI_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({
      model: env.IMAGE_AI_MODEL,
      prompt: prompt + PROMPT_SUFFIX,
      size,
      quality: env.IMAGE_AI_QUALITY,
      output_format: "png",
      n: 1,
    }),
    signal: AbortSignal.timeout(180_000),
  });
  const json = (await res.json().catch(() => null)) as {
    data?: { b64_json?: string }[];
    error?: { message?: string; code?: string };
  } | null;
  if (!res.ok) {
    throw new Error(`Image generation failed (${res.status}): ${json?.error?.message ?? res.statusText}`);
  }
  const b64 = json?.data?.[0]?.b64_json;
  if (!b64) throw new Error("Image generation returned no image");
  return Buffer.from(b64, "base64");
}
