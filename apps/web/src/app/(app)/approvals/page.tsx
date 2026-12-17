"use client";
import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import type { ApprovalStatus, ResponseOf } from "@c4y/shared";
import { api, ApiError } from "@/lib/api";
import { copyText } from "@/lib/brandAssets";
import { errorMessage } from "@/lib/errors";
import { APPROVAL_LABEL, APPROVAL_TONE, formatDuration } from "@/lib/format";
import { usePolling } from "@/lib/usePolling";
import { useClients, useMe } from "@/components/app/AppShell";
import { IconBadgeCheck, IconLink } from "@/components/icons";
import { Alert, Badge, Button, ButtonLink, Card, EmptyState, PageHeader, cx } from "@/components/ui";

type ApprovalClip = ResponseOf<"listApprovals">["clips"][number];
const TABS: { status: ApprovalStatus; label: string }[] = [
  { status: "pending", label: "Waiting for client" },
  { status: "changes_requested", label: "Changes requested" },
  { status: "approved", label: "Approved" },
];

export default function ApprovalsPage() {
  const me = useMe();
  const { activeClientId, byId } = useClients();
  const [clips, setClips] = useState<ApprovalClip[] | null>(null);
  const [tab, setTab] = useState<ApprovalStatus>("pending");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [upgrade, setUpgrade] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const canDecide = me.workspace.role !== "member";

  const load = useCallback(async () => {
    try {
      setClips((await api.listApprovals()).clips);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);
  usePolling(load, 30000);

  const scoped = useMemo(
    () => (clips ?? []).filter((c) => !activeClientId || c.clientId === activeClientId),
    [clips, activeClientId],
  );
  const shown = scoped.filter((c) => c.approvalStatus === tab);

  async function decide(c: ApprovalClip, decision: "approve" | "request_changes" | "reset") {
    let note: string | undefined;
    if (decision === "request_changes") {
      note = window.prompt("What should change?") ?? undefined;
      if (!note) return;
    }
    setBusy(c.id);
    setError(null);
    try {
      const { clip } = await api.setClipApproval({ params: { id: c.id }, body: { decision, note } });
      setClips((list) => list?.map((x) => (x.id === c.id ? { ...x, ...clip } : x)) ?? null);
      if (decision === "approve") setNotice(`Approved “${c.title}”. Any posts waiting on it are now queued.`);
    } catch (e) {
      if (e instanceof ApiError && e.code === "plan_limit") setUpgrade(true);
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  async function copyLink(clientId: string) {
    try {
      const { url } = await api.getClientReviewLink({ params: { id: clientId } });
      await copyText(url);
      setNotice(`Review link for ${byId(clientId)?.name ?? "the client"} copied.`);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <>
      <PageHeader
        title="Approvals"
        description="Clips your clients are reviewing. Posts for clients who approve clips go out only after approval."
        actions={
          activeClientId && (
            <Button variant="secondary" size="sm" onClick={() => copyLink(activeClientId)}>
              <IconLink className="size-4" /> Copy {byId(activeClientId)?.name}&apos;s review link
            </Button>
          )
        }
      />
      {notice && (
        <Alert tone="info" onDismiss={() => setNotice(null)}>
          {notice}
        </Alert>
      )}
      {error && (
        <Alert onDismiss={() => setError(null)}>
          {error}
          {upgrade && (
            <ButtonLink href="/settings#billing" size="sm" className="ml-3">
              See plans
            </ButtonLink>
          )}
        </Alert>
      )}

      <div className="mb-6 flex flex-wrap gap-1 rounded-lg bg-ink-850 p-1 text-sm sm:inline-flex">
        {TABS.map((t) => {
          const n = scoped.filter((c) => c.approvalStatus === t.status).length;
          return (
            <button
              key={t.status}
              onClick={() => setTab(t.status)}
              className={cx("rounded-md px-3 py-1.5", tab === t.status ? "bg-ink-700 text-white" : "text-zinc-400 hover:text-zinc-200")}
            >
              {t.label} {n > 0 && <span className="ml-1 text-xs text-zinc-400">{n}</span>}
            </button>
          );
        })}
      </div>

      {clips === null ? (
        <div className="skeleton h-64 rounded-2xl" />
      ) : shown.length === 0 ? (
        <EmptyState icon={<IconBadgeCheck className="size-8" />} title={tab === "pending" ? "Nothing waiting on clients" : "Nothing here"}>
          Open a client&apos;s video and press <span className="font-medium text-zinc-200">Send for approval</span>. Then share their review link:
          they watch the clips and approve or ask for changes, no account needed.
        </EmptyState>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((c) => (
            <Card key={c.id} className="flex flex-col overflow-hidden">
              <Link href={`/videos/${c.videoId}`} className={cx("relative block bg-ink-800", c.kind === "short" ? "aspect-[4/5]" : "aspect-video")}>
                {c.thumbnailUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={c.thumbnailUrl} alt="" className="size-full object-cover" />
                ) : (
                  <div className="skeleton size-full" />
                )}
                <span className="absolute bottom-2 left-2 rounded bg-black/60 px-1.5 py-0.5 text-xs text-white">
                  {formatDuration(c.endSec - c.startSec)}
                </span>
              </Link>
              <div className="flex flex-1 flex-col gap-2 p-4">
                <div className="flex items-center justify-between gap-2">
                  <Badge tone={APPROVAL_TONE[c.approvalStatus ?? "pending"]}>{APPROVAL_LABEL[c.approvalStatus ?? "pending"]}</Badge>
                  {c.clientName && <span className="truncate text-xs text-zinc-400">{c.clientName}</span>}
                </div>
                <p className="line-clamp-2 text-sm font-medium">{c.title}</p>
                <p className="truncate text-xs text-zinc-500">From “{c.videoTitle}”</p>
                {c.approvalStatus === "changes_requested" && c.approvalNote && (
                  <p className="rounded-lg bg-red-500/10 p-2 text-xs text-red-200">
                    {c.approvalBy ? <span className="font-medium">{c.approvalBy}: </span> : null}
                    {c.approvalNote}
                  </p>
                )}
                {c.approvalStatus === "approved" && c.approvalBy && (
                  <p className="text-xs text-emerald-300">Approved by {c.approvalBy}</p>
                )}
                <div className="mt-auto flex flex-wrap gap-2 pt-2">
                  {c.approvalStatus === "changes_requested" && (
                    <ButtonLink href={`/videos/${c.videoId}`} size="sm" variant="secondary">
                      Edit clip
                    </ButtonLink>
                  )}
                  {canDecide && c.approvalStatus !== "approved" && (
                    <Button size="sm" onClick={() => decide(c, "approve")} loading={busy === c.id} title="Record approval on the client's behalf">
                      Mark approved
                    </Button>
                  )}
                  {canDecide && c.approvalStatus === "pending" && (
                    <Button size="sm" variant="ghost" onClick={() => decide(c, "request_changes")} disabled={busy === c.id}>
                      Note changes
                    </Button>
                  )}
                  {canDecide && c.approvalStatus === "approved" && (
                    <Button size="sm" variant="ghost" onClick={() => decide(c, "reset")} disabled={busy === c.id}>
                      Undo approval
                    </Button>
                  )}
                  {c.clientId && c.approvalStatus === "pending" && (
                    <Button size="sm" variant="ghost" onClick={() => copyLink(c.clientId!)}>
                      <IconLink className="size-4" /> Link
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
