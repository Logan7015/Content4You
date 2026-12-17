"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { Video } from "@c4y/shared";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/errors";
import { VIDEO_STATUS_LABEL, formatDuration, formatRelative, isProcessing } from "@/lib/format";
import { usePolling } from "@/lib/usePolling";
import { PipelineProgress, statusTone } from "@/components/app/PipelineProgress";
import { UploadDropzone } from "@/components/app/UploadDropzone";
import { useMe } from "@/components/app/AppShell";
import { IconVideo } from "@/components/icons";
import { Alert, Badge, EmptyState, PageHeader } from "@/components/ui";

export default function Dashboard() {
  const me = useMe();
  const router = useRouter();

  // Social connect and Stripe checkout return here with a result in the query string; show it in Settings.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.has("connected") || q.has("connect_error")) router.replace(`/settings?${q}#accounts`);
    else if (q.has("billing")) router.replace(`/settings?${q}#billing`);
  }, [router]);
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

  const firstName = me.user.name.split(" ")[0];
  return (
    <>
      <PageHeader
        title={videos && videos.length > 0 ? "Your videos" : `Welcome${firstName ? `, ${firstName}` : ""}`}
        description="Upload a long video. We transcribe it, find the best moments and cut them into ready-to-post clips."
      />

      <div className="mb-10">
        <UploadDropzone onUploaded={load} />
      </div>

      {error && <Alert>{error}</Alert>}

      {videos === null ? (
        <div className="grid gap-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton h-20 rounded-2xl" />
          ))}
        </div>
      ) : videos.length === 0 ? (
        <EmptyState icon={<IconVideo className="size-8" />} title="No videos yet">
          Your uploads will show up here. A 30 to 60 minute talking-head video, podcast or webinar works best.
        </EmptyState>
      ) : (
        <section>
          <h2 className="mb-3 text-sm font-medium uppercase tracking-wider text-zinc-500">Recent</h2>
          <ul className="grid gap-3">
            {videos.map((v) => (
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
