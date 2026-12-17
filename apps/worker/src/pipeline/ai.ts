import Anthropic from "@anthropic-ai/sdk";
import type { AnthropicBeta, BetaFallbacksParam } from "@anthropic-ai/sdk/resources/beta";
import type { WorkerEnv } from "../env.js";

/** Claude client, or null when no key is configured (pipeline falls back to non-AI behaviour). */
export function claudeClient(env: WorkerEnv): Anthropic | null {
  return env.ANTHROPIC_API_KEY ? new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }) : null;
}

/**
 * If the model declines a request (a false positive on a safety classifier),
 * the API re-runs it on a fallback model chosen by refusal category instead
 * of returning nothing.
 */
export const REFUSAL_FALLBACK: { betas: AnthropicBeta[]; fallbacks: BetaFallbacksParam } = {
  betas: ["server-side-fallback-2026-07-01"],
  fallbacks: "default",
};
