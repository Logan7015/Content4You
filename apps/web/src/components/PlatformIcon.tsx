import type { Platform } from "@c4y/shared";
import { PLATFORM_META } from "@/lib/platforms";

/** Simple branded dot + initials. Swap for official marks once brand approval is sorted. */
export function PlatformIcon({ platform, className = "size-6 text-[10px]" }: { platform: Platform; className?: string }) {
  const m = PLATFORM_META[platform];
  return (
    <span
      title={m.name}
      className={`inline-flex shrink-0 items-center justify-center rounded-md font-bold text-black ${className}`}
      style={{ background: m.color }}
    >
      {m.short}
    </span>
  );
}
