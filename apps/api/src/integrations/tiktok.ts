/**
 * TikTok creator_info for the posting screen. TikTok requires apps to show
 * the creator's name and only offer the privacy levels and interactions
 * their account allows, fetched fresh each time the screen opens.
 */
import { decryptToken, encryptToken, eq, parseTokenKey, schema, type Db } from "@c4y/db";
import { TIKTOK_PRIVACY_LEVELS, type TikTokCreatorInfo, type TikTokPrivacyLevel } from "@c4y/shared";
import type { Env } from "../env.js";
import { fetchJson, form, ProviderError } from "./http.js";

type Account = typeof schema.socialAccount.$inferSelect;

/** Access token for a TikTok account, refreshed (and saved) if it is about to expire. */
async function tiktokAccessToken(db: Db, env: Env, account: Account): Promise<string> {
  const key = parseTokenKey(env.TOKEN_ENCRYPTION_KEY);
  const exp = account.tokenExpiresAt?.getTime();
  if (!exp || exp - Date.now() > 5 * 60_000) return decryptToken(account.accessTokenEnc, key);
  if (!account.refreshTokenEnc) throw new ProviderError("Your TikTok connection has expired. Reconnect the account.");

  const r = await fetchJson<{ access_token?: string; refresh_token?: string; expires_in?: number }>(
    "https://open.tiktokapis.com/v2/oauth/token/",
    form({
      client_key: env.TIKTOK_CLIENT_KEY,
      client_secret: env.TIKTOK_CLIENT_SECRET,
      grant_type: "refresh_token",
      refresh_token: decryptToken(account.refreshTokenEnc, key),
    }),
  ).catch(() => ({}) as { access_token?: undefined; refresh_token?: undefined; expires_in?: undefined });
  if (!r.access_token) throw new ProviderError("Your TikTok connection has expired. Reconnect the account.");
  await db
    .update(schema.socialAccount)
    .set({
      accessTokenEnc: encryptToken(r.access_token, key),
      ...(r.refresh_token ? { refreshTokenEnc: encryptToken(r.refresh_token, key) } : {}),
      tokenExpiresAt: r.expires_in ? new Date(Date.now() + r.expires_in * 1000) : null,
    })
    .where(eq(schema.socialAccount.id, account.id));
  return r.access_token;
}

export async function getCreatorInfo(db: Db, env: Env, account: Account): Promise<TikTokCreatorInfo> {
  const token = await tiktokAccessToken(db, env, account);
  const res = await fetchJson<{
    data?: {
      creator_username?: string;
      creator_nickname?: string;
      creator_avatar_url?: string;
      privacy_level_options?: string[];
      comment_disabled?: boolean;
      duet_disabled?: boolean;
      stitch_disabled?: boolean;
      max_video_post_duration_sec?: number;
    };
    error?: { code?: string; message?: string };
  }>("https://open.tiktokapis.com/v2/post/publish/creator_info/query/", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json; charset=UTF-8" },
    body: "{}",
  });
  if (res.error?.code && res.error.code !== "ok") {
    // e.g. spam_risk_too_many_posts: the creator cannot post right now.
    throw new ProviderError(`TikTok: ${res.error.message || res.error.code}`);
  }
  const d = res.data ?? {};
  return {
    username: d.creator_username ?? "",
    nickname: d.creator_nickname ?? account.displayName,
    avatarUrl: d.creator_avatar_url ?? null,
    privacyLevelOptions: (d.privacy_level_options ?? []).filter((p): p is TikTokPrivacyLevel =>
      (TIKTOK_PRIVACY_LEVELS as readonly string[]).includes(p),
    ),
    commentDisabled: Boolean(d.comment_disabled),
    duetDisabled: Boolean(d.duet_disabled),
    stitchDisabled: Boolean(d.stitch_disabled),
    maxVideoPostDurationSec: d.max_video_post_duration_sec ?? null,
  };
}
