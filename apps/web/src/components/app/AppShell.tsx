"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { hasPlan, type ClientBrand, type ResponseOf } from "@c4y/shared";
import { api, ApiError } from "@/lib/api";
import { signOut } from "@/lib/auth-client";
import { Logo } from "@/components/Logo";
import {
  IconBadgeCheck,
  IconBriefcase,
  IconCalendar,
  IconImage,
  IconLogout,
  IconMenu,
  IconPalette,
  IconSettings,
  IconStore,
  IconUsers,
  IconVideo,
} from "@/components/icons";
import { ButtonLink, Spinner, cx } from "@/components/ui";

type Me = ResponseOf<"me">;
const MeContext = createContext<Me | null>(null);

/** Signed-in user and workspace. Only usable inside the app shell. */
export function useMe(): Me {
  const me = useContext(MeContext);
  if (!me) throw new Error("useMe must be used inside <AppShell>");
  return me;
}

interface ClientsState {
  clients: ClientBrand[];
  /** Clients that aren't archived. */
  active: ClientBrand[];
  /** Client the app is filtered to, or null for all. Remembered per workspace in this browser. */
  activeClientId: string | null;
  setActiveClientId: (id: string | null) => void;
  reload: () => Promise<void>;
  byId: (id: string | null | undefined) => ClientBrand | undefined;
}
const ClientsContext = createContext<ClientsState | null>(null);

/** The workspace's agency clients and the client the app is filtered to. */
export function useClients(): ClientsState {
  const c = useContext(ClientsContext);
  if (!c) throw new Error("useClients must be used inside <AppShell>");
  return c;
}

const NAV = [
  { href: "/dashboard", label: "Videos", icon: IconVideo, match: ["/dashboard", "/videos"] },
  { href: "/ads", label: "Image ads", icon: IconImage, match: ["/ads"] },
  { href: "/business", label: "Business profile", icon: IconStore, match: ["/business"] },
  { href: "/approvals", label: "Approvals", icon: IconBadgeCheck, match: ["/approvals"] },
  { href: "/schedule", label: "Schedule", icon: IconCalendar, match: ["/schedule"] },
  { href: "/clients", label: "Clients", icon: IconBriefcase, match: ["/clients"] },
  { href: "/team", label: "Team", icon: IconUsers, match: ["/team"] },
  { href: "/branding", label: "White-label", icon: IconPalette, match: ["/branding"] },
  { href: "/settings", label: "Settings", icon: IconSettings, match: ["/settings"] },
];

/** Agency accent colour: overrides the brand palette the whole app is styled with. */
function applyAccent(hex: string | null | undefined) {
  const root = document.documentElement.style;
  for (const shade of ["300", "400", "500", "600"]) root.removeProperty(`--color-brand-${shade}`);
  if (!hex) return;
  root.setProperty("--color-brand-500", hex);
  root.setProperty("--color-brand-600", `color-mix(in oklab, ${hex} 85%, black)`);
  root.setProperty("--color-brand-400", `color-mix(in oklab, ${hex} 80%, white)`);
  root.setProperty("--color-brand-300", `color-mix(in oklab, ${hex} 60%, white)`);
}

export function AppShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [clients, setClients] = useState<ClientBrand[]>([]);
  const [activeClientId, setActiveClientIdState] = useState<string | null>(null);
  const [workspaces, setWorkspaces] = useState<ResponseOf<"listWorkspaces">["workspaces"]>([]);

  const reloadClients = useCallback(async () => {
    const { clients } = await api.listClients();
    setClients(clients);
  }, []);

  useEffect(() => {
    if (!me) return;
    applyAccent(me.workspace.branding?.accentColor);
    const saved = localStorage.getItem(`c4y_client_${me.workspace.id}`);
    setActiveClientIdState(saved || null);
    void reloadClients().catch(() => undefined);
    void api
      .listWorkspaces()
      .then((r) => setWorkspaces(r.workspaces))
      .catch(() => undefined);
  }, [me, reloadClients]);

  const setActiveClientId = (id: string | null) => {
    setActiveClientIdState(id);
    if (!me) return;
    if (id) localStorage.setItem(`c4y_client_${me.workspace.id}`, id);
    else localStorage.removeItem(`c4y_client_${me.workspace.id}`);
  };

  async function switchWorkspace(workspaceId: string) {
    await api.switchWorkspace({ body: { workspaceId } });
    window.location.assign("/dashboard");
  }

  // Back from checkout: Stripe tells the API a few seconds later, so check until the plan shows up.
  const [awaitingPlan, setAwaitingPlan] = useState(false);
  useEffect(() => setAwaitingPlan(new URLSearchParams(window.location.search).get("billing") === "success"), []);
  const waiting = awaitingPlan && !!me && !hasPlan(me.workspace.plan);
  useEffect(() => {
    if (!waiting) return;
    let tries = 0;
    const timer = setInterval(() => {
      if (++tries > 30) return setAwaitingPlan(false);
      api
        .me()
        .then((next) => hasPlan(next.workspace.plan) && setMe(next))
        .catch(() => undefined);
    }, 2000);
    return () => clearInterval(timer);
  }, [waiting]);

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
  const activeClients = clients.filter((c) => !c.archived);
  const currentClientId = activeClients.some((c) => c.id === activeClientId) ? activeClientId : null;
  const clientsState: ClientsState = {
    clients,
    active: activeClients,
    activeClientId: currentClientId,
    setActiveClientId,
    reload: reloadClients,
    byId: (id) => clients.find((c) => c.id === id),
  };
  const branding = me.workspace.branding;
  const brand = branding?.logoUrl ? (
    <Link href="/dashboard" className="flex items-center gap-2 font-semibold tracking-tight">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={branding.logoUrl} alt={branding.brandName ?? "Logo"} className="h-8 max-w-[10rem] object-contain" />
    </Link>
  ) : branding?.brandName ? (
    <Link href="/dashboard" className="truncate text-lg font-semibold tracking-tight">
      {branding.brandName}
    </Link>
  ) : (
    <Logo href="/dashboard" />
  );
  const clientPicker = activeClients.length > 0 && (
    <label className="flex flex-col gap-1 px-1 text-xs text-zinc-500">
      Client
      <select
        value={currentClientId ?? ""}
        onChange={(e) => setActiveClientId(e.target.value || null)}
        className="rounded-lg border border-ink-600 bg-ink-850 px-2.5 py-1.5 text-sm text-zinc-100 focus:border-brand-400 focus:outline-none"
      >
        <option value="">All clients</option>
        {activeClients.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
    </label>
  );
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
      {workspaces.length > 1 && (
        <label className="flex flex-col gap-1 text-xs text-zinc-500">
          Workspace
          <select
            value={me.workspace.id}
            onChange={(e) => void switchWorkspace(e.target.value)}
            className="rounded-lg border border-ink-600 bg-ink-850 px-2.5 py-1.5 text-sm text-zinc-100 focus:border-brand-400 focus:outline-none"
          >
            {workspaces.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </label>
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
     <ClientsContext.Provider value={clientsState}>
      <div className="min-h-screen lg:pl-64">
        {/* Desktop sidebar */}
        <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col justify-between border-r border-ink-700 bg-ink-900/60 p-4 lg:flex">
          <div className="flex flex-col gap-6">
            <div className="px-2 pt-1">{brand}</div>
            {clientPicker}
            {nav}
          </div>
          {footer}
        </aside>

        {/* Mobile top bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-ink-700 bg-ink-950/90 px-4 py-3 backdrop-blur lg:hidden">
          {brand}
          <button onClick={() => setMenuOpen((o) => !o)} className="rounded-md p-2 hover:bg-ink-800" aria-label="Menu" aria-expanded={menuOpen}>
            <IconMenu />
          </button>
        </header>
        {menuOpen && (
          <div className="sticky top-[57px] z-20 flex flex-col gap-4 border-b border-ink-700 bg-ink-900 p-4 lg:hidden">
            {clientPicker}
            {nav}
            {footer}
          </div>
        )}

        <main className="mx-auto max-w-6xl px-4 py-8 sm:px-8 lg:py-10">
          {!hasPlan(me.workspace.plan) && !pathname.startsWith("/settings") && (
            <div className="mb-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-gradient-to-br from-brand-600/30 to-accent-400/20 p-5 ring-1 ring-brand-500/30">
              <div>
                <p className="font-semibold text-white">Choose a plan to start creating</p>
                <p className="mt-0.5 text-sm text-zinc-300">
                  {me.workspace.role === "member"
                    ? "This workspace has no active plan. Ask an owner or admin to choose one."
                    : "Uploads, image ads and auto-posting need an active plan. Anything you've already made is still here."}
                </p>
              </div>
              {me.workspace.role !== "member" && <ButtonLink href="/settings#billing">See plans</ButtonLink>}
            </div>
          )}
          {children}
        </main>
      </div>
     </ClientsContext.Provider>
    </MeContext.Provider>
  );
}
