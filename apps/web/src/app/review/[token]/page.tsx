"use client";
import { use, useEffect, useState } from "react";
import type { ResponseOf, ReviewClip } from "@c4y/shared";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/errors";
import { APPROVAL_LABEL, APPROVAL_TONE, formatDuration } from "@/lib/format";
import { BrandMark } from "@/components/BrandedLogo";
import { Alert, Badge, Button, Card, Field, Spinner, inputClass } from "@/components/ui";

const NAME_KEY = "c4y_reviewer_name";

/** Public page a client opens from the agency's review link to approve clips or ask for changes. */
export default function ReviewPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [data, setData] = useState<ResponseOf<"getReview"> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [filter, setFilter] = useState<"pending" | "all">("pending");

  useEffect(() => {
    setName(localStorage.getItem(NAME_KEY) ?? "");
    api
      .getReview({ params: { token } })
      .then(setData)
      .catch(() => setError("This review link isn't valid any more. Ask your agency for a new one."));
  }, [token]);

  function rememberName(v: string) {
    setName(v);
    localStorage.setItem(NAME_KEY, v);
  }

  function replace(clip: ReviewClip) {
    setData((d) => (d ? { ...d, clips: d.clips.map((c) => (c.id === clip.id ? clip : c)) } : d));
  }

  const accent = data?.branding?.accentColor ?? undefined;
  const clips = data ? (filter === "pending" ? data.clips.filter((c) => c.approvalStatus === "pending") : data.clips) : [];
  const pendingCount = data?.clips.filter((c) => c.approvalStatus === "pending").length ?? 0;

  return (
    <main className="mx-auto min-h-screen max-w-5xl px-4 py-8 sm:px-6">
      <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <BrandMark branding={data?.branding ?? null} />
        {data && <p className="text-sm text-zinc-400">Review for {data.clientName}</p>}
      </header>

      {!data && !error && (
        <div className="flex justify-center py-20 text-zinc-500">
          <Spinner />
        </div>
      )}
      {error && <Alert>{error}</Alert>}

      {data && (
        <>
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-2xl font-semibold">Clips waiting for your approval</h1>
              <p className="mt-1 text-sm text-zinc-400">
                {data.agencyName} made these from your videos. Approve the ones you&apos;re happy with, or tell them what to change. Nothing is posted until you approve it.
              </p>
            </div>
            <div className="flex gap-2 text-sm">
              {(["pending", "all"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFilter(f)}
                  className={`rounded-full px-3 py-1 ${filter === f ? "bg-white/10 text-white" : "text-zinc-400 hover:text-zinc-200"}`}
                >
                  {f === "pending" ? `Waiting (${pendingCount})` : `All (${data.clips.length})`}
                </button>
              ))}
            </div>
          </div>

          <Card className="mb-6 max-w-sm p-4">
            <Field label="Your name" hint="Shown to the agency with your decision.">
              <input className={inputClass} value={name} onChange={(e) => rememberName(e.target.value)} placeholder="e.g. Sam from Marketing" />
            </Field>
          </Card>

          {clips.length === 0 ? (
            <Card className="p-10 text-center text-zinc-400">
              {filter === "pending" ? "You're all caught up. There's nothing waiting for review." : "There are no clips to review yet."}
            </Card>
          ) : (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {clips.map((clip) => (
                <ReviewCard key={clip.id} token={token} clip={clip} reviewerName={name} accent={accent} onChange={replace} />
              ))}
            </div>
          )}

          {!data.branding?.hidePoweredBy && (
            <p className="mt-12 text-center text-xs text-zinc-500">
              Powered by{" "}
              <a href="/" className="underline hover:text-zinc-300">
                Content4You
              </a>
            </p>
          )}
        </>
      )}
    </main>
  );
}

function ReviewCard({
  token,
  clip,
  reviewerName,
  accent,
  onChange,
}: {
  token: string;
  clip: ReviewClip;
  reviewerName: string;
  accent?: string;
  onChange: (c: ReviewClip) => void;
}) {
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<"approve" | "request_changes" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function decide(decision: "approve" | "request_changes") {
    if (!reviewerName.trim()) {
      setError("Add your name above first.");
      return;
    }
    if (decision === "request_changes" && !note.trim()) {
      setError("Tell the agency what to change.");
      return;
    }
    setBusy(decision);
    setError(null);
    try {
      const { clip: updated } = await api.submitReview({
        params: { token },
        body: { clipId: clip.id, decision, note: note.trim() || undefined, reviewerName: reviewerName.trim() },
      });
      onChange(updated);
      setAsking(false);
      setNote("");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  const vertical = clip.kind === "short";
  return (
    <Card className="flex flex-col overflow-hidden">
      <div className={`bg-black ${vertical ? "aspect-[9/16]" : "aspect-video"}`}>
        {clip.videoUrl ? (
          <video src={clip.videoUrl} poster={clip.thumbnailUrl ?? undefined} controls playsInline preload="metadata" className="h-full w-full object-contain" />
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-zinc-500">Preview is still rendering</div>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="font-medium leading-snug">{clip.title}</h2>
            <p className="text-xs text-zinc-500">
              {clip.videoTitle} · {vertical ? "Short" : "Long edit"} · {formatDuration(clip.durationSec)}
            </p>
          </div>
          <Badge tone={APPROVAL_TONE[clip.approvalStatus]}>{APPROVAL_LABEL[clip.approvalStatus]}</Badge>
        </div>
        {clip.description && <p className="text-sm text-zinc-400">{clip.description}</p>}
        {clip.approvalNote && clip.approvalStatus !== "pending" && (
          <p className="rounded-lg bg-white/5 p-2 text-xs text-zinc-300">
            {clip.approvalBy ? `${clip.approvalBy}: ` : ""}
            {clip.approvalNote}
          </p>
        )}
        {error && <p className="text-sm text-red-400">{error}</p>}

        {clip.approvalStatus === "pending" && (
          <div className="mt-auto flex flex-col gap-2">
            {asking ? (
              <>
                <textarea
                  className={`${inputClass} min-h-20`}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="What should change? e.g. cut the first 3 seconds, fix the spelling of our name"
                  autoFocus
                />
                <div className="flex gap-2">
                  <Button variant="secondary" onClick={() => setAsking(false)} className="flex-1">
                    Back
                  </Button>
                  <Button onClick={() => decide("request_changes")} loading={busy === "request_changes"} className="flex-1">
                    Send feedback
                  </Button>
                </div>
              </>
            ) : (
              <div className="flex gap-2">
                <Button variant="secondary" onClick={() => setAsking(true)} className="flex-1">
                  Request changes
                </Button>
                <Button
                  onClick={() => decide("approve")}
                  loading={busy === "approve"}
                  className="flex-1"
                  style={accent ? { backgroundColor: accent } : undefined}
                >
                  Approve
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}
