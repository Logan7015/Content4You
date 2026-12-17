/** Reading the rendered clip from storage for upload, via the worker's presigned read URL. */
import { PublishError } from "./http.js";

/** Total size of the object behind a presigned GET URL (HEAD is not covered by a GET signature). */
export async function objectSize(url: string): Promise<number> {
  const res = await fetch(url, { headers: { range: "bytes=0-0" } });
  await res.body?.cancel();
  const total = res.headers.get("content-range")?.split("/")[1];
  const size = Number(total ?? res.headers.get("content-length"));
  if (!res.ok || !Number.isFinite(size) || size <= 0) {
    throw new PublishError(`Could not read the rendered clip from storage (${res.status})`);
  }
  return size;
}

/** Bytes [start, end] inclusive. */
export async function readRange(url: string, start: number, end: number): Promise<Uint8Array> {
  const res = await fetch(url, { headers: { range: `bytes=${start}-${end}` } });
  if (!res.ok) throw new PublishError(`Could not read the rendered clip from storage (${res.status})`);
  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf.byteLength !== end - start + 1) throw new PublishError("Storage returned a short read");
  return buf;
}

/** Streams the whole object (for single-request uploads of large files). */
export async function openStream(url: string): Promise<ReadableStream<Uint8Array>> {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new PublishError(`Could not read the rendered clip from storage (${res.status})`);
  return res.body;
}
