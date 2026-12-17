"use client";
import { useState } from "react";
import { LOGO_POSITIONS, type BrandKit, type ClientBrand } from "@c4y/shared";
import { api } from "@/lib/api";
import { uploadBrandAsset } from "@/lib/brandAssets";
import { CAPTION_PRESETS, HIGHLIGHT_COLORS } from "@/lib/captions";
import { errorMessage } from "@/lib/errors";
import { Alert, Button, Field, Toggle, cx, inputClass } from "@/components/ui";

const POSITION_LABEL: Record<(typeof LOGO_POSITIONS)[number], string> = {
  "top-left": "Top left",
  "top-right": "Top right",
  "bottom-left": "Bottom left",
  "bottom-right": "Bottom right",
};

/** Edit a client's name, approval setting and brand kit (caption look, logo watermark, font, caption footer). */
export function BrandKitEditor({
  client,
  onSaved,
  onCancel,
}: {
  client: ClientBrand;
  onSaved: (c: ClientBrand) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(client.name);
  const [requireApproval, setRequireApproval] = useState(client.requireApproval);
  const [kit, setKit] = useState<BrandKit>(client.brandKit);
  const [logoPreview, setLogoPreview] = useState<string | null>(client.logoUrl);
  const [uploading, setUploading] = useState<"logo" | "font" | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const style = kit.captionStyle ?? { preset: "bold", position: "bottom" as const };
  const setStyle = (patch: Partial<NonNullable<BrandKit["captionStyle"]>>) =>
    setKit((k) => ({ ...k, captionStyle: { ...style, ...patch } }));

  async function upload(kind: "logo" | "font", file: File | undefined) {
    if (!file) return;
    setUploading(kind);
    setError(null);
    try {
      const key = await uploadBrandAsset(file, kind);
      if (kind === "logo") {
        setKit((k) => ({ ...k, logoKey: key }));
        setLogoPreview(URL.createObjectURL(file));
      } else {
        setKit((k) => ({ ...k, fontKey: key }));
        if (!style.fontFamily) setStyle({ fontFamily: file.name.replace(/\.(ttf|otf)$/i, "").replace(/[-_](Regular|Bold|Black|Medium)$/i, "") });
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setUploading(null);
    }
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const { client: saved } = await api.updateClient({
        params: { id: client.id },
        body: { name: name.trim(), requireApproval, brandKit: kit },
      });
      onSaved(saved);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-6 p-5">
      <Field label="Client name">
        <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} maxLength={100} />
      </Field>

      <div className="flex flex-col gap-1">
        <Toggle checked={requireApproval} onChange={setRequireApproval} label="Client approves clips before they post" />
        <p className="pl-14 text-xs text-zinc-500">Scheduled posts wait until the client approves the clip on their review page.</p>
      </div>

      <section className="flex flex-col gap-3">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-zinc-500">Captions</h3>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {CAPTION_PRESETS.filter((p) => p.id !== "boxed").map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setStyle({ preset: p.id })}
              className={cx(
                "rounded-lg border px-3 py-2 text-left text-sm",
                style.preset === p.id ? "border-brand-400 bg-brand-500/10" : "border-ink-600 hover:border-zinc-500",
              )}
            >
              <span className="block font-medium">{p.name}</span>
              <span className="block text-xs text-zinc-500">{p.description}</span>
            </button>
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Highlight colour">
            <div className="flex flex-wrap items-center gap-1.5">
              {HIGHLIGHT_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setStyle({ highlightColor: c })}
                  className={cx("size-7 rounded-full ring-2", style.highlightColor === c ? "ring-white" : "ring-transparent")}
                  style={{ background: c }}
                  aria-label={c}
                />
              ))}
              <input
                type="color"
                value={style.highlightColor ?? "#facc15"}
                onChange={(e) => setStyle({ highlightColor: e.target.value })}
                className="size-7 cursor-pointer rounded-full bg-transparent"
                aria-label="Custom highlight colour"
              />
            </div>
          </Field>
          <Field label="Text colour">
            <input
              type="color"
              value={style.primaryColor ?? "#ffffff"}
              onChange={(e) => setStyle({ primaryColor: e.target.value })}
              className="h-9 w-16 cursor-pointer rounded bg-transparent"
            />
          </Field>
          <Field label="Position">
            <select
              className={inputClass}
              value={style.position ?? "bottom"}
              onChange={(e) => setStyle({ position: e.target.value as "top" | "middle" | "bottom" })}
            >
              <option value="top">Top</option>
              <option value="middle">Middle</option>
              <option value="bottom">Bottom</option>
            </select>
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Brand font" hint={kit.fontKey ? "Font uploaded. The name below must match the font's family name." : "Upload a .ttf or .otf, or leave empty for Inter."}>
            <div className="flex items-center gap-2">
              <label className={cx(inputClass, "cursor-pointer text-zinc-400")}>
                {uploading === "font" ? "Uploading…" : kit.fontKey ? "Replace font file" : "Choose font file"}
                <input type="file" accept=".ttf,.otf" className="hidden" onChange={(e) => upload("font", e.target.files?.[0])} />
              </label>
              {kit.fontKey && (
                <Button size="sm" variant="ghost" onClick={() => setKit((k) => ({ ...k, fontKey: null }))}>
                  Remove
                </Button>
              )}
            </div>
          </Field>
          <Field label="Font family name">
            <input
              className={inputClass}
              placeholder="Inter"
              value={style.fontFamily ?? ""}
              onChange={(e) => setStyle({ fontFamily: e.target.value || undefined })}
            />
          </Field>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-zinc-500">Logo watermark</h3>
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex size-20 items-center justify-center overflow-hidden rounded-xl border border-ink-600 bg-[repeating-conic-gradient(#27272a_0%_25%,#18181b_0%_50%)] bg-[length:16px_16px]">
            {logoPreview && kit.logoKey ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logoPreview} alt="" className="max-h-full max-w-full object-contain" />
            ) : (
              <span className="text-xs text-zinc-500">No logo</span>
            )}
          </div>
          <div className="flex flex-col gap-2">
            <label className={cx(inputClass, "cursor-pointer text-zinc-400")}>
              {uploading === "logo" ? "Uploading…" : kit.logoKey ? "Replace logo" : "Upload logo (PNG with transparency works best)"}
              <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => upload("logo", e.target.files?.[0])} />
            </label>
            {kit.logoKey && (
              <Button size="sm" variant="ghost" className="self-start" onClick={() => setKit((k) => ({ ...k, logoKey: null }))}>
                Remove logo
              </Button>
            )}
          </div>
        </div>
        {kit.logoKey && (
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Corner">
              <select
                className={inputClass}
                value={kit.logoPosition}
                onChange={(e) => setKit((k) => ({ ...k, logoPosition: e.target.value as BrandKit["logoPosition"] }))}
              >
                {LOGO_POSITIONS.map((p) => (
                  <option key={p} value={p}>
                    {POSITION_LABEL[p]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={`Size: ${Math.round(kit.logoScale * 100)}% of width`}>
              <input
                type="range"
                min={5}
                max={40}
                value={Math.round(kit.logoScale * 100)}
                onChange={(e) => setKit((k) => ({ ...k, logoScale: Number(e.target.value) / 100 }))}
              />
            </Field>
            <Field label={`Opacity: ${Math.round(kit.logoOpacity * 100)}%`}>
              <input
                type="range"
                min={10}
                max={100}
                value={Math.round(kit.logoOpacity * 100)}
                onChange={(e) => setKit((k) => ({ ...k, logoOpacity: Number(e.target.value) / 100 }))}
              />
            </Field>
            <div className="flex flex-col gap-2 sm:col-span-3">
              <Toggle checked={kit.watermarkShorts} onChange={(v) => setKit((k) => ({ ...k, watermarkShorts: v }))} label="On shorts" />
              <Toggle checked={kit.watermarkLong} onChange={(v) => setKit((k) => ({ ...k, watermarkLong: v }))} label="On YouTube edits" />
            </div>
          </div>
        )}
      </section>

      <Field label="Add to every post caption" hint="Hashtags, a link or a call to action. You can still edit it on each post.">
        <textarea
          className={cx(inputClass, "min-h-20 resize-y")}
          maxLength={1000}
          value={kit.captionFooter ?? ""}
          onChange={(e) => setKit((k) => ({ ...k, captionFooter: e.target.value || null }))}
          placeholder="#yourbrand · Book a call: yourbrand.com"
        />
      </Field>

      <p className="text-xs text-zinc-500">The brand kit applies to new uploads. Re-render an existing clip from its editor to update it.</p>

      {error && <Alert>{error}</Alert>}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button onClick={save} loading={saving} disabled={!name.trim() || !!uploading}>
          Save
        </Button>
      </div>
    </div>
  );
}
