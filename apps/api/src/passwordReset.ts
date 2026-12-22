/** The "forgot password" email: where its link points, what it says and how often it is sent. */
import { and, count, eq, gte, isNotNull, schema, type Db } from "@c4y/db";
import { appOrigin, normalizeHost } from "./branding.js";
import type { Env } from "./env.js";
import { escapeHtml, type Email, type Mailer } from "./lib/email.js";

export const RESET_LINK_MINUTES = 60;
/** Emails per account per hour, so nobody can flood someone's inbox. */
const MAX_PER_HOUR = 5;

/** The host the request came from: the web app passes its /reset-password URL as redirectTo. */
export function requestedHost(resetUrl: string): string | null {
  try {
    return normalizeHost(new URL(new URL(resetUrl).searchParams.get("callbackURL") ?? "").host);
  } catch {
    return null;
  }
}

/**
 * Site the link opens: WEB_URL, or the white-label domain the person asked from
 * if they belong to that agency. The membership check matters: agencies control
 * their domain's DNS, so sending anyone else's reset token there would let an
 * agency take over accounts.
 */
async function resetSite(db: Db, env: Env, userId: string, host: string | null) {
  const fallback = { origin: env.WEB_URL.replace(/\/$/, ""), brand: "Content4You" };
  if (!host) return fallback;
  const [row] = await db
    .select({ ws: schema.workspace })
    .from(schema.workspace)
    .innerJoin(schema.workspaceMember, eq(schema.workspaceMember.workspaceId, schema.workspace.id))
    .where(
      and(
        eq(schema.workspaceMember.userId, userId),
        eq(schema.workspace.customDomain, host),
        isNotNull(schema.workspace.customDomainVerifiedAt),
      ),
    );
  if (!row) return fallback;
  const origin = appOrigin(env, row.ws);
  return origin === fallback.origin ? fallback : { origin, brand: row.ws.brandName || row.ws.name };
}

export function resetEmail(to: string, origin: string, brand: string, token: string): Email {
  // In the #fragment, so the token never reaches server logs or Referer headers.
  const link = `${origin}/reset-password#token=${encodeURIComponent(token)}`;
  const intro = `Someone asked to reset the password for your ${brand} account.`;
  const outro = `The link works once and expires in ${RESET_LINK_MINUTES} minutes. If this wasn't you, ignore this email and your password stays the same.`;
  return {
    to,
    subject: `Reset your ${brand} password`,
    text: `${intro}\n\nChoose a new password:\n${link}\n\n${outro}`,
    html: `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#18181b;max-width:480px;margin:0 auto;padding:24px">
<h1 style="font-size:20px">Reset your password</h1>
<p>${escapeHtml(intro)}</p>
<p style="margin:24px 0"><a href="${escapeHtml(link)}" style="background:#18181b;color:#ffffff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">Choose a new password</a></p>
<p>${escapeHtml(outro)}</p>
<p style="font-size:13px;color:#71717a">Button not working? Copy this link into your browser:<br>${escapeHtml(link)}</p>
</div>`,
  };
}

/** Better Auth's sendResetPassword. */
export function resetPasswordSender(db: Db, env: Env, mailer: Mailer) {
  const deliver = async (user: { id: string; email: string }, url: string, token: string) => {
    // Better Auth stores one verification row per request (value = user id), including this one.
    const [recent] = await db
      .select({ n: count() })
      .from(schema.verification)
      .where(
        and(
          eq(schema.verification.value, user.id),
          gte(schema.verification.createdAt, new Date(Date.now() - 3600_000)),
        ),
      );
    if ((recent?.n ?? 0) > MAX_PER_HOUR) return;
    const { origin, brand } = await resetSite(db, env, user.id, requestedHost(url));
    await mailer.send(resetEmail(user.email, origin, brand, token));
  };
  return async ({ user, url, token }: { user: { id: string; email: string }; url: string; token: string }) => {
    // Not awaited: a slower answer would reveal which emails have an account.
    void deliver(user, url, token).catch((e: Error) => console.error(`Password reset email failed: ${e.message}`));
  };
}
