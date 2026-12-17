"use client";
import { useEffect, useState } from "react";
import type { Branding } from "@c4y/shared";
import { api } from "@/lib/api";
import { Logo } from "@/components/Logo";

/** On an agency's custom domain, shows their logo or name instead of Content4You. */
export function useHostBranding(): Branding | null {
  const [branding, setBranding] = useState<Branding | null>(null);
  useEffect(() => {
    api
      .getPublicBranding({ params: { host: window.location.host } })
      .then((r) => setBranding(r.branding))
      .catch(() => undefined);
  }, []);
  return branding;
}

export function BrandMark({ branding, href = "/" }: { branding: Branding | null; href?: string }) {
  if (branding?.logoUrl)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={branding.logoUrl} alt={branding.brandName ?? "Logo"} className="h-9 max-w-[12rem] object-contain" />;
  if (branding?.brandName) return <span className="text-lg font-semibold tracking-tight">{branding.brandName}</span>;
  return <Logo href={href} />;
}

export function BrandedLogo() {
  return <BrandMark branding={useHostBranding()} />;
}
