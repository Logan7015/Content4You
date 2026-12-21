"use client";
import { useEffect, useState } from "react";
import type { BusinessProfile } from "@c4y/shared";
import { api } from "@/lib/api";
import { uploadBrandAsset } from "@/lib/brandAssets";
import { errorMessage } from "@/lib/errors";
import { useClients, useMe } from "@/components/app/AppShell";
import { BusinessPicker } from "@/components/app/BusinessPicker";
import { Alert, Button, ButtonLink, Card, Field, PageHeader, Spinner, inputClass } from "@/components/ui";

type TextKey = Exclude<keyof BusinessProfile, "primaryColor" | "secondaryColor" | "logoKey">;

const FIELDS: { key: TextKey; label: string; placeholder: string; hint?: string; multiline?: boolean; max: number }[] = [
  { key: "businessName", label: "Business name", placeholder: "BeanCo Coffee Roasters", max: 120 },
  { key: "industry", label: "Industry", placeholder: "Specialty coffee roaster", max: 120 },
  {
    key: "description",
    label: "What does the business do?",
    placeholder: "We roast small-batch coffee in Johannesburg and deliver fresh beans to homes and offices every week.",
    hint: "What you sell and what makes you different. The more specific, the better the ads.",
    multiline: true,
    max: 2000,
  },
  {
    key: "audience",
    label: "Who are your customers?",
    placeholder: "Busy professionals and home-office workers, 25-45, who care about good coffee",
    multiline: true,
    max: 1000,
  },
  {
    key: "offers",
    label: "Products, services or offers to promote",
    placeholder: "Weekly bean subscription\nOffice coffee plans\nFree delivery over R400",
    hint: "One per line. Each ad idea picks from these. Only list offers you actually run.",
    multiline: true,
    max: 2000,
  },
  { key: "location", label: "Location", placeholder: "Johannesburg, South Africa", max: 200 },
  { key: "website", label: "Website or booking link", placeholder: "beanco.co.za", max: 300 },
  { key: "tone", label: "Tone of voice", placeholder: "Warm, confident, a little playful", max: 300 },
  { key: "callToAction", label: "Main call to action", placeholder: "Order your first bag", hint: "Button text on the ads. Keep it short.", max: 80 },
  {
    key: "notes",
    label: "Rules for the ads",
    placeholder: "Never mention prices. Always say 'locally roasted'.",
    hint: "Anything to always say or never say.",
    multiline: true,
    max: 2000,
  },
];

export default function BusinessProfilePage() {
  const me = useMe();
  const { activeClientId, byId, reload } = useClients();
  const client = byId(activeClientId);
  const canEdit = me.workspace.role !== "member";

  const [profile, setProfile] = useState<BusinessProfile>({});
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setSaved(false);
    setError(null);
    if (client) {
      setProfile(client.businessProfile ?? { businessName: client.name });
      setLogoUrl(client.logoUrl);
      setLoading(false);
      return;
    }
    setLoading(true);
    api
      .getBusinessProfile()
      .then((r) => {
        if (cancelled) return;
        setProfile(r.profile ?? { businessName: me.workspace.name });
        setLogoUrl(r.logoUrl);
      })
      .catch((e) => !cancelled && setError(errorMessage(e)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
    // Reload only when switching between businesses.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client?.id]);

  const set = (patch: Partial<BusinessProfile>) => {
    setSaved(false);
    setProfile((p) => ({ ...p, ...patch }));
  };

  async function uploadLogo(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const key = await uploadBrandAsset(file, "logo");
      set({ logoKey: key });
      setLogoUrl(URL.createObjectURL(file));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setUploading(false);
    }
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const clean = cleanProfile(profile);
      if (client) {
        await api.updateClient({ params: { id: client.id }, body: { businessProfile: clean } });
        await reload();
      } else {
        await api.updateBusinessProfile({ body: { profile: clean } });
      }
      setSaved(true);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  const ready = !!(profile.businessName?.trim() || profile.description?.trim());

  return (
    <>
      <PageHeader
        title="Business profile"
        description="Tell us about the business once. We use it to write image ads and to make clip titles and captions sound like the brand."
        actions={<BusinessPicker />}
      />

      {error && <Alert onDismiss={() => setError(null)}>{error}</Alert>}
      {saved && (
        <Alert tone="info" onDismiss={() => setSaved(false)}>
          Saved.{" "}
          <ButtonLink href="/ads" size="sm" className="ml-2">
            Make image ads
          </ButtonLink>
        </Alert>
      )}

      {loading ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : (
        <form
          className="grid gap-6 lg:grid-cols-[1fr_320px]"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <Card className="flex flex-col gap-5 p-5">
            {FIELDS.map((f) => (
              <Field key={f.key} label={f.label} hint={f.hint}>
                {f.multiline ? (
                  <textarea
                    className={inputClass}
                    rows={f.key === "description" || f.key === "offers" ? 4 : 2}
                    value={profile[f.key] ?? ""}
                    placeholder={f.placeholder}
                    maxLength={f.max}
                    disabled={!canEdit}
                    onChange={(e) => set({ [f.key]: e.target.value })}
                  />
                ) : (
                  <input
                    className={inputClass}
                    value={profile[f.key] ?? ""}
                    placeholder={f.placeholder}
                    maxLength={f.max}
                    disabled={!canEdit}
                    onChange={(e) => set({ [f.key]: e.target.value })}
                  />
                )}
              </Field>
            ))}
          </Card>

          <div className="flex flex-col gap-4">
            <Card className="flex flex-col gap-4 p-5">
              <p className="font-medium">Brand colours</p>
              <ColorField label="Main colour (buttons)" value={profile.primaryColor} disabled={!canEdit} onChange={(v) => set({ primaryColor: v })} />
              <ColorField label="Second colour (backgrounds)" value={profile.secondaryColor} disabled={!canEdit} onChange={(v) => set({ secondaryColor: v })} />
            </Card>

            <Card className="flex flex-col gap-3 p-5">
              <p className="font-medium">Logo</p>
              <div className="flex h-20 items-center justify-center rounded-xl bg-ink-800 p-2">
                {logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={logoUrl} alt="" className="max-h-full max-w-full object-contain" />
                ) : (
                  <span className="text-xs text-zinc-500">No logo yet</span>
                )}
              </div>
              {client && !profile.logoKey && client.brandKit.logoKey ? (
                <p className="text-xs text-zinc-500">Using the logo from {client.name}&apos;s brand kit.</p>
              ) : null}
              {canEdit && (
                <label className="cursor-pointer text-sm text-brand-300 hover:text-brand-400">
                  {uploading ? "Uploading…" : logoUrl ? "Replace logo" : "Upload logo"}
                  <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => uploadLogo(e.target.files?.[0])} />
                </label>
              )}
              <p className="text-xs text-zinc-500">PNG with a transparent background looks best. It goes in the top corner of each ad.</p>
            </Card>

            {canEdit ? (
              <Button type="submit" loading={saving} disabled={!ready || uploading}>
                Save profile
              </Button>
            ) : (
              <p className="text-sm text-zinc-400">Only workspace owners and admins can edit the profile.</p>
            )}
            {!ready && canEdit && <p className="text-xs text-zinc-500">Add at least the business name or what it does.</p>}
          </div>
        </form>
      )}
    </>
  );
}

function ColorField({ label, value, onChange, disabled }: { label: string; value?: string; onChange: (v: string | undefined) => void; disabled?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 text-sm">
      <span className="text-zinc-300">{label}</span>
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={value ?? "#6D5BFF"}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          className="size-9 cursor-pointer rounded-lg border border-ink-600 bg-transparent"
          aria-label={label}
        />
        {value && !disabled && (
          <button type="button" className="text-xs text-zinc-500 hover:text-zinc-300" onClick={() => onChange(undefined)}>
            Clear
          </button>
        )}
      </div>
    </div>
  );
}

/** Drops empty strings so cleared fields don't fail validation or reach the AI as blanks. */
function cleanProfile(p: BusinessProfile): BusinessProfile {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(p)) {
    if (typeof v === "string" ? v.trim() : v) out[k] = typeof v === "string" ? v.trim() : v;
  }
  return out as BusinessProfile;
}
