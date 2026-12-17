"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useCallback, useEffect, useState } from "react";
import type { Clip, ResponseOf, TranscriptSegment } from "@c4y/shared";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/errors";
import { APPROVAL_LABEL, APPROVAL_TONE, VIDEO_STATUS_LABEL, formatDuration, formatRelative, isProcessing } from "@/lib/format";
import { useClients } from "@/components/app/AppShell";
import { usePolling } from "@/lib/usePolling";
import { ClipEditor } from "@/components/app/ClipEditor";
import { PipelineProgress, statusTone } from "@/components/app/PipelineProgress";
import { RegenerateShorts } from "@/components/app/RegenerateShorts";
import { ScheduleDialog } from "@/components/app/ScheduleDialog";
import { IconDownload, IconScissors, IconSend, IconSparkles, IconTrash } from "@/components/icons";
import { Alert, Badge, Button, Card, EmptyState, Modal, Spinner, cx } from "@/components/ui";

type Detail = ResponseOf<"getVideo">;

export default function VideoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [data, setData] = useState<Detail | null>(null);
  const [transcript, setTranscript] = useState<TranscriptSegment[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState<Clip | null>(null);
  const [scheduling, setScheduling] = useState<Clip | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const { byId } = useClients();

  const load = useCallback(async () => {
    try {
      setData(await api.getVideo({ params: { id } }));
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [id]);

  const busy = !data || isProcessing(data.video.status) || data.clips.some((c) => c.status === "pending" || c.status === "rendering");
  usePolling(load, busy ? 4000 : 60000);

  const hasClips = (data?.clips.length ?? 0) > 0;
  useEffect(() => {
    if (!hasClips || transcript) return;
    api
      .getTranscript({ params: { id } })
      .then((t) => setTranscript(t.segments))
      .catch(() => setTranscript(null));
  }, [id, hasClips, transcript]);

  async function download(clip: Clip) {
    try {
      const { url } = await api.getClipDownload({ params: { id: clip.id } });
      window.location.href = url;
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  async function deleteVideo() {
    if (!confirm("Delete this video and all its clips? This can't be undone.")) return;
    setDeleting(true);
    try {
      await api.deleteVideo({ params: { id } });
      router.push("/dashboard");
    } catch (e) {
      setError(errorMessage(e));
      setDeleting(false);
    }
  }

  if (!data)
    return error ? (
      <Alert>{error}</Alert>
    ) : (
      <div className="flex justify-center py-20 text-zinc-500">
        <Spinner className="size-6" />
      </div>
    );

  const { video, clips } = data;
  const client = byId(video.clientId);
  const toSend = clips.filter((c) => c.status === "ready" && (c.approvalStatus ?? "not_requested") === "not_requested");

  async function sendForApproval(ids: string[]) {
    setRequesting(true);
    try {
      const { clips: updated } = await api.requestApproval({ body: { clipIds: ids } });
      const byClip = new Map(updated.map((c) => [c.id, c]));
      setData((d) => d && { ...d, clips: d.clips.map((c) => byClip.get(c.id) ?? c) });
      const { url } = await api.getClientReviewLink({ params: { id: video.clientId! } });
      await navigator.clipboard.writeText(url).catch(() => undefined);
      setNotice(`Sent ${ids.length} clip${ids.length === 1 ? "" : "s"} for approval. The review link for ${client?.name ?? "the client"} is copied: ${url}`);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setRequesting(false);
    }
  }
  const longs = clips.filter((c) => c.kind === "long");
  const shorts = clips.filter((c) => c.kind === "short");

  return (
    <>
      <Link href="/dashboard" className="text-sm text-zinc-400 hover:text-zinc-200">
        ← All videos
      </Link>
      <div className="mb-8 mt-3 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-semibold tracking-tight">{video.title}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-zinc-400">
            <Badge tone={statusTone(video.status)}>{VIDEO_STATUS_LABEL[video.status]}</Badge>
            <span>Uploaded {formatRelative(video.createdAt)}</span>
            {video.durationSec != null && <span>· {formatDuration(video.durationSec)} long</span>}
            {clips.length > 0 && <span>· {clips.length} clips</span>}
            {client && <Badge tone="brand">{client.name}</Badge>}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {client && toSend.length > 0 && (
            <Button size="sm" onClick={() => sendForApproval(toSend.map((c) => c.id))} loading={requesting}>
              Send {toSend.length} clip{toSend.length === 1 ? "" : "s"} for approval
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={deleteVideo} loading={deleting}>
            <IconTrash className="size-4" /> Delete
          </Button>
        </div>
      </div>

      {error && <Alert onDismiss={() => setError(null)}>{error}</Alert>}
      {notice && (
        <Alert tone="info" onDismiss={() => setNotice(null)}>
          {notice}
        </Alert>
      )}

      {isProcessing(video.status) && (
        <Card className="mb-10 p-6">
          <div className="mb-5 flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-xl bg-brand-500/15 text-brand-300">
              <IconSparkles />
            </span>
            <div>
              <p className="font-medium">{VIDEO_STATUS_LABEL[video.status]}…</p>
              <p className="text-sm text-zinc-400">
                This usually takes a few minutes per hour of video. You can leave this page; we&apos;ll keep working.
              </p>
            </div>
          </div>
          <PipelineProgress status={video.status} />
        </Card>
      )}

      {video.status === "failed" && (
        <Alert>
          <p className="font-medium">We couldn&apos;t process this video.</p>
          {video.error && <p className="mt-1 opacity-80">{video.error}</p>}
        </Alert>
      )}

      {video.status === "ready" && clips.length === 0 && (
        <EmptyState title="No clips found">We couldn&apos;t find good moments in this video. Try a longer video with more talking.</EmptyState>
      )}

      {longs.length > 0 && (
        <section className="mb-12">
          <SectionHeading title="YouTube edits" subtitle="Horizontal long-form cuts, ready for your channel." />
          <div className="grid gap-4 sm:grid-cols-2">
            {longs.map((c) => (
              <ClipCard key={c.id} clip={c} onEdit={setEditing} onSchedule={setScheduling} onDownload={download} />
            ))}
          </div>
        </section>
      )}

      {video.status === "ready" && video.durationSec != null && (
        <RegenerateShorts
          video={video}
          onStarted={(updated) => {
            setData((d) => d && { ...d, video: updated });
            setNotice("Picking new shorts. They'll appear here as they render.");
          }}
        />
      )}

      {shorts.length > 0 && (
        <section className="mb-12">
          <SectionHeading title="Shorts" subtitle="Vertical clips for TikTok, Instagram Reels and YouTube Shorts, best first." />
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {shorts.map((c) => (
              <ClipCard key={c.id} clip={c} onEdit={setEditing} onSchedule={setScheduling} onDownload={download} />
            ))}
          </div>
        </section>
      )}

      <Modal open={!!editing} onClose={() => setEditing(null)} title="Edit clip" size="xl">
        {editing && (
          <ClipEditor
            key={editing.id}
            clip={editing}
            sourceUrl={data.sourceUrl}
            videoDurationSec={video.durationSec}
            transcript={transcript}
            onCancel={() => setEditing(null)}
            onSaved={(updated) => {
              setData((d) => d && { ...d, clips: d.clips.map((c) => (c.id === updated.id ? updated : c)) });
              setEditing(null);
              setNotice(updated.status === "ready" ? "Clip saved." : "Clip saved. It's re-rendering now.");
            }}
          />
        )}
      </Modal>

      <Modal open={!!scheduling} onClose={() => setScheduling(null)} title={scheduling ? `Post “${scheduling.title}”` : "Post clip"}>
        {scheduling && (
          <ScheduleDialog
            key={scheduling.id}
            clip={scheduling}
            onCancel={() => setScheduling(null)}
            onDone={(n) => {
              setScheduling(null);
              setNotice(`Scheduled to ${n} account${n === 1 ? "" : "s"}. See it on your Schedule.`);
            }}
          />
        )}
      </Modal>
    </>
  );
}

function SectionHeading({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="mb-4">
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="text-sm text-zinc-400">{subtitle}</p>
    </div>
  );
}

function ClipCard({
  clip,
  onEdit,
  onSchedule,
  onDownload,
}: {
  clip: Clip;
  onEdit: (c: Clip) => void;
  onSchedule: (c: Clip) => void;
  onDownload: (c: Clip) => void;
}) {
  const ready = clip.status === "ready";
  const rendering = clip.status === "pending" || clip.status === "rendering";
  return (
    <Card className="group flex flex-col overflow-hidden">
      <button
        type="button"
        onClick={() => onEdit(clip)}
        className={cx("relative block w-full overflow-hidden bg-ink-800", clip.kind === "short" ? "aspect-[9/16]" : "aspect-video")}
        aria-label={`Edit ${clip.title}`}
      >
        {clip.thumbnailUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={clip.thumbnailUrl} alt="" className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
        ) : (
          <div className="skeleton size-full" />
        )}
        <div className="absolute inset-x-0 bottom-0 flex items-end justify-between bg-gradient-to-t from-black/80 to-transparent p-2.5 pt-10">
          <span className="rounded bg-black/60 px-1.5 py-0.5 text-xs font-medium tabular-nums text-white">
            {formatDuration(clip.endSec - clip.startSec)}
          </span>
          {clip.score != null && (
            <span
              className="rounded bg-black/60 px-1.5 py-0.5 text-xs font-semibold text-white"
              title="How likely this clip is to perform well, 0 to 100"
            >
              <span className={clip.score >= 80 ? "text-emerald-300" : clip.score >= 60 ? "text-amber-300" : "text-zinc-300"}>
                {Math.round(clip.score)}
              </span>
              <span className="text-zinc-400"> score</span>
            </span>
          )}
        </div>
        {rendering && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/60 text-sm text-white">
            <Spinner />
            Rendering…
          </div>
        )}
        {clip.status === "failed" && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/70 p-3 text-center text-sm text-red-300">
            Render failed. Open to try again.
          </div>
        )}
      </button>
      <div className="flex flex-1 flex-col gap-3 p-3">
        <p className="line-clamp-2 text-sm font-medium leading-snug">{clip.title}</p>
        {clip.clientId && clip.approvalStatus && clip.approvalStatus !== "not_requested" && (
          <div className="flex flex-col gap-1">
            <Badge tone={APPROVAL_TONE[clip.approvalStatus]} className="self-start">
              {APPROVAL_LABEL[clip.approvalStatus]}
            </Badge>
            {clip.approvalStatus === "changes_requested" && clip.approvalNote && (
              <p className="line-clamp-3 text-xs text-red-300" title={clip.approvalNote}>
                {clip.approvalBy ? `${clip.approvalBy}: ` : ""}“{clip.approvalNote}”
              </p>
            )}
          </div>
        )}
        <div className="mt-auto flex items-center gap-1">
          <Button size="sm" variant="secondary" onClick={() => onEdit(clip)} className="flex-1" title="Trim and edit captions">
            <IconScissors className="size-4" />
            <span className="hidden sm:inline">Edit</span>
          </Button>
          <Button size="sm" onClick={() => onSchedule(clip)} disabled={!ready} className="flex-1" title="Post or schedule">
            <IconSend className="size-4" />
            <span className="hidden sm:inline">Post</span>
          </Button>
          <Button size="sm" variant="ghost" onClick={() => onDownload(clip)} disabled={!ready} title="Download MP4" aria-label="Download MP4">
            <IconDownload className="size-4" />
          </Button>
        </div>
      </div>
    </Card>
  );
}
