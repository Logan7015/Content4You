"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AD_FORMATS, AD_FORMAT_SIZES, hasPlan, type Ad, type AdFormat, type BusinessProfile, type Usage } from "@c4y/shared";
import { api, ApiError } from "@/lib/api";
import { copyText } from "@/lib/brandAssets";
import { errorMessage } from "@/lib/errors";
import { usePolling } from "@/lib/usePolling";
import { useClients, useMe } from "@/components/app/AppShell";
import { BusinessPicker } from "@/components/app/BusinessPicker";
import { IconDownload, IconImage, IconSparkles, IconTrash } from "@/components/icons";
import { Alert, Badge, Button, ButtonLink, Card, EmptyState, Field, PageHeader, Spinner, cx, inputClass } from "@/components/ui";

const ASPECT: Record<AdFormat, string> = { square: "aspect-square", portrait: "aspect-[4/5]", story: "aspect-[9/16]" };

export default function AdsPage() {
  const me = useMe();
  const { activeClientId, byId } = useClients();
  const client = byId(activeClientId);

  const [ads, setAds] = useState<Ad[] | null>(null);
  const [ownProfile, setOwnProfile] = useState<BusinessProfile | null | undefined>(undefined);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [count, setCount] = useState(3);
  const [formats, setFormats] = useState<AdFormat[]>(["square", "story"]);
  const [brief, setBrief] = useState("");
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [upgrade, setUpgrade] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await api.listAds();
      setAds(r.ads);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);
  const refreshUsage = () => api.getUsage().then(setUsage).catch(() => undefined);

  useEffect(() => {
    void refreshUsage();
    api
      .getBusinessProfile()
      .then((r) => setOwnProfile(r.profile))
      .catch(() => setOwnProfile(null));
  }, []);

  const working = !!ads?.some((a) => a.status === "pending" || a.status === "rendering");
  usePolling(load, working ? 3000 : 60_000);

  const profile = client ? (client.businessProfile ?? null) : ownProfile;
  const hasProfile = !!(profile && (profile.businessName || profile.description || profile.offers));
  const forName = client?.name ?? me.workspace.name;

  const mine = useMemo(() => (ads ?? []).filter((a) => (a.clientId ?? null) === (client?.id ?? null)), [ads, client?.id]);
  /** Batches newest first; within a batch, one row per idea with its formats side by side. */
  const batches = useMemo(() => {
    const map = new Map<string, Ad[]>();
    for (const a of mine) map.set(a.batchId, [...(map.get(a.batchId) ?? []), a]);
    return [...map.values()].map((rows) => {
      const ideas = new Map<number, Ad[]>();
      for (const a of rows) ideas.set(a.conceptIndex, [...(ideas.get(a.conceptIndex) ?? []), a]);
      return { id: rows[0]!.batchId, createdAt: rows[0]!.createdAt, ideas: [...ideas.entries()].sort(([x], [y]) => x - y).map(([, v]) => v) };
    });
  }, [mine]);

  const toggleFormat = (f: AdFormat) =>
    setFormats((cur) => (cur.includes(f) ? (cur.length > 1 ? cur.filter((x) => x !== f) : cur) : AD_FORMATS.filter((x) => x === f || cur.includes(x))));

  async function generate() {
    setGenerating(true);
    setError(null);
    setUpgrade(false);
    try {
      const { ads: fresh } = await api.generateAds({
        body: { clientId: client?.id, count, formats, brief: brief.trim() || undefined },
      });
      setAds((cur) => [...fresh, ...(cur ?? [])]);
      setNotice(`Making ${fresh.length} ad${fresh.length === 1 ? "" : "s"}. This takes about a minute.`);
      void refreshUsage();
    } catch (e) {
      if (e instanceof ApiError && e.code === "plan_limit") setUpgrade(true);
      setError(errorMessage(e));
    } finally {
      setGenerating(false);
    }
  }

  async function remove(ad: Ad) {
    if (!confirm("Delete this ad?")) return;
    try {
      await api.deleteAd({ params: { id: ad.id } });
      setAds((cur) => cur?.filter((a) => a.id !== ad.id) ?? null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  async function download(ad: Ad) {
    try {
      const { url } = await api.getAdDownload({ params: { id: ad.id } });
      window.location.href = url;
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  const images = count * formats.length;
  const left = usage?.adsAllowed !== undefined ? Math.max(0, usage.adsAllowed - (usage.adsUsed ?? 0)) : null;

  return (
    <>
      <PageHeader
        title="Image ads"
        description="Ready-to-post image ads written from the business profile, with the headline, button and logo already on them."
        actions={<BusinessPicker />}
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

      {profile === undefined ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : !hasProfile ? (
        <EmptyState icon={<IconImage className="size-8" />} title={`Tell us about ${forName} first`}>
          <p>Ads are written from the business profile: what the business sells, who to, and how it sounds.</p>
          <ButtonLink href="/business" className="mt-4">
            Fill in the business profile
          </ButtonLink>
        </EmptyState>
      ) : !hasPlan(me.workspace.plan) ? null : (
        <Card className="mb-8 flex flex-col gap-5 p-5">
          <div className="grid gap-5 md:grid-cols-[1fr_auto]">
            <Field label="Focus for this batch (optional)" hint="e.g. a sale, a new product, a season or an event. Leave empty to let us pick the best angles.">
              <input className={inputClass} value={brief} onChange={(e) => setBrief(e.target.value)} maxLength={500} placeholder="Festive season: gift subscriptions" />
            </Field>
            <Field label="Ad ideas">
              <select className={inputClass} value={count} onChange={(e) => setCount(Number(e.target.value))}>
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="mr-1 text-zinc-300">Sizes</span>
            {AD_FORMATS.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => toggleFormat(f)}
                aria-pressed={formats.includes(f)}
                className={cx(
                  "rounded-full px-3 py-1 ring-1 ring-inset",
                  formats.includes(f) ? "bg-brand-500/15 text-brand-300 ring-brand-500/40" : "text-zinc-400 ring-ink-600 hover:text-zinc-200",
                )}
              >
                {AD_FORMAT_SIZES[f].label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-zinc-500">
              {images} image{images === 1 ? "" : "s"} for {forName}
              {left !== null && ` · ${left} of ${usage!.adsAllowed} left this month`}
              {left !== null && left < images && ". Pick fewer ideas or sizes, or upgrade for more."}
            </p>
            <Button onClick={generate} loading={generating} disabled={left !== null && left < images}>
              <IconSparkles className="size-4" /> Generate ads
            </Button>
          </div>
        </Card>
      )}

      {ads === null ? null : batches.length === 0 ? (
        hasProfile && (
          <EmptyState icon={<IconImage className="size-8" />} title="No ads yet">
            {hasPlan(me.workspace.plan) ? "Pick how many ideas and which sizes, then Generate." : "Your ads will show up here once you choose a plan."}
          </EmptyState>
        )
      ) : (
        <div className="flex flex-col gap-10">
          {batches.map((b) => (
            <section key={b.id} className="flex flex-col gap-4">
              <p className="text-xs uppercase tracking-wide text-zinc-500">{new Date(b.createdAt).toLocaleString()}</p>
              {b.ideas.map((idea) => (
                <IdeaRow key={idea[0]!.id} ads={idea} onDelete={remove} onDownload={download} onCopied={() => setNotice("Caption copied.")} />
              ))}
            </section>
          ))}
        </div>
      )}
    </>
  );
}

function IdeaRow({ ads, onDelete, onDownload, onCopied }: { ads: Ad[]; onDelete: (a: Ad) => void; onDownload: (a: Ad) => void; onCopied: () => void }) {
  ads = [...ads].sort((x, y) => AD_FORMATS.indexOf(x.format) - AD_FORMATS.indexOf(y.format));
  const first = ads.find((a) => a.headline) ?? ads[0]!;
  return (
    <Card className="flex flex-col gap-4 p-4 lg:flex-row">
      <div className="flex flex-1 flex-wrap items-start gap-3">
        {ads.map((a) => (
          <div key={a.id} className={cx("relative w-40 overflow-hidden rounded-xl bg-ink-800 sm:w-48", ASPECT[a.format])}>
            {a.status === "ready" && a.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={a.imageUrl} alt={a.headline ?? "Ad"} className="size-full object-cover" />
            ) : a.status === "failed" ? (
              <div className="flex size-full items-center justify-center p-3 text-center text-xs text-red-300">{a.error ?? "Failed"}</div>
            ) : (
              <div className="flex size-full flex-col items-center justify-center gap-2 text-xs text-zinc-500">
                <Spinner />
                {a.status === "rendering" ? "Making the image…" : "Writing the ad…"}
              </div>
            )}
            <div className="absolute inset-x-0 top-0 flex items-center justify-between gap-1 bg-gradient-to-b from-black/70 to-transparent p-2">
              <Badge>{AD_FORMAT_SIZES[a.format].label}</Badge>
              <div className="flex gap-1">
                {a.status === "ready" && (
                  <button onClick={() => onDownload(a)} className="rounded-md p-1 text-zinc-200 hover:bg-white/10" aria-label="Download">
                    <IconDownload className="size-4" />
                  </button>
                )}
                <button onClick={() => onDelete(a)} className="rounded-md p-1 text-zinc-200 hover:bg-white/10" aria-label="Delete">
                  <IconTrash className="size-4" />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-2 text-sm lg:w-80">
        {first.headline ? (
          <>
            <p className="font-semibold">{first.headline}</p>
            {first.caption && <p className="whitespace-pre-line text-zinc-400">{first.caption}</p>}
            {first.caption && (
              <Button
                size="sm"
                variant="secondary"
                className="self-start"
                onClick={async () => {
                  await copyText(first.caption!);
                  onCopied();
                }}
              >
                Copy caption
              </Button>
            )}
          </>
        ) : (
          <p className="text-zinc-500">Writing the copy…</p>
        )}
      </div>
    </Card>
  );
}
