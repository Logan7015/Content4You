import { describe, expect, it, vi } from "vitest";
import { createMailer } from "./lib/email.js";
import { requestedHost, resetEmail } from "./passwordReset.js";

const local = { NODE_ENV: "development", WEB_URL: "http://localhost:3000" } as const;
const email = { to: "a@b.co", subject: "Hi", text: "Hello", html: "<p>Hello</p>" };

describe("createMailer", () => {
  it("sends through Resend when configured", async () => {
    const fetchFn = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => new Response("{}"));
    await createMailer({ ...local, RESEND_API_KEY: "re_1", EMAIL_FROM: "App <no-reply@x.co>" }, fetchFn)!.send(email);
    const [url, init] = fetchFn.mock.calls[0]!;
    expect(url).toBe("https://api.resend.com/emails");
    expect((init!.headers as Record<string, string>).authorization).toBe("Bearer re_1");
    expect(JSON.parse(String(init!.body))).toEqual({ ...email, from: "App <no-reply@x.co>", to: ["a@b.co"] });
  });

  it("reports a refused email", async () => {
    const mailer = createMailer({ ...local, RESEND_API_KEY: "re_1", EMAIL_FROM: "x@x.co" }, async () => new Response("bad domain", { status: 403 }));
    await expect(mailer!.send(email)).rejects.toThrow("403: bad domain");
  });

  it("prints emails only on localhost in development", () => {
    expect(createMailer(local)).not.toBeNull();
    expect(createMailer({ ...local, NODE_ENV: "production" })).toBeNull();
    // NODE_ENV defaults to development, so a deployment that forgot to set it must not log reset links.
    expect(createMailer({ ...local, WEB_URL: "https://app.example.com" })).toBeNull();
  });
});

describe("password reset email", () => {
  it("links to the reset page with the token in the fragment", () => {
    const e = resetEmail("a@b.co", "https://app.example.com", "Content4You", "tok");
    expect(e.text).toContain("https://app.example.com/reset-password#token=tok");
    expect(e.html).toContain("https://app.example.com/reset-password#token=tok");
  });

  it("escapes an agency's brand name", () => {
    expect(resetEmail("a@b.co", "https://x.co", "<b>Me", "tok").html).not.toContain("<b>Me");
  });

  it("reads the site the request came from", () => {
    const url = (cb: string) => `http://localhost:4000/api/auth/reset-password/tok?callbackURL=${encodeURIComponent(cb)}`;
    expect(requestedHost(url("https://Clips.Agency.com/reset-password"))).toBe("clips.agency.com");
    expect(requestedHost(url(""))).toBeNull();
    expect(requestedHost(url("/reset-password"))).toBeNull();
  });
});
