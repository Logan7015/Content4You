"use client";
import { useRef, useState } from "react";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/errors";
import { formatBytes, formatEta } from "@/lib/format";
import { uploadVideo, type UploadProgress } from "@/lib/upload";
import { IconCheck, IconUpload } from "@/components/icons";
import { Button, ProgressBar, cx } from "@/components/ui";
import { ShortLengthSlider, useShortClipLength } from "./ShortLengthSlider";

const MAX_BYTES = 5 * 1024 ** 3;
/** Bulk uploads run a few at a time so one browser doesn't saturate its connection. */
const MAX_PARALLEL = 3;

interface Item {
  key: string;
  file: File;
  progress: UploadProgress | null;
  state: "queued" | "uploading" | "finishing" | "done" | "error" | "cancelled";
  clientId: string | null;
  error?: string;
  controller: AbortController;
}

/** Drag-and-drop uploader. Uploads each file straight to storage with live progress. */
export function UploadDropzone({
  onUploaded,
  clientId = null,
  clientName,
}: {
  onUploaded: () => void;
  /** Uploads go to this agency client (their brand kit is applied). */
  clientId?: string | null;
  clientName?: string;
}) {
  const [items, setItems] = useState<Item[]>([]);
  const [shortClipSec, setShortClipSec] = useShortClipLength();
  // Read when each upload finishes, so a change mid-upload still applies.
  const shortClipSecRef = useRef(shortClipSec);
  shortClipSecRef.current = shortClipSec;
  const [dragging, setDragging] = useState(false);
  const [rejected, setRejected] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const running = useRef(0);
  const waiting = useRef<Item[]>([]);

  function pump() {
    while (running.current < MAX_PARALLEL && waiting.current.length) {
      const next = waiting.current.shift()!;
      if (next.controller.signal.aborted) continue;
      running.current++;
      patch(next.key, { state: "uploading" });
      void start(next).finally(() => {
        running.current--;
        pump();
      });
    }
  }

  const patch = (key: string, p: Partial<Item>) => setItems((list) => list.map((i) => (i.key === key ? { ...i, ...p } : i)));

  function addFiles(files: FileList | File[]) {
    setRejected(null);
    for (const file of Array.from(files)) {
      if (!file.type.startsWith("video/")) {
        setRejected(`"${file.name}" isn't a video file.`);
        continue;
      }
      if (file.size > MAX_BYTES) {
        setRejected(`"${file.name}" is ${formatBytes(file.size)}. Videos must be under 5 GB.`);
        continue;
      }
      const item: Item = {
        key: `${file.name}-${file.size}-${Date.now()}-${Math.random()}`,
        file,
        progress: null,
        state: "queued",
        clientId,
        controller: new AbortController(),
      };
      setItems((list) => [...list, item]);
      waiting.current.push(item);
    }
    pump();
  }

  async function start(item: Item) {
    let createdId: string | undefined;
    let fileSent = false;
    try {
      await uploadVideo(item.file, {
        signal: item.controller.signal,
        clientId: item.clientId,
        onCreated: (id) => (createdId = id),
        get shortClipSec() {
          return shortClipSecRef.current;
        },
        onProgress: (progress) => {
          fileSent = progress.loaded >= progress.total;
          patch(item.key, { progress, state: fileSent ? "finishing" : "uploading" });
        },
      });
      patch(item.key, { state: "done" });
      onUploaded();
      setTimeout(() => setItems((list) => list.filter((i) => i.key !== item.key)), 4000);
    } catch (e) {
      const cancelled = e instanceof DOMException && e.name === "AbortError";
      patch(item.key, { state: cancelled ? "cancelled" : "error", error: cancelled ? undefined : errorMessage(e) });
      // Clean up a half-uploaded video so it doesn't sit in the list as "Uploading" forever.
      if (createdId && !fileSent) {
        await api.deleteVideo({ params: { id: createdId } }).catch(() => undefined);
        onUploaded();
      }
      if (cancelled) setTimeout(() => setItems((list) => list.filter((i) => i.key !== item.key)), 2500);
    }
  }

  const busy = items.some((i) => i.state === "queued" || i.state === "uploading" || i.state === "finishing");

  return (
    <div className="flex flex-col gap-3">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          addFiles(e.dataTransfer.files);
        }}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && inputRef.current?.click()}
        role="button"
        tabIndex={0}
        className={cx(
          "group relative flex cursor-pointer flex-col items-center gap-3 overflow-hidden rounded-2xl border-2 border-dashed px-6 py-12 text-center transition-colors",
          dragging ? "border-brand-400 bg-brand-500/10" : "border-ink-600 bg-ink-900/50 hover:border-brand-500/60 hover:bg-ink-900",
        )}
      >
        <span className="flex size-14 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 to-accent-400 text-white shadow-lg shadow-brand-500/20 transition-transform group-hover:scale-105">
          <IconUpload className="size-7" />
        </span>
        <div>
          <p className="text-lg font-semibold">
            {dragging ? "Drop to upload" : clientName ? `Upload videos for ${clientName}` : "Upload long videos"}
          </p>
          <p className="mt-1 text-sm text-zinc-400">
            Drag and drop one or many, or <span className="text-brand-300 underline-offset-2 group-hover:underline">browse files</span>. MP4 or MOV, up to 5 GB each.
          </p>
        </div>
        <p className="text-xs text-zinc-500">We&apos;ll make 1 to 2 YouTube edits and a batch of captioned shorts from it.</p>
        <input
          ref={inputRef}
          type="file"
          accept="video/*"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files) addFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      <ShortLengthSlider value={shortClipSec} onChange={setShortClipSec} />

      {rejected && <p className="text-sm text-red-400">{rejected}</p>}

      {items.length > 0 && (
        <ul className="flex flex-col gap-2" aria-live="polite">
          {items.map((i) => {
            const pct = i.progress ? i.progress.loaded / i.progress.total : 0;
            const eta = i.progress && i.progress.bytesPerSec > 0 ? (i.progress.total - i.progress.loaded) / i.progress.bytesPerSec : NaN;
            return (
              <li key={i.key} className="rounded-xl border border-ink-700 bg-ink-900 px-4 py-3">
                <div className="mb-2 flex items-center justify-between gap-3 text-sm">
                  <span className="truncate font-medium">{i.file.name}</span>
                  {(i.state === "uploading" || i.state === "queued") && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        i.controller.abort();
                        if (i.state === "queued") {
                          patch(i.key, { state: "cancelled" });
                          setTimeout(() => setItems((list) => list.filter((x) => x.key !== i.key)), 2500);
                        }
                      }}
                    >
                      Cancel
                    </Button>
                  )}
                  {i.state === "done" && (
                    <span className="flex items-center gap-1 text-emerald-400">
                      <IconCheck className="size-4" /> Uploaded
                    </span>
                  )}
                </div>
                {i.state === "error" ? (
                  <p className="text-sm text-red-400">{i.error}</p>
                ) : i.state === "cancelled" ? (
                  <p className="text-sm text-zinc-500">Cancelled</p>
                ) : (
                  <>
                    <ProgressBar value={i.state === "done" ? 1 : pct} indeterminate={i.state === "finishing"} />
                    <div className="mt-1.5 flex justify-between text-xs text-zinc-500">
                      <span>
                        {i.state === "queued"
                          ? "Waiting to upload…"
                          : i.state === "finishing"
                          ? "Starting processing…"
                          : i.state === "done"
                            ? "Processing has started"
                            : `${formatBytes(i.progress?.loaded ?? 0)} of ${formatBytes(i.file.size)}`}
                      </span>
                      <span>
                        {i.state === "uploading" && `${Math.round(pct * 100)}%${eta ? ` · ${formatEta(eta)}` : ""}`}
                      </span>
                    </div>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {busy && <p className="text-xs text-zinc-500">Keep this tab open until the upload finishes.</p>}
    </div>
  );
}
