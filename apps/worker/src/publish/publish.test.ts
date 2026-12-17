import { afterEach, describe, expect, it, vi } from "vitest";
import { PublishError } from "./http.js";
import { publishInstagram } from "./instagram.js";
import { buildPostInfo, chunkPlan, pickPrivacy } from "./tiktok.js";
import { needsRefresh } from "./tokens.js";
import type { PublishInput } from "./types.js";
import { youtubeTitle, youtubeUrl } from "./youtube.js";

const MB = 1024 * 1024;

describe("TikTok chunk plan", () => {
  it("sends small files in one chunk", () => {
    expect(chunkPlan(3 * MB)).toMatchObject({ chunkSize: 3 * MB, count: 1 });
    expect(chunkPlan(64 * MB)).toMatchObject({ count: 1 });
  });

  it("splits large files and folds the remainder into the last chunk", () => {
    const size = 100 * MB + 123;
    const plan = chunkPlan(size);
    expect(plan.count).toBe(Math.floor(size / plan.chunkSize));
    expect(plan.chunks.at(-1)!.end).toBe(size - 1);
    const lastLen = plan.chunks.at(-1)!.end - plan.chunks.at(-1)!.start + 1;
    expect(lastLen).toBeLessThanOrEqual(128 * MB);
    for (const c of plan.chunks.slice(0, -1)) expect(c.end - c.start + 1).toBe(plan.chunkSize);
  });

  it("prefers public posting, falls back to private for unaudited apps", () => {
    expect(pickPrivacy(["SELF_ONLY", "PUBLIC_TO_EVERYONE"])).toBe("PUBLIC_TO_EVERYONE");
    expect(pickPrivacy(["SELF_ONLY"])).toBe("SELF_ONLY");
    expect(() => pickPrivacy([])).toThrow(PublishError);
  });
});

describe("TikTok post settings", () => {
  const creator = { privacy_level_options: ["PUBLIC_TO_EVERYONE", "SELF_ONLY"], duet_disabled: true };
  const opts = {
    privacyLevel: "SELF_ONLY" as const,
    allowComments: false,
    allowDuet: true,
    allowStitch: true,
    isYourBrand: true,
    isBrandedContent: false,
  };

  it("uses the user's choices, but never re-enables what the creator turned off", () => {
    expect(buildPostInfo("cap", creator, opts)).toMatchObject({
      title: "cap",
      privacy_level: "SELF_ONLY",
      disable_comment: true,
      disable_duet: true,
      disable_stitch: false,
      brand_organic_toggle: true,
      brand_content_toggle: false,
    });
  });

  it("fails without retry when the chosen privacy is no longer allowed", () => {
    expect(() => buildPostInfo("cap", { privacy_level_options: ["SELF_ONLY"] }, { ...opts, privacyLevel: "PUBLIC_TO_EVERYONE" })).toThrow(
      expect.objectContaining({ retryable: false }),
    );
  });

  it("falls back to the most open allowed level when no choice was given", () => {
    expect(buildPostInfo("cap", creator, null).privacy_level).toBe("PUBLIC_TO_EVERYONE");
  });
});

describe("YouTube helpers", () => {
  it("cleans titles", () => {
    expect(youtubeTitle("  <b>Hello</b>   world ")).toBe("bHello/b world");
    expect(youtubeTitle("x".repeat(150))).toHaveLength(100);
    expect(youtubeTitle("<>")).toBe("Untitled");
  });
  it("links shorts and long videos", () => {
    expect(youtubeUrl("abc", "short")).toBe("https://www.youtube.com/shorts/abc");
    expect(youtubeUrl("abc", "long")).toBe("https://www.youtube.com/watch?v=abc");
  });
});

describe("token refresh timing", () => {
  const now = Date.now();
  const day = 24 * 3600_000;
  it("refreshes short-lived tokens just before expiry", () => {
    expect(needsRefresh({ platform: "youtube", tokenExpiresAt: new Date(now + 60_000), updatedAt: new Date(now) }, now)).toBe(true);
    expect(needsRefresh({ platform: "youtube", tokenExpiresAt: new Date(now + 30 * 60_000), updatedAt: new Date(now) }, now)).toBe(false);
  });
  it("refreshes Instagram tokens early, but only once they are a day old", () => {
    const exp = new Date(now + 5 * day);
    expect(needsRefresh({ platform: "instagram", tokenExpiresAt: exp, updatedAt: new Date(now - 2 * day) }, now)).toBe(true);
    expect(needsRefresh({ platform: "instagram", tokenExpiresAt: exp, updatedAt: new Date(now - 3600_000) }, now)).toBe(false);
  });
});

describe("Instagram publishing", () => {
  afterEach(() => vi.unstubAllGlobals());

  const input = (over: Partial<PublishInput> = {}): PublishInput =>
    ({
      env: { INSTAGRAM_GRAPH_VERSION: "v24.0" },
      accessToken: "tok",
      account: { externalId: "17841" },
      clip: {},
      caption: "Hello",
      tiktokOptions: null,
      videoUrl: "https://storage/clip.mp4",
      externalPostId: null,
      saveProgress: vi.fn(async () => {}),
      log: () => {},
      ...over,
    }) as unknown as PublishInput;

  it("creates a container, waits for it, publishes and returns the permalink", async () => {
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push(`${init?.method ?? "GET"} ${new URL(url).pathname}`);
        const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });
        if (url.includes("/17841/media_publish")) return json({ id: "media1" });
        if (url.includes("/17841/media")) {
          const body = init!.body as URLSearchParams;
          expect(body.get("media_type")).toBe("REELS");
          expect(body.get("video_url")).toBe("https://storage/clip.mp4");
          return json({ id: "c1" });
        }
        if (url.includes("/c1?")) return json({ status_code: "FINISHED" });
        if (url.includes("/media1?")) return json({ permalink: "https://instagram.com/reel/xyz" });
        throw new Error(`unexpected ${url}`);
      }),
    );
    const i = input();
    const res = await publishInstagram(i);
    expect(res).toEqual({ externalPostId: "media1", publishedUrl: "https://instagram.com/reel/xyz" });
    expect(i.saveProgress).toHaveBeenCalledWith("container:c1");
    expect(calls).toEqual([
      "POST /v24.0/17841/media",
      "GET /v24.0/c1",
      "POST /v24.0/17841/media_publish",
      "GET /v24.0/media1",
    ]);
  });

  it("fails without retry when Instagram rejects the video", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        new Response(JSON.stringify(url.includes("/media") ? { id: "c1" } : { status_code: "ERROR", status: "bad format" })),
      ),
    );
    await expect(publishInstagram(input())).rejects.toMatchObject({ retryable: false });
  });

  it("does not create a second container when resuming one that already published", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ status_code: "PUBLISHED" })));
    vi.stubGlobal("fetch", f);
    const res = await publishInstagram(input({ externalPostId: "container:c9" }));
    expect(res.externalPostId).toBe("c9");
    expect(f).toHaveBeenCalledTimes(1);
  });
});
