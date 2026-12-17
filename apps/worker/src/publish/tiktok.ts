/**
 * TikTok Content Posting API, Direct Post with FILE_UPLOAD (no domain verification needed).
 * https://developers.tiktok.com/doc/content-posting-api-reference-direct-post
 *
 * Unaudited TikTok apps can only post privately (SELF_ONLY) to private accounts.
 * That lifts after TikTok audits the app.
 */
import type { TikTokPostOptions } from "@c4y/shared";
import { fetchJson, httpError, PublishError, sleep } from "./http.js";
import { objectSize, readRange } from "./media.js";
import type { PublishInput, PublishResult } from "./types.js";

const API = "https://open.tiktokapis.com/v2/post/publish";
const MB = 1024 * 1024;

/**
 * TikTok's chunk rules: each chunk 5-64 MB, the last one may be up to 128 MB,
 * files under 64 MB may go in one chunk, count = floor(size / chunk_size), at most 1000.
 */
export function chunkPlan(size: number) {
  const chunkSize = size <= 64 * MB ? size : 32 * MB;
  const count = Math.max(1, Math.floor(size / chunkSize));
  if (count > 1000) throw new PublishError("Video is too large for TikTok", false);
  const chunks: { start: number; end: number }[] = [];
  for (let i = 0; i < count; i++) {
    const start = i * chunkSize;
    const end = i === count - 1 ? size - 1 : start + chunkSize - 1;
    chunks.push({ start, end });
  }
  return { chunkSize, count, chunks };
}

/** Public if the creator allows it, otherwise the most open option offered (SELF_ONLY for unaudited apps). */
export function pickPrivacy(options: string[]): string {
  for (const p of ["PUBLIC_TO_EVERYONE", "FOLLOWER_OF_CREATOR", "MUTUAL_FOLLOW_FRIENDS", "SELF_ONLY"]) {
    if (options.includes(p)) return p;
  }
  if (!options[0]) throw new PublishError("TikTok offered no privacy options for this account", false);
  return options[0];
}

export interface CreatorInfo {
  creator_username?: string;
  privacy_level_options?: string[];
  max_video_post_duration_sec?: number;
  comment_disabled?: boolean;
  duet_disabled?: boolean;
  stitch_disabled?: boolean;
}

/** post_info for video/init, combining the user's choices with what the creator's account allows. */
export function buildPostInfo(caption: string, creator: CreatorInfo, options: TikTokPostOptions | null) {
  const allowed = creator.privacy_level_options ?? [];
  let privacy: string;
  if (options) {
    if (!allowed.includes(options.privacyLevel)) {
      throw new PublishError(
        `"${options.privacyLevel}" is not allowed for this TikTok account right now. Choose another privacy setting.`,
        false,
      );
    }
    privacy = options.privacyLevel;
  } else {
    privacy = pickPrivacy(allowed);
  }
  return {
    title: caption,
    privacy_level: privacy,
    disable_comment: Boolean(creator.comment_disabled) || options?.allowComments === false,
    disable_duet: Boolean(creator.duet_disabled) || options?.allowDuet === false,
    disable_stitch: Boolean(creator.stitch_disabled) || options?.allowStitch === false,
    brand_content_toggle: options?.isBrandedContent ?? false,
    brand_organic_toggle: options?.isYourBrand ?? false,
    is_aigc: false,
  };
}

interface TikTokEnvelope<T> {
  data?: T;
  error?: { code?: string; message?: string };
}

async function call<T>(token: string, path: string, body: unknown): Promise<T> {
  const res = await fetchJson<TikTokEnvelope<T>>(`${API}${path}`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json; charset=UTF-8" },
    body: JSON.stringify(body ?? {}),
  }, "TikTok");
  if (res.error?.code && res.error.code !== "ok") {
    const retryable = ["rate_limit_exceeded", "internal_error"].includes(res.error.code);
    throw new PublishError(`TikTok: ${res.error.message || res.error.code}`, retryable);
  }
  return res.data as T;
}

export async function publishTikTok(input: PublishInput): Promise<PublishResult> {
  const { accessToken, clip, caption, videoUrl } = input;
  const creator = await call<CreatorInfo>(accessToken, "/creator_info/query/", {});

  let publishId = input.externalPostId;
  if (!publishId) {
    const duration = clip.endSec - clip.startSec;
    if (creator.max_video_post_duration_sec && duration > creator.max_video_post_duration_sec) {
      throw new PublishError(
        `This clip is ${Math.round(duration)}s but this TikTok account can post at most ${creator.max_video_post_duration_sec}s`,
        false,
      );
    }
    const size = await objectSize(videoUrl);
    const plan = chunkPlan(size);
    const init = await call<{ publish_id: string; upload_url: string }>(accessToken, "/video/init/", {
      post_info: buildPostInfo(caption, creator, input.tiktokOptions),
      source_info: { source: "FILE_UPLOAD", video_size: size, chunk_size: plan.chunkSize, total_chunk_count: plan.count },
    });
    for (const { start, end } of plan.chunks) {
      const bytes = await readRange(videoUrl, start, end);
      const res = await fetch(init.upload_url, {
        method: "PUT",
        headers: {
          "content-type": "video/mp4",
          "content-length": String(bytes.byteLength),
          "content-range": `bytes ${start}-${end}/${size}`,
        },
        body: bytes,
      });
      if (res.status !== 201 && res.status !== 206 && !res.ok) {
        throw httpError(res.status, `TikTok upload failed: ${(await res.text()).slice(0, 300)}`);
      }
    }
    publishId = init.publish_id;
    // The upload is done; from here a retry only needs to poll.
    await input.saveProgress(publishId);
  }

  // TikTok processes the video asynchronously.
  for (let i = 0; i < 60; i++) {
    const s = await call<{ status?: string; fail_reason?: string; publicaly_available_post_id?: (string | number)[] }>(
      accessToken,
      "/status/fetch/",
      { publish_id: publishId },
    );
    if (s.status === "PUBLISH_COMPLETE") {
      const postId = s.publicaly_available_post_id?.[0];
      const url =
        postId && creator.creator_username ? `https://www.tiktok.com/@${creator.creator_username}/video/${postId}` : null;
      return { externalPostId: postId ? String(postId) : publishId, publishedUrl: url };
    }
    if (s.status === "FAILED") throw new PublishError(`TikTok could not publish the video: ${s.fail_reason ?? "unknown"}`, false);
    await sleep(10_000);
  }
  throw new PublishError("TikTok is still processing the video; will check again");
}
