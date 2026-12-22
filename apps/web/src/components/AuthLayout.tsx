"use client";
import type { ReactNode } from "react";
import { BrandedLogo } from "@/components/BrandedLogo";
import { IconCheck } from "@/components/icons";

const PERKS = [
  "Image ads written and designed for your business",
  "Long videos cut into captioned vertical clips",
  "Schedule to YouTube, TikTok and Instagram",
];

/** Two-column frame shared by sign in, sign up and password reset. */
export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden flex-col justify-between overflow-hidden border-r border-ink-800 bg-ink-900 p-10 lg:flex">
        <div className="glow pointer-events-none absolute inset-0" />
        <div className="relative">
          <BrandedLogo />
        </div>
        <div className="relative max-w-md">
          <h2 className="text-3xl font-bold tracking-tight">
            Content, <span className="text-gradient">done for you.</span>
          </h2>
          <ul className="mt-8 flex flex-col gap-4">
            {PERKS.map((p) => (
              <li key={p} className="flex items-center gap-3 text-zinc-300">
                <span className="flex size-6 items-center justify-center rounded-full bg-brand-500/20 text-brand-300">
                  <IconCheck className="size-3.5" />
                </span>
                {p}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-sm text-zinc-500">© {new Date().getFullYear()} Content4You</p>
      </div>

      <main className="flex flex-col justify-center px-6 py-12">
        <div className="mx-auto w-full max-w-sm">
          <div className="mb-10 lg:hidden">
            <BrandedLogo />
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
