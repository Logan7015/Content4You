import { api } from "./api";

/**
 * Uploads a video straight to object storage, then tells the API to start
 * processing. `onProgress` receives 0-1.
 */
export async function uploadVideo(file: File, onProgress?: (fraction: number) => void) {
  const { video, uploadUrl } = await api.createUpload({
    body: { filename: file.name, contentType: file.type || "video/mp4", sizeBytes: file.size },
  });

  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", uploadUrl);
    xhr.setRequestHeader("content-type", file.type || "video/mp4");
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    xhr.onload = () => (xhr.status < 300 ? resolve() : reject(new Error(`Upload failed (${xhr.status})`)));
    xhr.onerror = () => reject(new Error("Upload failed. Check your connection and storage CORS."));
    xhr.send(file);
  });

  return (await api.completeUpload({ params: { id: video.id } })).video;
}
