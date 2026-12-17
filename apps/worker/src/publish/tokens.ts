/**
 * Gives the publisher a working access token, refreshing and re-encrypting
 * it first when it is about to expire.
 */
import { decryptToken, encryptToken, eq, parseTokenKey, schema, type Db } from "@c4y/db";
import type { WorkerEnv } from "../env.js";
import { fetchJson, form, PublishError } from "./http.js";

type Account = typeof schema.socialAccount.$inferSelect;

/** Refresh when the token expires within this window. */
const SKEW_MS = 5 * 60_000;
/** Instagram long-lived tokens last 60 days; refresh once fewer than this many days remain. */
const INSTAGRAM_REFRESH_WINDOW_MS = 10 * 24 * 3600_000;

interface Refreshed {
  accessToken: string;
  refreshToken?: string | null;
  expiresInSec?: number;
}

export function needsRefresh(account: Pick<Account, "platform" | "tokenExpiresAt" | "updatedAt">, now = Date.now()) {
  const exp = account.tokenExpiresAt?.getTime();
  if (!exp) return false;
  if (account.platform === "instagram") {
    // Instagram only allows refreshing tokens that are at least 24h old.
    const oldEnough = now - account.updatedAt.getTime() > 24 * 3600_000;
    return exp - now < SKEW_MS || (oldEnough && exp - now < INSTAGRAM_REFRESH_WINDOW_MS);
  }
  return exp - now < SKEW_MS;
}

export async function getAccessToken(deps: { env: WorkerEnv; db: Db }, account: Account): Promise<string> {
  const { env, db } = deps;
  let key: Buffer;
  try {
    key = parseTokenKey(env.TOKEN_ENCRYPTION_KEY);
  } catch (err) {
    throw new PublishError((err as Error).message, false);
  }
  const accessToken = decryptToken(account.accessTokenEnc, key);
  if (!needsRefresh(account)) return accessToken;

  const refreshToken = account.refreshTokenEnc ? decryptToken(account.refreshTokenEnc, key) : null;
  let fresh: Refreshed;
  try {
    fresh = await refresh(env, account.platform, accessToken, refreshToken);
  } catch (err) {
    const expired = (account.tokenExpiresAt?.getTime() ?? 0) <= Date.now();
    // Still-valid Instagram tokens can be used even if the early refresh failed.
    if (!expired && account.platform === "instagram") return accessToken;
    const e = err as PublishError;
    const authProblem = !e.retryable || e.status === 400 || e.status === 401;
    throw new PublishError(
      authProblem ? `Your ${account.platform} connection has expired. Reconnect the account and try again.` : e.message,
      !authProblem,
    );
  }

  await db
    .update(schema.socialAccount)
    .set({
      accessTokenEnc: encryptToken(fresh.accessToken, key),
      ...(fresh.refreshToken ? { refreshTokenEnc: encryptToken(fresh.refreshToken, key) } : {}),
      tokenExpiresAt: fresh.expiresInSec ? new Date(Date.now() + fresh.expiresInSec * 1000) : null,
    })
    .where(eq(schema.socialAccount.id, account.id));
  return fresh.accessToken;
}

async function refresh(
  env: WorkerEnv,
  platform: Account["platform"],
  accessToken: string,
  refreshToken: string | null,
): Promise<Refreshed> {
  switch (platform) {
    case "youtube": {
      if (!refreshToken) throw new PublishError("No YouTube refresh token", false);
      const r = await fetchJson<{ access_token: string; expires_in?: number; refresh_token?: string }>(
        "https://oauth2.googleapis.com/token",
        form({
          client_id: env.YOUTUBE_CLIENT_ID,
          client_secret: env.YOUTUBE_CLIENT_SECRET,
          refresh_token: refreshToken,
          grant_type: "refresh_token",
        }),
      );
      return { accessToken: r.access_token, refreshToken: r.refresh_token, expiresInSec: r.expires_in };
    }
    case "tiktok": {
      if (!refreshToken) throw new PublishError("No TikTok refresh token", false);
      const r = await fetchJson<{ access_token?: string; refresh_token?: string; expires_in?: number; error?: string }>(
        "https://open.tiktokapis.com/v2/oauth/token/",
        form({
          client_key: env.TIKTOK_CLIENT_KEY,
          client_secret: env.TIKTOK_CLIENT_SECRET,
          grant_type: "refresh_token",
          refresh_token: refreshToken,
        }),
      );
      if (!r.access_token) throw new PublishError(`TikTok refresh failed: ${r.error ?? "no token"}`, false);
      // TikTok may rotate the refresh token; always keep the newest.
      return { accessToken: r.access_token, refreshToken: r.refresh_token, expiresInSec: r.expires_in };
    }
    case "instagram": {
      const r = await fetchJson<{ access_token: string; expires_in?: number }>(
        `https://graph.instagram.com/refresh_access_token?${new URLSearchParams({
          grant_type: "ig_refresh_token",
          access_token: accessToken,
        })}`,
      );
      return { accessToken: r.access_token, expiresInSec: r.expires_in };
    }
  }
}
