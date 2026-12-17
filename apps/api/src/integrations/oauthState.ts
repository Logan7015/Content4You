/**
 * The OAuth `state` parameter: who started the connect flow, for which
 * platform, and until when it is valid. HMAC-signed so the callback can trust it
 * without a server-side store.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { Platform } from "@c4y/shared";

export interface OAuthState {
  workspaceId: string;
  userId: string;
  platform: Platform;
  /** Agency client the account is being connected for. */
  clientId?: string | null;
  /** Unix ms */
  exp: number;
  nonce: string;
}

const TTL_MS = 15 * 60_000;

const sign = (payload: string, secret: string) =>
  createHmac("sha256", `oauth-state:${secret}`).update(payload).digest("base64url");

export function createState(
  input: Pick<OAuthState, "workspaceId" | "userId" | "platform" | "clientId">,
  secret: string,
  now = Date.now(),
): string {
  const state: OAuthState = { ...input, exp: now + TTL_MS, nonce: randomBytes(8).toString("base64url") };
  const payload = Buffer.from(JSON.stringify(state)).toString("base64url");
  return `${payload}.${sign(payload, secret)}`;
}

/** Returns the state if the signature is valid and it has not expired, else null. */
export function verifyState(value: string, secret: string, now = Date.now()): OAuthState | null {
  const [payload, sig] = value.split(".");
  if (!payload || !sig) return null;
  const expected = Buffer.from(sign(payload, secret));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const state = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as OAuthState;
    return state.exp > now ? state : null;
  } catch {
    return null;
  }
}
