import type { BrandAssetKind } from "@c4y/shared";
import { api } from "./api";

/** Uploads a logo or font straight to storage and returns its key to save on a brand kit. */
export async function uploadBrandAsset(file: File, kind: BrandAssetKind): Promise<string> {
  const contentType = kind === "font" ? "application/octet-stream" : file.type || "image/png";
  const { key, uploadUrl } = await api.createBrandAssetUpload({
    body: { kind, filename: file.name, contentType: kind === "font" ? file.type || "font/ttf" : contentType, sizeBytes: file.size },
  });
  const res = await fetch(uploadUrl, { method: "PUT", headers: { "content-type": contentType }, body: file });
  if (!res.ok) throw new Error(`Upload failed (${res.status})`);
  return key;
}

/** Copies text; falls back to a prompt the user can copy from. */
export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    window.prompt("Copy this link", text);
    return false;
  }
}
