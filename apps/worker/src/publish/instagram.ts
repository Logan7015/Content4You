/**
 * Instagram API with Instagram Login: publish a Reel.
 * 1. create a REELS container from a public video URL, 2. wait until it is FINISHED, 3. media_publish.
 * https://developers.facebook.com/docs/instagram-platform/content-publishing
 */
import { fetchJson, form, PublishError, sleep } from "./http.js";
import type { PublishInput, PublishResult } from "./types.js";

const CONTAINER = "container:";

export async function publishInstagram(input: PublishInput): Promise<PublishResult> {
  const { env, accessToken, account, caption, videoUrl } = input;
  const base = `https://graph.instagram.com/${env.INSTAGRAM_GRAPH_VERSION}`;
  const igUser = account.externalId;
  const get = <T>(path: string, params: Record<string, string>) =>
    fetchJson<T>(`${base}${path}?${new URLSearchParams({ ...params, access_token: accessToken })}`, undefined, "Instagram");

  // Resume an earlier attempt's container if it is still usable.
  let containerId = input.externalPostId?.startsWith(CONTAINER) ? input.externalPostId.slice(CONTAINER.length) : null;
  if (containerId) {
    const { status_code } = await get<{ status_code?: string }>(`/${containerId}`, { fields: "status_code" });
    if (status_code === "PUBLISHED") return { externalPostId: containerId, publishedUrl: null };
    if (status_code === "ERROR" || status_code === "EXPIRED") containerId = null;
  }

  if (!containerId) {
    const created = await fetchJson<{ id: string }>(
      `${base}/${igUser}/media`,
      form({
        media_type: "REELS",
        video_url: videoUrl,
        caption,
        share_to_feed: "true",
        access_token: accessToken,
      }),
      "Instagram",
    );
    containerId = created.id;
    await input.saveProgress(CONTAINER + containerId);
  }

  // Instagram downloads and transcodes the video; this usually takes under a minute.
  let status = "IN_PROGRESS";
  for (let i = 0; i < 40 && status !== "FINISHED"; i++) {
    const r = await get<{ status_code?: string; status?: string }>(`/${containerId}`, { fields: "status_code,status" });
    status = r.status_code ?? "IN_PROGRESS";
    if (status === "ERROR" || status === "EXPIRED") {
      throw new PublishError(`Instagram could not process the video: ${r.status ?? status}`, false);
    }
    if (status === "PUBLISHED") return { externalPostId: containerId, publishedUrl: null };
    if (status !== "FINISHED") await sleep(15_000);
  }
  if (status !== "FINISHED") throw new PublishError("Instagram is still processing the video; will check again");

  const published = await fetchJson<{ id: string }>(
    `${base}/${igUser}/media_publish`,
    form({ creation_id: containerId, access_token: accessToken }),
    "Instagram",
  );
  let permalink: string | null = null;
  try {
    permalink = (await get<{ permalink?: string }>(`/${published.id}`, { fields: "permalink" })).permalink ?? null;
  } catch {
    // The post is live; a missing link is not worth failing over.
  }
  return { externalPostId: published.id, publishedUrl: permalink };
}
