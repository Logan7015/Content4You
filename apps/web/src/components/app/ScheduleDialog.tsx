"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { Clip, SocialAccount, TikTokCreatorInfo } from "@c4y/shared";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/errors";
import { PLATFORM_META, platformsForKind } from "@/lib/platforms";
import { nextSlot, suggestedTimes, toLocalInputValue } from "@/lib/schedule";
import { EMPTY_TIKTOK_DRAFT, tiktokProblem, toTikTokOptions, type TikTokDraft } from "@/lib/tiktok";
import { useClients, useMe } from "@/components/app/AppShell";
import { TikTokSettings } from "@/components/app/TikTokSettings";
import { PlatformIcon } from "@/components/PlatformIcon";
import { IconCheck } from "@/components/icons";
import { Alert, Button, Field, Spinner, cx, inputClass } from "@/components/ui";

/** Pick accounts, write the caption and choose when to post a clip. */
export function ScheduleDialog({ clip, onDone, onCancel }: { clip: Clip; onDone: (count: number) => void; onCancel: () => void }) {
  const [accounts, setAccounts] = useState<SocialAccount[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const me = useMe();
  const { byId } = useClients();
  const client = byId(clip.clientId);
  const footer = client?.brandKit.captionFooter?.trim();
  const [caption, setCaption] = useState(() => {
    const base = clip.description ?? clip.title;
    return footer && !base.includes(footer) ? `${base}\n\n${footer}` : base;
  });
  // Posts for a client who signs off on clips wait until this one is approved.
  const heldForApproval = !!client?.requireApproval && clip.approvalStatus !== "approved" && me.workspace.plan !== "free" && me.workspace.plan !== "starter";
  const [mode, setMode] = useState<"later" | "now">("later");
  const [when, setWhen] = useState(toLocalInputValue(nextSlot()));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tiktokDrafts, setTiktokDrafts] = useState<Record<string, TikTokDraft>>({});
  const [tiktokInfo, setTiktokInfo] = useState<Record<string, TikTokCreatorInfo | null>>({});

  const allowed = platformsForKind(clip.kind);

  useEffect(() => {
    api
      .listSocialAccounts()
      .then(({ accounts }) => {
        // A client's clips go to that client's accounts; our own clips to accounts with no client.
        const usable = accounts.filter((a) => allowed.includes(a.platform) && (a.clientId ?? null) === (clip.clientId ?? null));
        setAccounts(usable);
        setSelected(new Set(usable.map((a) => a.id)));
      })
      .catch((e) => setLoadError(errorMessage(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const chosen = useMemo(() => (accounts ?? []).filter((a) => selected.has(a.id)), [accounts, selected]);
  const limit = chosen.length ? Math.min(...chosen.map((a) => PLATFORM_META[a.platform].captionLimit)) : 2200;
  const scheduledDate = new Date(when);
  const inPast = mode === "later" && !(scheduledDate.getTime() > Date.now());
  const clipLength = clip.endSec - clip.startSec;
  const draftFor = (id: string) => tiktokDrafts[id] ?? EMPTY_TIKTOK_DRAFT;
  const tiktokChosen = chosen.filter((a) => a.platform === "tiktok");
  const tiktokError = tiktokChosen
    .map((a) => tiktokProblem(draftFor(a.id), tiktokInfo[a.id] ?? null, clipLength))
    .find((p) => p !== null);

  async function submit() {
    if (!chosen.length) return setError("Pick at least one account.");
    if (caption.length > limit) return setError(`The caption is too long for ${chosen.map((a) => PLATFORM_META[a.platform].name).join(", ")}.`);
    if (inPast) return setError("Pick a time in the future.");
    if (tiktokError) return setError(tiktokError);
    setSubmitting(true);
    setError(null);
    const failures: string[] = [];
    for (const a of chosen) {
      try {
        await api.schedulePost({
          body: {
            clipId: clip.id,
            socialAccountId: a.id,
            caption,
            ...(mode === "later" && { scheduledFor: scheduledDate.toISOString() }),
            ...(a.platform === "tiktok" && { tiktok: toTikTokOptions(draftFor(a.id), tiktokInfo[a.id]!) }),
          },
        });
      } catch (e) {
        failures.push(`${a.displayName}: ${errorMessage(e)}`);
      }
    }
    setSubmitting(false);
    if (failures.length === chosen.length) setError(failures.join("\n"));
    else onDone(chosen.length - failures.length);
  }

  if (loadError)
    return (
      <div className="p-5">
        <Alert>{loadError}</Alert>
      </div>
    );
  if (!accounts)
    return (
      <div className="flex justify-center p-10 text-zinc-500">
        <Spinner />
      </div>
    );

  if (accounts.length === 0)
    return (
      <div className="flex flex-col items-center gap-4 p-8 text-center">
        <div className="flex gap-2">
          {allowed.map((p) => (
            <PlatformIcon key={p} platform={p} className="size-9 text-xs" />
          ))}
        </div>
        <div>
          <p className="font-medium">{client ? `Connect ${client.name}'s accounts to post` : "Connect an account to post"}</p>
          <p className="mt-1 text-sm text-zinc-400">
            {clip.kind === "long" ? "Long edits post to YouTube." : "Shorts post to TikTok, Instagram Reels and YouTube Shorts."} Connect
            one in Settings, then come back.
          </p>
        </div>
        <Link href={client ? "/clients" : "/settings#accounts"} className="text-sm font-medium text-brand-300 hover:underline">
          Go to connected accounts →
        </Link>
      </div>
    );

  return (
    <div className="flex flex-col gap-5 p-5">
      <div className="flex flex-col gap-2 text-sm">
        <span className="font-medium text-zinc-200">Post to</span>
        <div className="grid gap-2">
          {accounts.map((a) => {
            const on = selected.has(a.id);
            return (
              <button
                key={a.id}
                type="button"
                onClick={() =>
                  setSelected((s) => {
                    const n = new Set(s);
                    if (on) n.delete(a.id);
                    else n.add(a.id);
                    return n;
                  })
                }
                className={cx(
                  "flex items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors",
                  on ? "border-brand-400 bg-brand-500/10" : "border-ink-600 hover:border-zinc-500",
                )}
                aria-pressed={on}
              >
                <PlatformIcon platform={a.platform} />
                <span className="flex-1">
                  <span className="block font-medium">{a.displayName}</span>
                  <span className="block text-xs text-zinc-500">
                    {PLATFORM_META[a.platform].name}
                    {a.platform === "youtube" && clip.kind === "short" && " Shorts"}
                  </span>
                </span>
                <span className={cx("flex size-5 items-center justify-center rounded border", on ? "border-brand-400 bg-brand-500" : "border-ink-600")}>
                  {on && <IconCheck className="size-3.5 text-white" />}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {tiktokChosen.map((a) => (
        <TikTokSettings
          key={a.id}
          account={a}
          draft={draftFor(a.id)}
          onChange={(d) => setTiktokDrafts((m) => ({ ...m, [a.id]: d }))}
          onInfo={(info) => setTiktokInfo((m) => ({ ...m, [a.id]: info }))}
        />
      ))}

      <Field label="Caption" hint={<span className={caption.length > limit ? "text-red-400" : undefined}>{caption.length} / {limit.toLocaleString()}</span>}>
        <textarea className={cx(inputClass, "min-h-28 resize-y")} value={caption} onChange={(e) => setCaption(e.target.value)} />
      </Field>

      <div className="flex flex-col gap-2 text-sm">
        <span className="font-medium text-zinc-200">When</span>
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-ink-850 p-1">
          {(["later", "now"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={cx("rounded-md py-1.5", mode === m ? "bg-ink-700 text-white" : "text-zinc-400 hover:text-zinc-200")}
            >
              {m === "later" ? "Schedule" : "Post now"}
            </button>
          ))}
        </div>
        {mode === "later" && (
          <>
            <input
              type="datetime-local"
              className={cx(inputClass, inPast && "border-red-500/60")}
              value={when}
              min={toLocalInputValue(new Date())}
              onChange={(e) => setWhen(e.target.value)}
            />
            <div className="flex flex-wrap gap-2">
              {suggestedTimes().map((s) => (
                <button
                  key={s.label}
                  type="button"
                  onClick={() => setWhen(toLocalInputValue(s.date))}
                  className="rounded-full border border-ink-600 px-3 py-1 text-xs text-zinc-300 hover:border-brand-400 hover:text-white"
                >
                  {s.label}
                </button>
              ))}
            </div>
            <p className="text-xs text-zinc-500">Times are in your time zone ({Intl.DateTimeFormat().resolvedOptions().timeZone}).</p>
          </>
        )}
      </div>

      {heldForApproval && (
        <Alert tone="info">
          {client!.name} approves clips before they post. This will be queued and go out once they approve it
          {clip.approvalStatus === "not_requested" ? " (send it for approval from the video page)" : ""}.
        </Alert>
      )}

      {error && <Alert><span className="whitespace-pre-line">{error}</span></Alert>}

      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button onClick={submit} loading={submitting} disabled={!chosen.length}>
          {mode === "now" ? `Post to ${chosen.length} account${chosen.length === 1 ? "" : "s"}` : "Schedule"}
        </Button>
      </div>
    </div>
  );
}
