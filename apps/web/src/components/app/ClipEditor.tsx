"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { CaptionStyle, Clip, TranscriptSegment } from "@c4y/shared";
import { api } from "@/lib/api";
import { CAPTION_PRESETS, HIGHLIGHT_COLORS, captionAt, type CaptionPresetId } from "@/lib/captions";
import { errorMessage } from "@/lib/errors";
import { formatDuration, formatTimecode, parseTimecode } from "@/lib/format";
import { TrimTimeline } from "@/components/app/TrimTimeline";
import { IconPause, IconPlay } from "@/components/icons";
import { Alert, Button, Field, Toggle, cx, inputClass } from "@/components/ui";

const DEFAULT_STYLE: CaptionStyle = { preset: "bold", position: "bottom", highlightColor: HIGHLIGHT_COLORS[0] };

/**
 * Review and edit one clip: trim against the source video, preview captions,
 * change the title and post caption, then save and re-render.
 */
export function ClipEditor({
  clip,
  sourceUrl,
  videoDurationSec,
  transcript,
  onSaved,
  onCancel,
}: {
  clip: Clip;
  sourceUrl: string | null;
  videoDurationSec: number | null;
  transcript: TranscriptSegment[] | null;
  onSaved: (clip: Clip) => void;
  onCancel: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [start, setStart] = useState(clip.startSec);
  const [end, setEnd] = useState(clip.endSec);
  const [title, setTitle] = useState(clip.title);
  const [description, setDescription] = useState(clip.description ?? "");
  const [captionsEnabled, setCaptionsEnabled] = useState(clip.captionsEnabled);
  const [style, setStyle] = useState<CaptionStyle>({ ...DEFAULT_STYLE, ...clip.captionStyle });
  const [current, setCurrent] = useState(clip.startSec);
  const [playing, setPlaying] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duration, setDuration] = useState(videoDurationSec ?? clip.endSec + 30);

  // The timeline shows the clip plus some context either side. It widens if the clip grows past it.
  const pad = Math.max(15, (clip.endSec - clip.startSec) * 0.5);
  const [win, setWin] = useState({ start: Math.max(0, clip.startSec - pad), end: Math.min(duration, clip.endSec + pad) });
  useEffect(() => {
    setWin((w) => ({ start: Math.min(w.start, start), end: Math.max(w.end, end) }));
  }, [start, end]);

  const length = end - start;
  const isShort = clip.kind === "short";
  const timingChanged = start !== clip.startSec || end !== clip.endSec;
  const captionsChanged =
    captionsEnabled !== clip.captionsEnabled || JSON.stringify(style) !== JSON.stringify({ ...DEFAULT_STYLE, ...clip.captionStyle });
  const textChanged = title !== clip.title || description !== (clip.description ?? "");
  const retryRender = clip.status === "failed";
  const dirty = timingChanged || captionsChanged || textChanged || retryRender;

  const caption = useMemo(
    () => (captionsEnabled && transcript ? captionAt(transcript, current) : null),
    [captionsEnabled, transcript, current],
  );
  const marks = useMemo(
    () => (transcript ?? []).map((s) => s.startSec).filter((t) => t >= win.start && t <= win.end),
    [transcript, win],
  );

  const seek = (t: number) => {
    const v = videoRef.current;
    if (v) v.currentTime = t;
    setCurrent(t);
  };

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      if (v.currentTime < start || v.currentTime >= end - 0.05) v.currentTime = start;
      void v.play();
    } else v.pause();
  };

  async function save() {
    if (!title.trim()) return setError("Give the clip a title.");
    setSaving(true);
    setError(null);
    try {
      let { clip: updated } = await api.updateClip({
        params: { id: clip.id },
        body: {
          ...(textChanged && { title: title.trim(), description: description.trim() || null }),
          ...(timingChanged && { startSec: round1(start), endSec: round1(end) }),
          ...(captionsChanged && { captionsEnabled, captionStyle: style }),
        },
      });
      if (timingChanged || captionsChanged || retryRender) updated = (await api.renderClip({ params: { id: clip.id } })).clip;
      onSaved({ ...updated, thumbnailUrl: updated.thumbnailUrl ?? clip.thumbnailUrl });
    } catch (e) {
      setError(errorMessage(e));
      setSaving(false);
    }
  }

  return (
    <div
      className="grid gap-6 p-5 lg:grid-cols-[minmax(0,1fr)_360px]"
      onKeyDown={(e) => {
        const tag = (e.target as HTMLElement).tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        if (e.key === " " || e.key === "k") {
          e.preventDefault();
          togglePlay();
        } else if (e.key === "i") setStart(Math.min(current, end - 1));
        else if (e.key === "o") setEnd(Math.max(current, start + 1));
      }}
    >
      {/* Preview + timeline */}
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex justify-center rounded-xl bg-black">
          <div className={cx("@container relative overflow-hidden", isShort ? "aspect-[9/16] h-[min(60vh,560px)]" : "aspect-video w-full")}>
            {sourceUrl ? (
              <video
                ref={videoRef}
                src={sourceUrl}
                playsInline
                preload="metadata"
                className={cx("size-full", isShort ? "object-cover" : "object-contain")}
                onLoadedMetadata={(e) => {
                  const v = e.currentTarget;
                  if (Number.isFinite(v.duration)) setDuration(v.duration);
                  v.currentTime = start;
                }}
                onTimeUpdate={(e) => {
                  const t = e.currentTarget.currentTime;
                  setCurrent(t);
                  if (!e.currentTarget.paused && t >= end) {
                    e.currentTarget.pause();
                    e.currentTarget.currentTime = start;
                  }
                }}
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onClick={togglePlay}
              />
            ) : (
              <div className="flex size-full items-center justify-center text-sm text-zinc-500">Preview unavailable</div>
            )}
            {caption && <CaptionOverlay words={caption.words} style={style} />}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" size="sm" onClick={togglePlay} disabled={!sourceUrl} aria-label={playing ? "Pause" : "Play clip"}>
            {playing ? <IconPause className="size-4" /> : <IconPlay className="size-4" />}
            {playing ? "Pause" : "Play clip"}
          </Button>
          <span className="text-sm tabular-nums text-zinc-400">
            {formatTimecode(Math.max(0, current - start))} / {formatTimecode(length)}
          </span>
          <span className="ml-auto hidden text-xs text-zinc-500 sm:inline">
            Space to play · I / O to set start and end at the playhead
          </span>
        </div>

        <TrimTimeline
          windowStart={win.start}
          windowEnd={win.end}
          start={start}
          end={end}
          current={current}
          marks={marks}
          onChange={(s, e) => {
            setStart(s);
            setEnd(Math.min(e, duration));
          }}
          onSeek={seek}
        />

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <TimeInput label="Start" value={start} onCommit={(v) => v < end - 1 && setStart(Math.max(0, v))} />
          <TimeInput label="End" value={end} onCommit={(v) => v > start + 1 && setEnd(Math.min(duration, v))} />
          <div className="col-span-2 flex flex-col justify-end gap-1 text-sm sm:col-span-1">
            <span className="font-medium text-zinc-200">Length</span>
            <span className={cx("py-2 tabular-nums", isShort && length > 90 ? "text-amber-300" : "text-zinc-300")}>
              {formatDuration(length)}
            </span>
          </div>
        </div>
        {isShort && length > 90 && (
          <p className="text-xs text-amber-300">Shorts usually perform best under 60 seconds. Instagram and YouTube cap them at 3 minutes.</p>
        )}
      </div>

      {/* Details */}
      <div className="flex flex-col gap-5">
        <Field label="Title">
          <input className={inputClass} value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label="Post caption" hint={`${description.length} / 2,200. Used as the caption when you post this clip.`}>
          <textarea
            className={cx(inputClass, "min-h-28 resize-y")}
            value={description}
            maxLength={5000}
            placeholder="Write the text that goes with this clip, including any hashtags."
            onChange={(e) => setDescription(e.target.value)}
          />
        </Field>

        <div className="flex flex-col gap-4 rounded-xl border border-ink-700 p-4">
          <Toggle checked={captionsEnabled} onChange={setCaptionsEnabled} label="Burn in captions" />
          {captionsEnabled && (
            <>
              <div className="grid grid-cols-2 gap-2">
                {CAPTION_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setStyle((s) => ({ ...s, preset: p.id }))}
                    title={p.description}
                    className={cx(
                      "rounded-lg border px-3 py-2 text-left text-sm transition-colors",
                      style.preset === p.id ? "border-brand-400 bg-brand-500/10" : "border-ink-600 hover:border-zinc-500",
                    )}
                  >
                    <span className="block font-medium">{p.name}</span>
                    <span className="block text-xs text-zinc-500">{p.description}</span>
                  </button>
                ))}
              </div>
              <div className="flex flex-col gap-1.5 text-sm">
                <span className="font-medium text-zinc-200">Position</span>
                <div className="grid grid-cols-3 gap-1 rounded-lg bg-ink-850 p-1">
                  {(["top", "middle", "bottom"] as const).map((pos) => (
                    <button
                      key={pos}
                      type="button"
                      onClick={() => setStyle((s) => ({ ...s, position: pos }))}
                      className={cx(
                        "rounded-md py-1.5 capitalize",
                        style.position === pos ? "bg-ink-700 text-white" : "text-zinc-400 hover:text-zinc-200",
                      )}
                    >
                      {pos}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-col gap-1.5 text-sm">
                <span className="font-medium text-zinc-200">Highlight color</span>
                <div className="flex gap-2">
                  {HIGHLIGHT_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={`Highlight ${c}`}
                      onClick={() => setStyle((s) => ({ ...s, highlightColor: c }))}
                      className={cx(
                        "size-7 rounded-full ring-2 ring-offset-2 ring-offset-ink-900",
                        style.highlightColor === c ? "ring-white" : "ring-transparent",
                      )}
                      style={{ background: c }}
                    />
                  ))}
                </div>
              </div>
              {!transcript?.length && (
                <p className="text-xs text-zinc-500">The caption preview appears once the transcript is ready.</p>
              )}
            </>
          )}
        </div>

        {retryRender && <Alert>The last render of this clip failed. Saving will try again.</Alert>}
        {error && <Alert>{error}</Alert>}

        <div className="mt-auto flex flex-col gap-2">
          <Button onClick={save} loading={saving} disabled={!dirty}>
            {timingChanged || captionsChanged || retryRender ? "Save and re-render" : "Save changes"}
          </Button>
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          {(timingChanged || captionsChanged) && (
            <p className="text-center text-xs text-zinc-500">Re-rendering takes a minute or two. You can keep working meanwhile.</p>
          )}
        </div>
      </div>
    </div>
  );
}

function round1(n: number) {
  return Math.round(n * 10) / 10;
}

function TimeInput({ label, value, onCommit }: { label: string; value: number; onCommit: (v: number) => void }) {
  const [text, setText] = useState(formatTimecode(value));
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!focused) setText(formatTimecode(value));
  }, [value, focused]);
  const commit = () => {
    const v = parseTimecode(text);
    if (v !== null) onCommit(v);
    setFocused(false);
  };
  return (
    <Field label={label}>
      <input
        className={cx(inputClass, "tabular-nums", parseTimecode(text) === null && "border-red-500/60")}
        value={text}
        inputMode="decimal"
        onFocus={() => setFocused(true)}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
      />
    </Field>
  );
}

/** Approximates how burned-in captions will look. The worker's render is the source of truth. */
function CaptionOverlay({ words, style }: { words: { text: string; active: boolean }[]; style: CaptionStyle }) {
  const preset = (style.preset as CaptionPresetId) ?? "bold";
  const pos = style.position === "top" ? "top-[12%]" : style.position === "middle" ? "top-1/2 -translate-y-1/2" : "bottom-[14%]";
  const highlight = style.highlightColor ?? HIGHLIGHT_COLORS[0];
  return (
    <div className={cx("pointer-events-none absolute inset-x-0 flex justify-center px-[8%] text-center", pos)}>
      <p
        className={cx(
          "leading-tight",
          preset === "bold" && "text-[clamp(16px,4.5cqw,30px)] font-black uppercase tracking-tight text-white",
          preset === "clean" && "text-[clamp(14px,3.8cqw,24px)] font-semibold text-white",
          preset === "boxed" && "rounded-md bg-black/80 px-3 py-1.5 text-[clamp(14px,3.8cqw,24px)] font-bold text-white",
          preset === "minimal" && "text-[clamp(12px,3cqw,18px)] font-medium lowercase text-white/90",
        )}
        style={{
          textShadow:
            preset === "bold" ? "0 0 2px #000, 0 2px 0 #000, 0 0 12px rgb(0 0 0 / 0.6)" : preset === "boxed" ? undefined : "0 1px 6px rgb(0 0 0 / 0.8)",
        }}
      >
        {words.map((w, i) => (
          <span key={i} style={w.active && preset !== "minimal" ? { color: highlight } : undefined}>
            {w.text}
            {i < words.length - 1 ? " " : ""}
          </span>
        ))}
      </p>
    </div>
  );
}
