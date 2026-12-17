/**
 * Tokens for links we hand out (team invites, client review pages).
 *
 * A token is `<id>.<version>.<hmac>`: nothing secret is stored in the database,
 * and bumping the version (review links) or deleting the row (invites) kills
 * every copy of the old link.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export type LinkPurpose = "invite" | "review";

const sign = (purpose: LinkPurpose, body: string, secret: string) =>
  createHmac("sha256", `link:${purpose}:${secret}`).update(body).digest("base64url").slice(0, 32);

export function createLinkToken(purpose: LinkPurpose, id: string, version: number, secret: string): string {
  const body = `${id}.${version}`;
  return `${body}.${sign(purpose, body, secret)}`;
}

/** Returns the id and version if the signature is valid, else null. Callers still check the row exists. */
export function verifyLinkToken(purpose: LinkPurpose, token: string, secret: string): { id: string; version: number } | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [id, versionStr, sig] = parts as [string, string, string];
  const version = Number(versionStr);
  if (!id || !Number.isInteger(version)) return null;
  const expected = Buffer.from(sign(purpose, `${id}.${versionStr}`, secret));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  return { id, version };
}

/** Value for the custom-domain TXT record: proves the agency controls the domain. */
export const domainVerificationValue = (workspaceId: string, secret: string) =>
  `c4y-verify=${createHmac("sha256", `domain:${secret}`).update(workspaceId).digest("hex").slice(0, 32)}`;
