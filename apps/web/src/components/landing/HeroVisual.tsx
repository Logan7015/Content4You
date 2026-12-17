/** Illustration: one wide video turning into vertical shorts. Pure CSS, no images. */
export function HeroVisual() {
  const shorts = [
    { hue: "from-brand-600/80 to-accent-400/60", caption: "THE ONE THING", rotate: "-rotate-6", y: "translate-y-4" },
    { hue: "from-sky-500/70 to-brand-600/70", caption: "NOBODY TELLS YOU", rotate: "rotate-0", y: "-translate-y-2" },
    { hue: "from-accent-400/70 to-amber-400/60", caption: "TRY THIS TODAY", rotate: "rotate-6", y: "translate-y-6" },
  ];
  return (
    <div className="relative mx-auto mt-16 grid max-w-5xl items-center gap-10 md:grid-cols-[1.2fr_auto_1fr]" aria-hidden>
      {/* Long video */}
      <div className="rounded-2xl border border-ink-600 bg-ink-900 p-2 shadow-2xl shadow-brand-900/40">
        <div className="relative aspect-video overflow-hidden rounded-xl bg-gradient-to-br from-ink-700 via-ink-800 to-ink-900">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_40%,rgb(139_92_246/0.35),transparent_55%)]" />
          <div className="absolute left-1/2 top-1/2 flex size-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white/90">
            <span className="ml-1 border-y-[10px] border-l-[16px] border-y-transparent border-l-ink-900" />
          </div>
          <div className="absolute inset-x-3 bottom-3">
            <div className="h-1.5 rounded-full bg-white/15">
              <div className="h-full w-1/3 rounded-full bg-white/70" />
            </div>
            {/* Highlighted moments */}
            <div className="relative mt-1.5 h-1.5">
              {[12, 34, 58, 77].map((l) => (
                <span key={l} className="absolute h-1.5 w-[8%] rounded-full bg-accent-400" style={{ left: `${l}%` }} />
              ))}
            </div>
          </div>
        </div>
        <div className="flex items-center justify-between px-2 pb-1 pt-3 text-xs text-zinc-400">
          <span>podcast-episode-42.mp4</span>
          <span>58:12</span>
        </div>
      </div>

      <div className="flex justify-center text-brand-300 md:flex-col">
        <span className="rounded-full border border-brand-500/40 bg-brand-500/10 px-3 py-1 text-xs font-medium">AI picks the best moments</span>
      </div>

      {/* Shorts */}
      <div className="flex justify-center gap-3">
        {shorts.map((s, i) => (
          <div key={i} className={`w-28 rounded-2xl border border-ink-600 bg-ink-900 p-1.5 shadow-xl ${s.rotate} ${s.y}`}>
            <div className={`relative aspect-[9/16] overflow-hidden rounded-xl bg-gradient-to-b ${s.hue}`}>
              <div className="absolute inset-x-2 bottom-[18%] text-center text-[10px] font-black leading-tight text-white [text-shadow:0_1px_0_#000,0_0_6px_rgb(0_0_0/0.6)]">
                {s.caption.split(" ").map((w, j) => (
                  <span key={j} className={j === 1 ? "text-yellow-300" : undefined}>
                    {w}{" "}
                  </span>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
