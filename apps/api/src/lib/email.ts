/**
 * Transactional email (password resets). Sent through Resend when
 * RESEND_API_KEY and EMAIL_FROM are set. On a developer's machine without them,
 * emails are printed to the API console instead. Anywhere else there is no
 * mailer, and features that need one stay off.
 */
import type { Env } from "../env.js";

export interface Email {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface Mailer {
  send(email: Email): Promise<void>;
}

/** Emails can hold secret links, so they are only ever printed when the app runs on localhost in development. */
function isLocalDev(env: Pick<Env, "NODE_ENV" | "WEB_URL">) {
  return env.NODE_ENV !== "production" && ["localhost", "127.0.0.1"].includes(new URL(env.WEB_URL).hostname);
}

export function createMailer(
  env: Pick<Env, "NODE_ENV" | "WEB_URL" | "RESEND_API_KEY" | "EMAIL_FROM">,
  fetchFn: typeof fetch = fetch,
): Mailer | null {
  const { RESEND_API_KEY: key, EMAIL_FROM: from } = env;
  if (key && from) {
    return {
      async send(email) {
        const res = await fetchFn("https://api.resend.com/emails", {
          method: "POST",
          headers: { authorization: `Bearer ${key}`, "content-type": "application/json", "user-agent": "app-api/1.0" },
          body: JSON.stringify({ from, to: [email.to], subject: email.subject, text: email.text, html: email.html }),
          signal: AbortSignal.timeout(15_000),
        });
        if (!res.ok) throw new Error(`Resend answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
      },
    };
  }
  if (isLocalDev(env)) {
    return {
      async send(email) {
        console.log(`\n--- Email (not sent: RESEND_API_KEY / EMAIL_FROM not set) ---\nTo: ${email.to}\nSubject: ${email.subject}\n\n${email.text}\n---\n`);
      },
    };
  }
  return null;
}

export const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
