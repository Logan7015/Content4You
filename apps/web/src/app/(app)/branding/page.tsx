"use client";
import { useEffect, useState } from "react";
import type { WhiteLabel } from "@c4y/shared";
import { PLAN_LIMITS } from "@c4y/shared";
import { api } from "@/lib/api";
import { copyText, uploadBrandAsset } from "@/lib/brandAssets";
import { errorMessage } from "@/lib/errors";
import { useMe } from "@/components/app/AppShell";
import { Alert, Badge, Button, ButtonLink, Card, Field, PageHeader, Spinner, Toggle, inputClass } from "@/components/ui";

/** White-label: the agency's own name, logo, colour and domain on the app and client review pages. */
export default function BrandingPage() {
  const me = useMe();
  const allowed = PLAN_LIMITS[me.workspace.plan].whiteLabel;
  const canManage = me.workspace.role !== "member";
  const [wl, setWl] = useState<WhiteLabel | null>(null);
  const [brandName, setBrandName] = useState("");
  const [accent, setAccent] = useState("");
  const [domain, setDomain] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [problems, setProblems] = useState<string[]>([]);

  function apply(next: WhiteLabel) {
    setWl(next);
    setBrandName(next.brandName ?? "");
    setAccent(next.accentColor ?? "");
    setDomain(next.customDomain ?? "");
  }

  useEffect(() => {
    if (!allowed) return;
    api.getWhiteLabel().then(apply).catch((e) => setError(errorMessage(e)));
  }, [allowed]);

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  const save = () =>
    run("save", async () => {
      apply(
        await api.updateWhiteLabel({
          body: { brandName: brandName.trim() || null, accentColor: accent.trim() || null },
        }),
      );
      setNotice("Saved. Reload the page to see your branding in the app.");
    });

  const uploadLogo = (file: File | undefined) =>
    file &&
    run("logo", async () => {
      const logoKey = await uploadBrandAsset(file, "logo");
      apply(await api.updateWhiteLabel({ body: { logoKey } }));
    });

  const saveDomain = () =>
    run("domain", async () => {
      setProblems([]);
      apply(await api.updateWhiteLabel({ body: { customDomain: domain.trim().toLowerCase() || null } }));
    });

  const verify = () =>
    run("verify", async () => {
      const { problems: p, ...next } = await api.verifyCustomDomain();
      apply(next);
      setProblems(p);
      if (p.length === 0) setNotice("Domain verified.");
    });

  if (!allowed) {
    return (
      <>
        <PageHeader title="White-label" description="Put your agency's name, logo and domain on everything your clients see." />
        <Card className="p-8 text-center">
          <p className="text-zinc-300">White-label is part of the Agency Pro plan.</p>
          <p className="mt-1 text-sm text-zinc-500">Your logo and colours on the app and client review pages, your own domain, and no Content4You branding.</p>
          <ButtonLink href="/settings#billing" className="mt-5">
            See plans
          </ButtonLink>
        </Card>
      </>
    );
  }

  if (!wl) {
    return (
      <div className="flex justify-center py-20 text-zinc-500">
        {error ? <Alert>{error}</Alert> : <Spinner />}
      </div>
    );
  }

  return (
    <>
      <PageHeader title="White-label" description="Your agency's look on the app, sign-in pages and client review links." />
      {error && <Alert onDismiss={() => setError(null)}>{error}</Alert>}
      {notice && (
        <Alert tone="info" onDismiss={() => setNotice(null)}>
          {notice}
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="flex flex-col gap-5 p-5">
          <h2 className="font-semibold">Brand</h2>
          <Field label="Logo" hint="PNG or SVG with a transparent background works best.">
            <div className="flex items-center gap-4">
              {wl.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={wl.logoUrl} alt="Logo" className="h-10 max-w-[10rem] rounded bg-white/5 object-contain p-1" />
              ) : (
                <span className="text-sm text-zinc-500">No logo yet</span>
              )}
              {canManage && (
                <label className="cursor-pointer text-sm text-brand-300 hover:underline">
                  {busy === "logo" ? "Uploading…" : wl.logoUrl ? "Replace" : "Upload"}
                  <input type="file" accept="image/png,image/svg+xml,image/jpeg,image/webp" className="hidden" onChange={(e) => uploadLogo(e.target.files?.[0])} />
                </label>
              )}
              {canManage && wl.logoKey && (
                <button type="button" className="text-sm text-zinc-500 hover:text-zinc-300" onClick={() => run("logo", async () => apply(await api.updateWhiteLabel({ body: { logoKey: null } })))}>
                  Remove
                </button>
              )}
            </div>
          </Field>
          <Field label="Brand name" hint="Shown when there's no logo, and in page titles.">
            <input className={inputClass} value={brandName} disabled={!canManage} onChange={(e) => setBrandName(e.target.value)} placeholder={me.workspace.name} />
          </Field>
          <Field label="Accent colour">
            <div className="flex items-center gap-3">
              <input
                type="color"
                value={/^#[0-9a-fA-F]{6}$/.test(accent) ? accent : "#6d5bff"}
                disabled={!canManage}
                onChange={(e) => setAccent(e.target.value)}
                className="h-10 w-12 cursor-pointer rounded border border-white/10 bg-transparent"
              />
              <input className={inputClass} value={accent} disabled={!canManage} onChange={(e) => setAccent(e.target.value)} placeholder="#6D5BFF" />
            </div>
          </Field>
          <Toggle
            checked={wl.hidePoweredBy}
            label='Hide "Powered by Content4You" on client pages'
            onChange={(v) => canManage && run("powered", async () => apply(await api.updateWhiteLabel({ body: { hidePoweredBy: v } })))}
          />
          {canManage && (
            <Button onClick={save} loading={busy === "save"} className="self-start">
              Save brand
            </Button>
          )}
        </Card>

        <Card className="flex flex-col gap-5 p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Custom domain</h2>
            {wl.customDomain && <Badge tone={wl.customDomainVerified ? "success" : "warning"}>{wl.customDomainVerified ? "Verified" : "Not verified"}</Badge>}
          </div>
          <p className="text-sm text-zinc-400">Use a subdomain you own, like clips.youragency.com, so clients sign in and review on your address.</p>
          <Field label="Domain">
            <div className="flex gap-2">
              <input className={inputClass} value={domain} disabled={!canManage} onChange={(e) => setDomain(e.target.value)} placeholder="clips.youragency.com" />
              {canManage && (
                <Button variant="secondary" onClick={saveDomain} loading={busy === "domain"}>
                  Save
                </Button>
              )}
            </div>
          </Field>

          {wl.dns && (
            <div className="flex flex-col gap-3 text-sm">
              <p className="text-zinc-300">Add these records at your DNS provider, then check them:</p>
              {[wl.dns.txt && { type: "TXT", ...wl.dns.txt }, wl.dns.cname && { type: "CNAME", ...wl.dns.cname }]
                .filter((r): r is { type: string; host: string; value: string } => Boolean(r))
                .map((r) => (
                  <div key={r.type} className="grid grid-cols-[4rem_1fr] gap-x-3 gap-y-1 rounded-lg bg-white/5 p-3 font-mono text-xs">
                    <span className="text-zinc-500">Type</span>
                    <span>{r.type}</span>
                    <span className="text-zinc-500">Host</span>
                    <button type="button" className="truncate text-left hover:text-white" onClick={() => copyText(r.host)} title="Copy">
                      {r.host}
                    </button>
                    <span className="text-zinc-500">Value</span>
                    <button type="button" className="truncate text-left hover:text-white" onClick={() => copyText(r.value)} title="Copy">
                      {r.value}
                    </button>
                  </div>
                ))}
              {problems.length > 0 && (
                <ul className="list-disc pl-5 text-amber-300">
                  {problems.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              )}
              {canManage && (
                <Button onClick={verify} loading={busy === "verify"} className="self-start">
                  Check DNS
                </Button>
              )}
              <p className="text-xs text-zinc-500">DNS changes can take up to an hour to show up.</p>
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
