import { api } from "./api";

export interface UploadProgress {
  loaded: number;
  total: number;
  /** Bytes per second, smoothed. 0 until there is enough data. */
  bytesPerSec: number;
}

/**
 * Uploads a video straight to object storage, then tells the API to start
 * processing. Pass an AbortSignal to cancel.
 */
export async function uploadVideo(
  file: File,
  opts: {
    title?: string;
    /** Agency client the video is for; their brand kit is applied. */
    clientId?: string | null;
    onProgress?: (p: UploadProgress) => void;
    /** Called once the video row exists, before the file is sent. */
    onCreated?: (videoId: string) => void;
    signal?: AbortSignal;
    /** Target length for short clips, in seconds (uploader slider). */
    shortClipSec?: number;
  } = {},
) {
  const contentType = file.type || "video/mp4";
  const { video, uploadUrl } = await api.createUpload({
    body: { filename: file.name, contentType, sizeBytes: file.size, title: opts.title?.trim() || undefined, clientId: opts.clientId ?? undefined },
  });
  opts.onCreated?.(video.id);

  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let lastT = performance.now();
    let lastLoaded = 0;
    let speed = 0;

    const onAbort = () => xhr.abort();
    opts.signal?.addEventListener("abort", onAbort, { once: true });

    xhr.open("PUT", uploadUrl);
    xhr.setRequestHeader("content-type", contentType);
    xhr.upload.onprogress = (e) => {
      if (!e.lengthComputable) return;
      const now = performance.now();
      const dt = (now - lastT) / 1000;
      if (dt >= 0.5) {
        const instant = (e.loaded - lastLoaded) / dt;
        speed = speed === 0 ? instant : speed * 0.7 + instant * 0.3;
        lastT = now;
        lastLoaded = e.loaded;
      }
      opts.onProgress?.({ loaded: e.loaded, total: e.total, bytesPerSec: speed });
    };
    xhr.onload = () => (xhr.status < 300 ? resolve() : reject(new Error(`Upload failed (${xhr.status})`)));
    xhr.onerror = () => reject(new Error("Upload failed. Check your connection and try again."));
    xhr.onabort = () => reject(new DOMException("Upload cancelled", "AbortError"));
    xhr.onloadend = () => opts.signal?.removeEventListener("abort", onAbort);
    xhr.send(file);
  });

  return (await api.completeUpload({ params: { id: video.id }, body: { shortClipSec: opts.shortClipSec } })).video;
}
