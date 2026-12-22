import { PLATFORM_META } from "@/lib/platforms";
import { cx } from "@/components/styles";

/** Small illustrations for the landing page capability cards. Pure CSS and SVG, no images. */

const FRAME = "relative flex h-56 items-center justify-center overflow-hidden rounded-xl border border-ink-700 bg-ink-950";

function CoffeeCup({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" className={className}>
      <path d="M22 16c-3-4 3-6 0-10M32 16c-3-4 3-6 0-10M42 16c-3-4 3-6 0-10" stroke="#fff" strokeOpacity=".55" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M48 28h4a7 7 0 0 1 0 14h-5" stroke="#fff7ed" strokeWidth="4" />
      <path d="M12 22h36v16a14 14 0 0 1-14 14h-8a14 14 0 0 1-14-14V22Z" fill="#fff7ed" />
      <path d="M12 22h36v5H12z" fill="#7c2d12" />
      <path d="M8 57h44" stroke="#fff7ed" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

/** One ad idea shown in story and square sizes. */
export function AdsVisual() {
  return (
    <div className={cx(FRAME, "gap-4")} aria-hidden>
      <div className="flex h-44 w-[6.2rem] -rotate-3 flex-col rounded-lg bg-gradient-to-b from-emerald-700 to-emerald-950 p-2.5 shadow-xl">
        <span className="self-start rounded bg-white px-1.5 py-0.5 text-[7px] font-bold text-emerald-900">BeanCo</span>
        <CoffeeCup className="mx-auto my-auto size-12" />
        <p className="text-xs font-bold leading-tight text-white">Your morning, sorted.</p>
        <span className="mt-2 self-start rounded-full bg-amber-400 px-2 py-0.5 text-[8px] font-bold text-black">Shop now</span>
      </div>
      <div className="flex size-40 rotate-2 flex-col rounded-lg bg-gradient-to-br from-amber-500 to-orange-800 p-3 shadow-xl">
        <div className="flex items-start justify-between">
          <span className="rounded bg-white px-1.5 py-0.5 text-[7px] font-bold text-emerald-900">BeanCo</span>
          <CoffeeCup className="size-14" />
        </div>
        <p className="mt-auto text-sm font-bold leading-tight text-white">Fresh roasted coffee, at your door</p>
        <span className="mt-2 self-start rounded-full bg-white px-2 py-0.5 text-[8px] font-bold text-black">Order your first bag</span>
      </div>
    </div>
  );
}

/** A long video timeline with its best moments cut into captioned shorts. */
export function ClipsVisual() {
  const shorts = [
    { hue: "from-brand-600 to-accent-400/70", words: ["THE", "ONE", "THING"] },
    { hue: "from-sky-500 to-brand-600", words: ["NOBODY", "TELLS", "YOU"] },
    { hue: "from-accent-400 to-amber-500", words: ["TRY", "THIS", "TODAY"] },
  ];
  return (
    <div className={cx(FRAME, "flex-col gap-4 px-6")} aria-hidden>
      <div className="flex gap-3">
        {shorts.map((s) => (
          <div key={s.words[0]} className={`flex h-32 w-[4.5rem] items-end justify-center rounded-lg bg-gradient-to-b pb-5 shadow-xl ${s.hue}`}>
            <p className="px-1 text-center text-[10px] font-black leading-tight text-white [text-shadow:0_1px_0_#000,0_0_6px_rgb(0_0_0/0.6)]">
              {s.words[0]} <span className="text-yellow-300">{s.words[1]}</span> {s.words[2]}
            </p>
          </div>
        ))}
      </div>
      <div className="w-full max-w-64">
        <div className="relative h-2 rounded-full bg-ink-600">
          {[10, 44, 78].map((l) => (
            <span key={l} className="absolute h-2 w-[12%] rounded-full bg-accent-400" style={{ left: `${l}%` }} />
          ))}
        </div>
        <div className="mt-1.5 flex justify-between text-[10px] text-zinc-400">
          <span>podcast-episode-42.mp4</span>
          <span>58:12</span>
        </div>
      </div>
    </div>
  );
}

/** A posting queue, one row per connected channel. */
export function PostingVisual() {
  const rows = [
    { platform: "instagram", when: "Mon 09:00", status: "Posted" },
    { platform: "tiktok", when: "Tue 17:30", status: "Scheduled" },
    { platform: "youtube", when: "Wed 12:00", status: "Scheduled" },
  ] as const;
  return (
    <div className={cx(FRAME, "flex-col gap-2 px-6")} aria-hidden>
      {rows.map((r) => (
        <div key={r.platform} className="flex w-full max-w-72 items-center gap-3 rounded-lg border border-ink-700 bg-ink-850 px-3 py-2.5 text-xs">
          <span className="size-2.5 rounded-full" style={{ background: PLATFORM_META[r.platform].color }} />
          <span className="font-medium text-zinc-100">{PLATFORM_META[r.platform].name}</span>
          <span className="ml-auto text-zinc-400">{r.when}</span>
          <span className={cx("w-16 text-right", r.status === "Posted" ? "text-emerald-400" : "text-brand-300")}>{r.status}</span>
        </div>
      ))}
    </div>
  );
}
