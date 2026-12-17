import type { ClipKind, Platform } from "@c4y/shared";

export const PLATFORM_META: Record<
  Platform,
  { name: string; short: string; color: string; captionLimit: number; kinds: ClipKind[] }
> = {
  youtube: { name: "YouTube", short: "YT", color: "#ff3b3b", captionLimit: 5000, kinds: ["long", "short"] },
  tiktok: { name: "TikTok", short: "TT", color: "#25f4ee", captionLimit: 2200, kinds: ["short"] },
  instagram: { name: "Instagram", short: "IG", color: "#e1306c", captionLimit: 2200, kinds: ["short"] },
};

/** Platforms a clip of this kind can be posted to. Long edits only go to YouTube. */
export function platformsForKind(kind: ClipKind): Platform[] {
  return (Object.keys(PLATFORM_META) as Platform[]).filter((p) => PLATFORM_META[p].kinds.includes(kind));
}
