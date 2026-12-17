"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { ResponseOf } from "@c4y/shared";
import { api, ApiError } from "@/lib/api";
import { signOut } from "@/lib/auth-client";
import { Logo } from "@/components/Logo";
import { IconCalendar, IconLogout, IconMenu, IconSettings, IconVideo } from "@/components/icons";
import { Spinner, cx } from "@/components/ui";

type Me = ResponseOf<"me">;
const MeContext = createContext<Me | null>(null);

/** Signed-in user and workspace. Only usable inside the app shell. */
export function useMe(): Me {
  const me = useContext(MeContext);
  if (!me) throw new Error("useMe must be used inside <AppShell>");
  return me;
}

const NAV = [
  { href: "/dashboard", label: "Videos", icon: IconVideo, match: ["/dashboard", "/videos"] },
  { href: "/schedule", label: "Schedule", icon: IconCalendar, match: ["/schedule"] },
  { href: "/settings", label: "Settings", icon: IconSettings, match: ["/settings"] },
];

export function AppShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    api
      .me()
      .then(setMe)
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
        else setError((e as Error).message);
      });
    // Only on first load; pathname changes are client navigations inside the app.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => setMenuOpen(false), [pathname]);

  if (error)
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="font-medium">We couldn&apos;t reach Content4You.</p>
        <p className="text-sm text-zinc-400">{error}</p>
        <button onClick={() => location.reload()} className="text-sm text-brand-300 underline">
          Try again
        </button>
      </div>
    );
  if (!me)
    return (
      <div className="flex min-h-screen items-center justify-center text-zinc-500">
        <Spinner className="size-6" />
      </div>
    );

  const initials = (me.user.name || me.user.email).slice(0, 2).toUpperCase();
  const nav = (
    <nav className="flex flex-col gap-1">
      {NAV.map(({ href, label, icon: Icon, match }) => {
        const active = match.some((m) => pathname.startsWith(m));
        return (
          <Link
            key={href}
            href={href}
            className={cx(
              "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
              active ? "bg-ink-800 text-white" : "text-zinc-400 hover:bg-ink-850 hover:text-zinc-100",
            )}
          >
            <Icon className={cx("size-5", active && "text-brand-400")} />
            {label}
          </Link>
        );
      })}
    </nav>
  );

  const footer = (
    <div className="flex flex-col gap-3 border-t border-ink-700 pt-4">
      {me.workspace.plan === "free" && (
        <Link href="/settings#billing" className="rounded-xl bg-gradient-to-br from-brand-600/30 to-accent-400/20 p-3 text-xs ring-1 ring-brand-500/30">
          <p className="font-semibold text-white">You&apos;re on the free plan</p>
          <p className="mt-0.5 text-zinc-300">Upgrade to auto-post and get more upload hours.</p>
        </Link>
      )}
      <div className="flex items-center gap-3">
        <span className="flex size-8 items-center justify-center rounded-full bg-ink-700 text-xs font-semibold">{initials}</span>
        <div className="min-w-0 flex-1 text-sm">
          <p className="truncate font-medium">{me.workspace.name}</p>
          <p className="truncate text-xs text-zinc-500">{me.user.email}</p>
        </div>
        <button
          onClick={() => signOut().then(() => router.push("/"))}
          className="rounded-md p-1.5 text-zinc-400 hover:bg-ink-800 hover:text-white"
          title="Sign out"
          aria-label="Sign out"
        >
          <IconLogout className="size-4" />
        </button>
      </div>
    </div>
  );

  return (
    <MeContext.Provider value={me}>
      <div className="min-h-screen lg:pl-64">
        {/* Desktop sidebar */}
        <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col justify-between border-r border-ink-700 bg-ink-900/60 p-4 lg:flex">
          <div className="flex flex-col gap-8">
            <div className="px-2 pt-1">
              <Logo href="/dashboard" />
            </div>
            {nav}
          </div>
          {footer}
        </aside>

        {/* Mobile top bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-ink-700 bg-ink-950/90 px-4 py-3 backdrop-blur lg:hidden">
          <Logo href="/dashboard" />
          <button onClick={() => setMenuOpen((o) => !o)} className="rounded-md p-2 hover:bg-ink-800" aria-label="Menu" aria-expanded={menuOpen}>
            <IconMenu />
          </button>
        </header>
        {menuOpen && (
          <div className="sticky top-[57px] z-20 flex flex-col gap-4 border-b border-ink-700 bg-ink-900 p-4 lg:hidden">
            {nav}
            {footer}
          </div>
        )}

        <main className="mx-auto max-w-6xl px-4 py-8 sm:px-8 lg:py-10">{children}</main>
      </div>
    </MeContext.Provider>
  );
}
