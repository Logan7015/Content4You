import { describe, expect, it } from "vitest";
import { buildPath, createApiClient, ApiError } from "./client";

describe("buildPath", () => {
  it("fills params", () => {
    expect(buildPath("/api/videos/:id/complete", { id: "a b" })).toBe("/api/videos/a%20b/complete");
  });
  it("throws on missing params", () => {
    expect(() => buildPath("/api/videos/:id", {})).toThrow();
  });
});

describe("createApiClient", () => {
  it("validates responses and raises ApiError on failure", async () => {
    const calls: string[] = [];
    const fakeFetch = (async (url: string, init: RequestInit) => {
      calls.push(`${init.method} ${url}`);
      if (url.endsWith("/api/health")) return new Response(JSON.stringify({ ok: true, version: "1" }));
      return new Response(JSON.stringify({ error: { code: "not_found", message: "nope" } }), { status: 404 });
    }) as typeof fetch;
    const api = createApiClient({ baseUrl: "http://x", fetch: fakeFetch });
    await expect(api.health()).resolves.toEqual({ ok: true, version: "1" });
    await expect(api.getVideo({ params: { id: "v1" } })).rejects.toBeInstanceOf(ApiError);
    expect(calls).toEqual(["GET http://x/api/health", "GET http://x/api/videos/v1"]);
  });
});
