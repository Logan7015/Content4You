"use client";
import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import type { ScheduledPost } from "@c4y/shared";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/errors";
import { POST_STATUS_LABEL } from "@/lib/format";
import { addDays, formatDateTime, formatTime, groupByDay, sameDay, startOfWeek } from "@/lib/schedule";
import { usePolling } from "@/lib/usePolling";
import { PlatformIcon } from "@/components/PlatformIcon";
import { IconCalendar } from "@/components/icons";
import { Alert, Badge, Button, ButtonLink, Card, EmptyState, PageHeader, cx, type Tone } from "@/components/ui";

const STATUS_TONE: Record<ScheduledPost["status"], Tone> = {
  scheduled: "brand",
  publishing: "warning",
  published: "success",
  failed: "danger",
  cancelled: "neutral",
  awaiting_approval: "warning",
};

export default function SchedulePage() {
  const [posts, setPosts] = useState<ScheduledPost[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date()));
  const [view, setView] = useState<"week" | "list">("week");
  const [cancelling, setCancelling] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setPosts((await api.listPosts()).posts);
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);
  usePolling(load, 30000);

  const visible = useMemo(() => (posts ?? []).filter((p) => p.status !== "cancelled"), [posts]);
  const days = useMemo(() => groupByDay(visible, weekStart), [visible, weekStart]);
  const upcoming = useMemo(
    () => visible.filter((p) => p.status === "scheduled" || p.status === "publishing" || p.status === "awaiting_approval").sort((a, b) => a.scheduledFor.localeCompare(b.scheduledFor)),
    [visible],
  );
  const past = useMemo(
    () => visible.filter((p) => p.status === "published" || p.status === "failed").sort((a, b) => b.scheduledFor.localeCompare(a.scheduledFor)),
    [visible],
  );

  async function cancel(post: ScheduledPost) {
    if (!confirm("Cancel this post? It won't be published.")) return;
    setCancelling(post.id);
    try {
      await api.cancelPost({ params: { id: post.id } });
      setPosts((ps) => ps?.map((p) => (p.id === post.id ? { ...p, status: "cancelled" } : p)) ?? null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setCancelling(null);
    }
  }

  const today = new Date();
  const weekLabel = `${weekStart.toLocaleDateString(undefined, { day: "numeric", month: "short" })} to ${addDays(weekStart, 6).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}`;

  return (
    <>
      <PageHeader
        title="Schedule"
        description="Everything queued to post across your accounts."
        actions={
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-ink-850 p-1 text-sm">
            {(["week", "list"] as const).map((v) => (
              <button
                key={v}
                onClick={() => setView(v)}
                className={cx("rounded-md px-3 py-1.5 capitalize", view === v ? "bg-ink-700 text-white" : "text-zinc-400 hover:text-zinc-200")}
              >
                {v}
              </button>
            ))}
          </div>
        }
      />

      {error && <Alert onDismiss={() => setError(null)}>{error}</Alert>}

      {posts === null && !error ? (
        <div className="skeleton h-96 rounded-2xl" />
      ) : visible.length === 0 ? (
        <EmptyState icon={<IconCalendar className="size-8" />} title="Nothing scheduled yet">
          Open a video, pick a clip and press <span className="font-medium text-zinc-200">Post</span> to schedule it.
          <div className="mt-4">
            <ButtonLink href="/dashboard" size="sm">
              Go to your videos
            </ButtonLink>
          </div>
        </EmptyState>
      ) : view === "week" ? (
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-ink-700 px-4 py-3">
            <div className="flex items-center gap-1">
              <Button size="sm" variant="ghost" onClick={() => setWeekStart((w) => addDays(w, -7))} aria-label="Previous week">
                ←
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setWeekStart((w) => addDays(w, 7))} aria-label="Next week">
                →
              </Button>
              <span className="ml-2 text-sm font-medium">{weekLabel}</span>
            </div>
            <Button size="sm" variant="secondary" onClick={() => setWeekStart(startOfWeek(new Date()))}>
              Today
            </Button>
          </div>
          <div className="grid grid-cols-1 divide-y divide-ink-700 md:grid-cols-7 md:divide-x md:divide-y-0">
            {days.map((dayPosts, i) => {
              const day = addDays(weekStart, i);
              const isToday = sameDay(day, today);
              return (
                <div key={i} className="flex min-h-28 flex-col gap-2 p-2 md:min-h-[26rem]">
                  <div className="flex items-baseline gap-1.5 px-1 text-xs">
                    <span className="uppercase tracking-wider text-zinc-500">{day.toLocaleDateString(undefined, { weekday: "short" })}</span>
                    <span
                      className={cx(
                        "flex size-6 items-center justify-center rounded-full text-sm font-semibold",
                        isToday ? "bg-brand-500 text-white" : "text-zinc-300",
                      )}
                    >
                      {day.getDate()}
                    </span>
                  </div>
                  {dayPosts.map((p) => (
                    <div
                      key={p.id}
                      className={cx(
                        "rounded-lg border p-2 text-xs",
                        p.status === "failed" ? "border-red-500/40 bg-red-500/10" : "border-ink-600 bg-ink-850",
                      )}
                      title={p.caption}
                    >
                      <div className="mb-1 flex items-center gap-1.5">
                        <PlatformIcon platform={p.platform} className="size-4 text-[7px]" />
                        <span className="font-medium tabular-nums">{formatTime(p.scheduledFor)}</span>
                      </div>
                      <p className="line-clamp-2 text-zinc-400">{p.caption || "No caption"}</p>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </Card>
      ) : (
        <div className="flex flex-col gap-10">
          <PostList title="Upcoming" posts={upcoming} onCancel={cancel} cancelling={cancelling} empty="Nothing waiting to post." />
          <PostList title="Posted" posts={past} empty="Nothing posted yet." />
        </div>
      )}
    </>
  );
}

function PostList({
  title,
  posts,
  onCancel,
  cancelling,
  empty,
}: {
  title: string;
  posts: ScheduledPost[];
  onCancel?: (p: ScheduledPost) => void;
  cancelling?: string | null;
  empty: string;
}) {
  return (
    <section>
      <h2 className="mb-3 text-sm font-medium uppercase tracking-wider text-zinc-500">{title}</h2>
      {posts.length === 0 ? (
        <p className="text-sm text-zinc-500">{empty}</p>
      ) : (
        <ul className="divide-y divide-ink-700 rounded-2xl border border-ink-700 bg-ink-900">
          {posts.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-4 px-4 py-3">
              <PlatformIcon platform={p.platform} className="size-8 text-[11px]" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm">{p.caption || "No caption"}</p>
                <p className="text-xs text-zinc-500">
                  {formatDateTime(p.scheduledFor)}
                  {p.error && <span className="text-red-400"> · {p.error}</span>}
                </p>
              </div>
              <Badge tone={STATUS_TONE[p.status]}>{POST_STATUS_LABEL[p.status]}</Badge>
              {p.publishedUrl && (
                <Link href={p.publishedUrl} target="_blank" rel="noreferrer" className="text-sm text-brand-300 hover:underline">
                  View post
                </Link>
              )}
              {onCancel && (p.status === "scheduled" || p.status === "awaiting_approval") && (
                <Button size="sm" variant="ghost" onClick={() => onCancel(p)} loading={cancelling === p.id}>
                  Cancel
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
