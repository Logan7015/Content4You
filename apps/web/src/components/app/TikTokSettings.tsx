"use client";
import { useEffect, useState } from "react";
import type { SocialAccount, TikTokCreatorInfo } from "@c4y/shared";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/errors";
import { PRIVACY_LABEL, commercialLabel, type TikTokDraft } from "@/lib/tiktok";
import { PlatformIcon } from "@/components/PlatformIcon";
import { Spinner, Toggle, cx, inputClass } from "@/components/ui";

/**
 * TikTok's Direct Post rules: show who is posting, let the user pick privacy
 * (no default) and interactions, and disclose commercial content.
 */
export function TikTokSettings({
  account,
  draft,
  onChange,
  onInfo,
}: {
  account: SocialAccount;
  draft: TikTokDraft;
  onChange: (d: TikTokDraft) => void;
  onInfo: (info: TikTokCreatorInfo | null) => void;
}) {
  const [info, setInfo] = useState<TikTokCreatorInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getTikTokCreatorInfo({ params: { id: account.id } })
      .then((i) => {
        setInfo(i);
        onInfo(i);
      })
      .catch((e) => {
        setError(errorMessage(e));
        onInfo(null);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account.id]);

  const set = (patch: Partial<TikTokDraft>) => onChange({ ...draft, ...patch });
  const branded = draft.commercial && draft.isBrandedContent;
  const label = commercialLabel(draft);

  return (
    <div className="flex flex-col gap-4 rounded-xl border border-ink-700 p-4 text-sm">
      <div className="flex items-center gap-3">
        {info?.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={info.avatarUrl} alt="" className="size-8 rounded-full" />
        ) : (
          <PlatformIcon platform="tiktok" className="size-8 text-[11px]" />
        )}
        <div className="min-w-0">
          <p className="font-medium">TikTok settings</p>
          <p className="truncate text-xs text-zinc-500">
            Posting as {info ? `${info.nickname} (@${info.username})` : account.displayName}
          </p>
        </div>
      </div>

      {error ? (
        <p className="text-red-400">Couldn&apos;t load this TikTok account&apos;s settings: {error}</p>
      ) : !info ? (
        <div className="flex items-center gap-2 text-zinc-500">
          <Spinner className="size-4" /> Checking account settings…
        </div>
      ) : (
        <>
          <label className="flex flex-col gap-1.5">
            <span className="font-medium text-zinc-200">Who can see this video</span>
            <select
              className={cx(inputClass, !draft.privacyLevel && "text-zinc-500")}
              value={draft.privacyLevel ?? ""}
              onChange={(e) => set({ privacyLevel: (e.target.value || null) as TikTokDraft["privacyLevel"] })}
            >
              <option value="" disabled>
                Choose…
              </option>
              {info.privacyLevelOptions.map((p) => (
                <option key={p} value={p} disabled={p === "SELF_ONLY" && branded}>
                  {PRIVACY_LABEL[p]}
                  {p === "SELF_ONLY" && branded ? " (not allowed for branded content)" : ""}
                </option>
              ))}
            </select>
          </label>

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1.5 font-medium text-zinc-200">Allow users to</legend>
            <div className="flex flex-wrap gap-4">
              {(
                [
                  ["allowComments", "Comment", info.commentDisabled],
                  ["allowDuet", "Duet", info.duetDisabled],
                  ["allowStitch", "Stitch", info.stitchDisabled],
                ] as const
              ).map(([key, text, disabled]) => (
                <label key={key} className={cx("flex items-center gap-2", disabled && "opacity-50")} title={disabled ? "Turned off in your TikTok settings" : undefined}>
                  <input
                    type="checkbox"
                    className="size-4 accent-brand-500"
                    checked={!disabled && draft[key]}
                    disabled={disabled}
                    onChange={(e) => set({ [key]: e.target.checked })}
                  />
                  {text}
                </label>
              ))}
            </div>
          </fieldset>

          <div className="flex flex-col gap-3 border-t border-ink-700 pt-4">
            <Toggle
              checked={draft.commercial}
              onChange={(v) => set({ commercial: v, ...(!v && { isYourBrand: false, isBrandedContent: false }) })}
              label="Disclose commercial content"
            />
            <p className="-mt-1 text-xs text-zinc-500">Turn on if this video promotes yourself, a third party, or both.</p>
            {draft.commercial && (
              <div className="flex flex-col gap-2 pl-1">
                <label className="flex items-start gap-2">
                  <input type="checkbox" className="mt-0.5 size-4 accent-brand-500" checked={draft.isYourBrand} onChange={(e) => set({ isYourBrand: e.target.checked })} />
                  <span>
                    <span className="block font-medium text-zinc-200">Your brand</span>
                    <span className="block text-xs text-zinc-500">You&apos;re promoting yourself or your own business.</span>
                  </span>
                </label>
                <label className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    className="mt-0.5 size-4 accent-brand-500"
                    checked={draft.isBrandedContent}
                    onChange={(e) =>
                      set({ isBrandedContent: e.target.checked, ...(e.target.checked && draft.privacyLevel === "SELF_ONLY" && { privacyLevel: null }) })
                    }
                  />
                  <span>
                    <span className="block font-medium text-zinc-200">Branded content</span>
                    <span className="block text-xs text-zinc-500">You&apos;re promoting another brand or a third party.</span>
                  </span>
                </label>
                {label && (
                  <p className="rounded-lg bg-ink-850 px-3 py-2 text-xs text-zinc-300">
                    Your video will be labeled “{label}”.
                  </p>
                )}
              </div>
            )}
          </div>

          <p className="text-xs text-zinc-500">
            By posting, you agree to TikTok&apos;s{" "}
            <a href="https://www.tiktok.com/legal/page/global/music-usage-confirmation/en" target="_blank" rel="noreferrer" className="underline hover:text-zinc-300">
              Music Usage Confirmation
            </a>
            {branded && (
              <>
                {" "}and{" "}
                <a href="https://www.tiktok.com/legal/page/global/bc-policy/en" target="_blank" rel="noreferrer" className="underline hover:text-zinc-300">
                  Branded Content Policy
                </a>
              </>
            )}
            . TikTok may take a few minutes to process the video after it&apos;s posted.
          </p>
        </>
      )}
    </div>
  );
}
