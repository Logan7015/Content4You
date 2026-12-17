/**
 * YouTube Data API v3 resumable upload.
 * Shorts are just vertical videos up to 3 minutes; YouTube classifies them itself.
 * https://developers.google.com/youtube/v3/guides/using_resumable_upload_protocol
 */
import { httpError, parseJson, PublishError } from "./http.js";
import { objectSize, openStream } from "./media.js";
import type { PublishInput, PublishResult } from "./types.js";

/** YouTube rejects titles over 100 characters or containing < or >. */
export function youtubeTitle(title: string) {
  const clean = title.replace(/[<>]/g, "").replace(/\s+/g, " ").trim();
  return (clean || "Untitled").slice(0, 100);
}

export function youtubeUrl(videoId: string, kind: "short" | "long") {
  return kind === "short" ? `https://www.youtube.com/shorts/${videoId}` : `https://www.youtube.com/watch?v=${videoId}`;
}

export async function publishYouTube(input: PublishInput): Promise<PublishResult> {
  const { accessToken, clip, caption, videoUrl } = input;
  if (input.externalPostId) {
    return { externalPostId: input.externalPostId, publishedUrl: youtubeUrl(input.externalPostId, clip.kind) };
  }
  const size = await objectSize(videoUrl);

  const start = await fetch(
    "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${accessToken}`,
        "content-type": "application/json; charset=UTF-8",
        "x-upload-content-length": String(size),
        "x-upload-content-type": "video/mp4",
      },
      body: JSON.stringify({
        snippet: { title: youtubeTitle(clip.title), description: caption, categoryId: "22" },
        status: { privacyStatus: "public", selfDeclaredMadeForKids: false },
      }),
    },
  );
  if (!start.ok) {
    await parseJson(start, "YouTube"); // throws with YouTube's message
  }
  const uploadUrl = start.headers.get("location");
  if (!uploadUrl) throw new PublishError("YouTube did not return an upload URL");

  const res = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "content-type": "video/mp4", "content-length": String(size) },
    body: await openStream(videoUrl),
    // Required by Node's fetch to stream a request body.
    duplex: "half",
  } as RequestInit);
  if (!res.ok) {
    const body = await res.text();
    if (/uploadLimitExceeded|quotaExceeded/.test(body)) {
      throw new PublishError("YouTube upload limit reached for today. It will be retried later.", true, 429);
    }
    throw httpError(res.status, `YouTube upload failed: ${body.slice(0, 300)}`);
  }
  const video = (await res.json()) as { id?: string; status?: { uploadStatus?: string; rejectionReason?: string } };
  if (!video.id) throw new PublishError("YouTube did not return a video id");
  if (video.status?.uploadStatus === "rejected") {
    throw new PublishError(`YouTube rejected the video: ${video.status.rejectionReason ?? "unknown reason"}`, false);
  }
  return { externalPostId: video.id, publishedUrl: youtubeUrl(video.id, clip.kind) };
}
