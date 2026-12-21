import { describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { clip, fallbackConcepts, profileToText } from "./copy.js";
import { composeAd, escapeXml, fitText, readableOn, textSvg, textWidth, wrapText } from "./compose.js";
import { generateAdImage, generationSize } from "./image.js";
import type { WorkerEnv } from "../env.js";

describe("ad copy helpers", () => {
  it("trims long copy at a word boundary with an ellipsis", () => {
    expect(clip("Short one", 20)).toBe("Short one");
    const out = clip("Fresh roasted coffee delivered to your door every single week", 30);
    expect(out.length).toBeLessThanOrEqual(30);
    expect(out.endsWith("…")).toBe(true);
    expect(out).not.toMatch(/\s…$/);
  });

  it("builds templated concepts from the profile alone", () => {
    const ads = fallbackConcepts(
      { businessName: "BeanCo", industry: "Coffee roaster", offers: "Weekly subscription\nOffice coffee", callToAction: "Order now" },
      3,
      null,
    );
    expect(ads).toHaveLength(3);
    expect(ads[0]!.headline).toBe("Weekly subscription");
    expect(ads[1]!.headline).toBe("Office coffee");
    expect(ads.every((a) => a.callToAction === "Order now")).toBe(true);
    expect(ads[0]!.caption).toContain("#BeanCo");
  });

  it("uses the brief as the first headline", () => {
    expect(fallbackConcepts({ businessName: "BeanCo" }, 1, "Black Friday: 20% off")[0]!.headline).toBe("Black Friday: 20% off");
  });

  it("leaves empty profile fields out of the prompt", () => {
    expect(profileToText({ businessName: "BeanCo", industry: "", website: "beanco.co.za" })).toBe(
      "Business name: BeanCo\nWebsite: beanco.co.za",
    );
  });
});

describe("ad layout", () => {
  it("wraps words to the width", () => {
    const lines = wrapText("one two three four five six seven eight", textWidth("one two three", 40, 0.6), 40, 0.6);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join(" ")).toBe("one two three four five six seven eight");
  });

  it("shrinks text to fit the line limit, then truncates", () => {
    const fit = fitText("A fairly long headline that needs a couple of lines", 920, 92, 56, 3, 0.6);
    expect(fit.lines.length).toBeLessThanOrEqual(3);
    const tooLong = fitText("word ".repeat(80), 920, 92, 56, 3, 0.6);
    expect(tooLong.size).toBe(56);
    expect(tooLong.lines).toHaveLength(3);
    expect(tooLong.lines[2]!.endsWith("…")).toBe(true);
  });

  it("escapes copy before it goes into the SVG", () => {
    expect(escapeXml(`Tom & Jerry's <b>"deal"</b>`)).toBe("Tom &amp; Jerry&apos;s &lt;b&gt;&quot;deal&quot;&lt;/b&gt;");
    const svg = textSvg({ format: "square", background: null, headline: "<script>", body: "", callToAction: "Go" }, 1080, 1080, "#000000", false);
    expect(svg).not.toContain("<script>");
  });

  it("picks readable button text", () => {
    expect(readableOn("#FFFFFF")).toBe("#000000");
    expect(readableOn("#F2B705")).toBe("#000000");
    expect(readableOn("#1B1640")).toBe("#FFFFFF");
  });

  it("renders each format at its size, with or without a picture", async () => {
    const photo = await sharp({ create: { width: 1024, height: 1536, channels: 3, background: "#336699" } }).png().toBuffer();
    for (const [format, w, h] of [["square", 1080, 1080], ["portrait", 1080, 1350], ["story", 1080, 1920]] as const) {
      for (const background of [photo, null]) {
        const png = await composeAd({ format, background, headline: "Hello there", body: "Supporting line", callToAction: "Book now" });
        const meta = await sharp(png).metadata();
        expect([meta.width, meta.height, meta.format]).toEqual([w, h, "png"]);
      }
    }
  });
});

describe("ad image", () => {
  const env = { OPENAI_API_KEY: "sk-test", IMAGE_AI_MODEL: "gpt-image-2", IMAGE_AI_QUALITY: "medium" } as WorkerEnv;

  it("asks for a square picture for square ads and a tall one otherwise", () => {
    expect(generationSize("square")).toBe("1024x1024");
    expect(generationSize("portrait")).toBe("1024x1536");
    expect(generationSize("story")).toBe("1024x1536");
  });

  it("returns null without a key", async () => {
    expect(await generateAdImage({ env: { ...env, OPENAI_API_KEY: undefined }, prompt: "x", size: "1024x1024" })).toBeNull();
  });

  it("decodes the base64 image and tells the model to leave text out", async () => {
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      expect(body).toMatchObject({ model: "gpt-image-2", size: "1024x1536", quality: "medium" });
      expect(body.prompt).toMatch(/no text/i);
      return new Response(JSON.stringify({ data: [{ b64_json: Buffer.from("png-bytes").toString("base64") }] }), { status: 200 });
    });
    const out = await generateAdImage({ env, prompt: "a cafe", size: "1024x1536", fetchImpl: fetchImpl as typeof fetch });
    expect(out?.toString()).toBe("png-bytes");
  });

  it("throws the API's error message", async () => {
    const fetchImpl = (async () =>
      new Response(JSON.stringify({ error: { message: "Billing hard limit reached" } }), { status: 400 })) as typeof fetch;
    await expect(generateAdImage({ env, prompt: "x", size: "1024x1024", fetchImpl })).rejects.toThrow("Billing hard limit reached");
  });
});
