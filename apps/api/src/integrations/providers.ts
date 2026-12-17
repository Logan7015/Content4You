/**
 * OAuth connect for each social platform: build the consent URL, then trade
 * the callback code for tokens and the account's id and name.
 *
 * Token refresh and uploading live in apps/worker/src/publish, which is the
 * only place tokens are used after connecting.
 */
import type { Platform } from "@c4y/shared";
import type { Env } from "../env.js";
import { fetchJson, form, ProviderError } from "./http.js";

export interface ConnectedAccount {
  externalId: string;
  displayName: string;
  accessToken: string;
  refreshToken: string | null;
  expiresAt: Date | null;
  scopes: string | null;
}

export interface SocialProvider {
  platform: Platform;
  label: string;
  isConfigured(env: Env): boolean;
  authorizeUrl(env: Env, redirectUri: string, state: string): string;
  exchangeCode(env: Env, code: string, redirectUri: string): Promise<ConnectedAccount>;
  /** Best effort; called when an account is disconnected. */
  revoke?(env: Env, accessToken: string): Promise<void>;
}

const expiresIn = (seconds: unknown) =>
  typeof seconds === "number" && seconds > 0 ? new Date(Date.now() + seconds * 1000) : null;

// ---------- YouTube (Google OAuth + YouTube Data API v3) ----------

export const YOUTUBE_SCOPES = [
  "https://www.googleapis.com/auth/youtube.upload",
  "https://www.googleapis.com/auth/youtube.readonly",
];

const youtube: SocialProvider = {
  platform: "youtube",
  label: "YouTube",
  isConfigured: (env) => Boolean(env.YOUTUBE_CLIENT_ID && env.YOUTUBE_CLIENT_SECRET),
  authorizeUrl(env, redirectUri, state) {
    const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    u.search = new URLSearchParams({
      client_id: env.YOUTUBE_CLIENT_ID!,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: YOUTUBE_SCOPES.join(" "),
      // offline + consent so Google always returns a refresh token
      access_type: "offline",
      prompt: "consent",
      include_granted_scopes: "true",
      state,
    }).toString();
    return u.toString();
  },
  async exchangeCode(env, code, redirectUri) {
    const tok = await fetchJson<{ access_token: string; refresh_token?: string; expires_in?: number; scope?: string }>(
      "https://oauth2.googleapis.com/token",
      form({
        code,
        client_id: env.YOUTUBE_CLIENT_ID,
        client_secret: env.YOUTUBE_CLIENT_SECRET,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
    );
    if (tok.scope && !tok.scope.includes("youtube.upload")) {
      throw new ProviderError("Please allow Content4You to upload videos to YouTube and try again.");
    }
    const ch = await fetchJson<{ items?: { id: string; snippet: { title: string } }[] }>(
      "https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true",
      { headers: { authorization: `Bearer ${tok.access_token}` } },
    );
    const channel = ch.items?.[0];
    if (!channel) throw new ProviderError("This Google account has no YouTube channel. Create one, then connect again.");
    return {
      externalId: channel.id,
      displayName: channel.snippet.title,
      accessToken: tok.access_token,
      refreshToken: tok.refresh_token ?? null,
      expiresAt: expiresIn(tok.expires_in),
      scopes: tok.scope ?? null,
    };
  },
  async revoke(_env, accessToken) {
    await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(accessToken)}`, { method: "POST" });
  },
};

// ---------- TikTok (Login Kit v2 + Content Posting API) ----------

export const TIKTOK_SCOPES = ["user.info.basic", "video.publish"];

const tiktok: SocialProvider = {
  platform: "tiktok",
  label: "TikTok",
  isConfigured: (env) => Boolean(env.TIKTOK_CLIENT_KEY && env.TIKTOK_CLIENT_SECRET),
  authorizeUrl(env, redirectUri, state) {
    const u = new URL("https://www.tiktok.com/v2/auth/authorize/");
    u.search = new URLSearchParams({
      client_key: env.TIKTOK_CLIENT_KEY!,
      scope: TIKTOK_SCOPES.join(","),
      response_type: "code",
      redirect_uri: redirectUri,
      state,
    }).toString();
    return u.toString();
  },
  async exchangeCode(env, code, redirectUri) {
    const tok = await fetchJson<{
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      open_id?: string;
      scope?: string;
      error?: string;
      error_description?: string;
    }>(
      "https://open.tiktokapis.com/v2/oauth/token/",
      form({
        client_key: env.TIKTOK_CLIENT_KEY,
        client_secret: env.TIKTOK_CLIENT_SECRET,
        code,
        grant_type: "authorization_code",
        redirect_uri: redirectUri,
      }),
    );
    if (!tok.access_token || !tok.open_id) throw new ProviderError(`TikTok: ${tok.error_description ?? tok.error ?? "no token returned"}`);
    if (tok.scope && !tok.scope.includes("video.publish")) {
      throw new ProviderError("Please allow Content4You to post videos to TikTok and try again.");
    }
    const info = await fetchJson<{ data?: { user?: { display_name?: string } } }>(
      "https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name",
      { headers: { authorization: `Bearer ${tok.access_token}` } },
    );
    return {
      externalId: tok.open_id,
      displayName: info.data?.user?.display_name || "TikTok account",
      accessToken: tok.access_token,
      refreshToken: tok.refresh_token ?? null,
      expiresAt: expiresIn(tok.expires_in),
      scopes: tok.scope ?? null,
    };
  },
  async revoke(env, accessToken) {
    await fetch(
      "https://open.tiktokapis.com/v2/oauth/revoke/",
      form({ client_key: env.TIKTOK_CLIENT_KEY, client_secret: env.TIKTOK_CLIENT_SECRET, token: accessToken }),
    );
  },
};

// ---------- Instagram (Instagram API with Instagram Login, professional accounts) ----------

export const INSTAGRAM_SCOPES = ["instagram_business_basic", "instagram_business_content_publish"];

const instagram: SocialProvider = {
  platform: "instagram",
  label: "Instagram",
  isConfigured: (env) => Boolean(env.INSTAGRAM_APP_ID && env.INSTAGRAM_APP_SECRET),
  authorizeUrl(env, redirectUri, state) {
    const u = new URL("https://www.instagram.com/oauth/authorize");
    u.search = new URLSearchParams({
      client_id: env.INSTAGRAM_APP_ID!,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: INSTAGRAM_SCOPES.join(","),
      state,
    }).toString();
    return u.toString();
  },
  async exchangeCode(env, code, redirectUri) {
    // Instagram appends "#_" to the code in some redirects.
    const cleanCode = code.replace(/#_$/, "");
    type Short = { access_token: string; user_id: string | number; permissions?: string | string[] };
    const raw = await fetchJson<Short | { data: Short[] }>(
      "https://api.instagram.com/oauth/access_token",
      form({
        client_id: env.INSTAGRAM_APP_ID,
        client_secret: env.INSTAGRAM_APP_SECRET,
        grant_type: "authorization_code",
        redirect_uri: redirectUri,
        code: cleanCode,
      }),
    );
    const short = "data" in raw ? raw.data[0] : raw;
    if (!short?.access_token) throw new ProviderError("Instagram did not return an access token");
    const perms = Array.isArray(short.permissions) ? short.permissions.join(",") : (short.permissions ?? "");
    if (perms && !perms.includes("instagram_business_content_publish")) {
      throw new ProviderError("Please allow Content4You to publish content to Instagram and try again.");
    }

    // Swap the 1-hour token for a 60-day one (refreshed by the worker).
    const long = await fetchJson<{ access_token: string; expires_in?: number }>(
      `https://graph.instagram.com/access_token?${new URLSearchParams({
        grant_type: "ig_exchange_token",
        client_secret: env.INSTAGRAM_APP_SECRET!,
        access_token: short.access_token,
      })}`,
    );
    const me = await fetchJson<{ user_id?: string | number; id?: string; username?: string; account_type?: string }>(
      `https://graph.instagram.com/${env.INSTAGRAM_GRAPH_VERSION}/me?${new URLSearchParams({
        fields: "user_id,username,account_type",
        access_token: long.access_token,
      })}`,
    );
    return {
      externalId: String(me.user_id ?? short.user_id),
      displayName: me.username ? `@${me.username}` : "Instagram account",
      accessToken: long.access_token,
      refreshToken: null,
      expiresAt: expiresIn(long.expires_in),
      scopes: perms || INSTAGRAM_SCOPES.join(","),
    };
  },
};

export const providers: Record<Platform, SocialProvider> = { youtube, tiktok, instagram };

/** Where the platform sends the user back to. Must be registered in each developer console exactly. */
export function redirectUriFor(env: Env, platform: Platform) {
  const base = (env.OAUTH_REDIRECT_BASE_URL ?? env.WEB_URL).replace(/\/$/, "");
  return `${base}/api/social-accounts/callback/${platform}`;
}
