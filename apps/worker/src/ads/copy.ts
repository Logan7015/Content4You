import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import type { BusinessProfile } from "@c4y/shared";
import type { WorkerEnv } from "../env.js";
import { claudeClient, REFUSAL_FALLBACK } from "../pipeline/ai.js";

/** One ad idea: the words on the image, the post text, and what the picture shows. */
export interface AdConcept {
  headline: string;
  body: string;
  callToAction: string;
  caption: string;
  imagePrompt: string;
}

/** Hard limits so the copy fits the layout in compose.ts. */
export const COPY_LIMITS = { headline: 48, body: 110, callToAction: 24 } as const;

export const conceptsSchema = z.object({
  ads: z.array(
    z.object({
      angle: z.string(),
      headline: z.string(),
      body: z.string(),
      callToAction: z.string(),
      caption: z.string(),
      imagePrompt: z.string(),
    }),
  ),
});

const SYSTEM_PROMPT = `You are a senior performance-marketing copywriter and art director at an agency that makes paid and organic social image ads (Instagram, Facebook, TikTok) for small and mid-sized businesses.

You get a business profile and how many ads to make. Make that many distinct ads, each from a different angle (e.g. the main offer, a customer pain point, social proof or trust, a seasonal or urgency hook, what makes them different). If the user gives a brief for this batch, every ad must serve it.

For each ad:
- angle: a few words naming the angle.
- headline: the big text on the image. At most ${COPY_LIMITS.headline} characters, ideally 3-7 words. Specific and concrete, no puns that need explaining, no ALL CAPS, no emoji, no hashtags.
- body: one supporting line under the headline, at most ${COPY_LIMITS.body} characters. Can be empty if the headline says it all.
- callToAction: button text, at most ${COPY_LIMITS.callToAction} characters, e.g. "Book now", "Shop the range". Use the profile's call to action when it fits.
- caption: the post text that goes with the image: 1-3 short sentences in the brand's tone, then 3-5 relevant hashtags. Mention the location or website if given.
- imagePrompt: a prompt for an image model to make the background photo or illustration. Describe the subject, setting, lighting, mood and composition concretely (e.g. "close-up of a barista pouring latte art in a sunlit cafe, shallow depth of field, warm tones"). Show the product, service or the customer's outcome. Keep the lower third of the frame calm and uncluttered because text goes there. Never ask for text, letters, logos, signage, watermarks or UI in the image. No real people's names or likenesses, no trademarks.

Rules:
- Only claim what the profile supports. Don't invent prices, discounts, awards, statistics, guarantees or testimonials.
- Respect anything in the notes about what to avoid or always mention.
- Write in the language the profile is written in.`;

export function profileToText(p: BusinessProfile): string {
  const lines: [string, string | undefined][] = [
    ["Business name", p.businessName],
    ["Industry", p.industry],
    ["What they do", p.description],
    ["Audience", p.audience],
    ["Products, services, offers", p.offers],
    ["Location", p.location],
    ["Website", p.website],
    ["Tone of voice", p.tone],
    ["Preferred call to action", p.callToAction],
    ["Notes (must follow)", p.notes],
  ];
  return lines
    .filter(([, v]) => v && v.trim())
    .map(([k, v]) => `${k}: ${v!.trim()}`)
    .join("\n");
}

/**
 * Writes `count` ad concepts from the business profile with Claude. Without an
 * API key, or if the call fails, falls back to simple templated concepts so
 * the batch still renders.
 */
export async function writeAdConcepts(opts: {
  env: WorkerEnv;
  profile: BusinessProfile;
  count: number;
  brief: string | null;
  log: (msg: string) => void;
}): Promise<AdConcept[]> {
  const { env, profile, count, brief, log } = opts;
  const client = claudeClient(env);
  if (!client) return fallbackConcepts(profile, count, brief);

  try {
    const response = await client.beta.messages.parse({
      model: env.CLIP_AI_MODEL,
      ...REFUSAL_FALLBACK,
      max_tokens: 8000,
      output_config: { effort: "medium", format: betaZodOutputFormat(conceptsSchema) },
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: "user",
          content: [
            `Make ${count} ad${count === 1 ? "" : "s"}.`,
            brief ? `Brief for this batch: ${brief}` : "No brief: pick the strongest angles for this business.",
            "",
            "Business profile:",
            profileToText(profile),
          ].join("\n"),
        },
      ],
    });
    const ads = response.parsed_output?.ads ?? [];
    if (response.stop_reason === "refusal" || !ads.length) {
      log(`ad copy: no usable answer (stop_reason=${response.stop_reason}), using templates`);
      return fallbackConcepts(profile, count, brief);
    }
    const concepts = ads.slice(0, count).map(cleanConcept);
    // Top up if Claude returned fewer than asked.
    return concepts.length < count ? [...concepts, ...fallbackConcepts(profile, count - concepts.length, brief)] : concepts;
  } catch (err) {
    log(`ad copy failed, using templates: ${(err as Error).message}`);
    return fallbackConcepts(profile, count, brief);
  }
}

/** Trims copy to the layout limits at a word boundary. */
export function clip(text: string, max: number): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,.;:–-]+$/, "")}…`;
}

export function cleanConcept(c: z.infer<typeof conceptsSchema>["ads"][number]): AdConcept {
  return {
    headline: clip(c.headline, COPY_LIMITS.headline),
    body: clip(c.body, COPY_LIMITS.body),
    callToAction: clip(c.callToAction, COPY_LIMITS.callToAction),
    caption: c.caption.trim(),
    imagePrompt: c.imagePrompt.trim(),
  };
}

/** Plain concepts from the profile alone, used when Claude isn't available. */
export function fallbackConcepts(p: BusinessProfile, count: number, brief: string | null): AdConcept[] {
  const name = p.businessName?.trim() || "Us";
  const cta = clip(p.callToAction?.trim() || (p.website ? "Visit our website" : "Get in touch"), COPY_LIMITS.callToAction);
  const offers = (p.offers ?? "")
    .split(/\n|;|•/)
    .map((s) => s.trim())
    .filter(Boolean);
  const subject = p.industry?.trim() || "small business";
  const headlines = [
    brief || offers[0] || `${name}`,
    offers[1] || (p.location ? `Proudly serving ${p.location}` : `Meet ${name}`),
    offers[2] || `Why customers choose ${name}`,
    offers[3] || `Made for ${p.audience?.split(/[,.]/)[0]?.trim() || "you"}`,
    `${name}: ${p.industry || "here to help"}`,
    `Ready when you are`,
  ];
  const body = clip(p.description?.split(/(?<=[.!?])\s/)[0] ?? "", COPY_LIMITS.body);
  const tags = [name, p.industry, p.location]
    .filter(Boolean)
    .map((t) => `#${t!.replace(/[^\p{L}\p{N}]+/gu, "")}`)
    .filter((t) => t.length > 1)
    .join(" ");
  return Array.from({ length: count }, (_, i) => {
    const headline = clip(headlines[i % headlines.length]!, COPY_LIMITS.headline);
    return {
      headline,
      body,
      callToAction: cta,
      caption: [headline + ".", body, p.website ?? "", tags].filter(Boolean).join(" ").replace(/\.\./g, "."),
      imagePrompt: `A clean, bright, professional photo representing a ${subject}${p.location ? ` in ${p.location}` : ""}, natural light, calm uncluttered lower third, no text`,
    };
  });
}
