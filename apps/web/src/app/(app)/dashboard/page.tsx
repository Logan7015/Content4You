"use client";
import Link from "next/link";
import { useCallback, useState } from "react";
import { hasPlan, type Video } from "@c4y/shared";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/errors";
import { VIDEO_STATUS_LABEL, formatDuration, formatRelative, isProcessing } from "@/lib/format";
import { usePolling } from "@/lib/usePolling";
import { PipelineProgress, statusTone } from "@/components/app/PipelineProgress";
import { UploadDropzone } from "@/components/app/UploadDropzone";
import { useClients, useMe } from "@/components/app/AppShell";
import { IconVideo } from "@/components/icons";
import { Alert, Badge, EmptyState, PageHeader } from "@/components/ui";

export default function Dashboard() {
  const me = useMe();
  const { active: clients, activeClientId, byId } = useClients();
  const activeClient = byId(activeClientId);
  const [uploadClientId, setUploadClientId] = useState<string>("");
  const targetClientId = activeClientId ?? (uploadClientId || null);
  const [videos, setVideos] = useState<Video[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setVideos((await api.listVideos()).videos);
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);

  // Poll quickly while something is processing, slowly otherwise.
  const anyProcessing = videos?.some((v) => isProcessing(v.status)) ?? true;
  usePolling(load, anyProcessing ? 4000 : 30000);

  const canUpload = hasPlan(me.workspace.plan);
  const firstName = me.user.name.split(" ")[0];
  const shown = videos && (activeClientId ? videos.filter((v) => v.clientId === activeClientId) : videos);
  return (
    <>
      <PageHeader
        title={
          activeClient
            ? `${activeClient.name}: videos`
            : videos && videos.length > 0
              ? "Your videos"
              : `Welcome${firstName ? `, ${firstName}` : ""}`
        }
        description="Upload a long video. We transcribe it, find the best moments and cut them into ready-to-post clips."
      />

      {canUpload && <div className="mb-10">
        {!activeClientId && clients.length > 0 && (
          <label className="mb-3 flex flex-wrap items-center gap-2 text-sm text-zinc-400">
            Upload for
            <select
              value={uploadClientId}
              onChange={(e) => setUploadClientId(e.target.value)}
              className="rounded-lg border border-ink-600 bg-ink-850 px-2.5 py-1.5 text-sm text-zinc-100 focus:border-brand-400 focus:outline-none"
            >
              <option value="">No client (our own content)</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <span className="text-xs text-zinc-500">Their brand kit is applied to the clips.</span>
          </label>
        )}
        <UploadDropzone onUploaded={load} clientId={targetClientId} clientName={byId(targetClientId)?.name} />
      </div>}

      {error && <Alert>{error}</Alert>}

      {videos === null ? (
        <div className="grid gap-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton h-20 rounded-2xl" />
          ))}
        </div>
      ) : shown!.length === 0 ? (
        <EmptyState icon={<IconVideo className="size-8" />} title="No videos yet">
          Your uploads will show up here. A 30 to 60 minute talking-head video, podcast or webinar works best.
        </EmptyState>
      ) : (
        <section>
          <h2 className="mb-3 text-sm font-medium uppercase tracking-wider text-zinc-500">Recent</h2>
          <ul className="grid gap-3">
            {shown!.map((v) => (
              <li key={v.id}>
                <Link
                  href={`/videos/${v.id}`}
                  className="flex flex-col gap-3 rounded-2xl border border-ink-700 bg-ink-900 px-5 py-4 transition-colors hover:border-ink-600 hover:bg-ink-850 sm:flex-row sm:items-center"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-4">
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-ink-800 text-zinc-400">
                      <IconVideo />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-medium">{v.title}</p>
                      <p className="text-sm text-zinc-500">
                        {!activeClientId && v.clientId && byId(v.clientId) && `${byId(v.clientId)!.name} · `}
                        {formatRelative(v.createdAt)}
                        {v.durationSec != null && ` · ${formatDuration(v.durationSec)}`}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-4 sm:w-72">
                    {isProcessing(v.status) && v.status !== "awaiting_upload" ? (
                      <div className="flex-1">
                        <PipelineProgress status={v.status} compact />
                      </div>
                    ) : (
                      <div className="flex-1" />
                    )}
                    <Badge tone={statusTone(v.status)}>{VIDEO_STATUS_LABEL[v.status]}</Badge>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
