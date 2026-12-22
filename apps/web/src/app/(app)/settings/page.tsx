"use client";
import { useCallback, useEffect, useState } from "react";
import { PLATFORMS, hasPlan, type PaidPlan, type Platform, type SocialAccount, type Usage } from "@c4y/shared";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/errors";
import { formatRelative } from "@/lib/format";
import { PLATFORM_META } from "@/lib/platforms";
import { useClients, useMe } from "@/components/app/AppShell";
import { ChangePassword } from "@/components/app/ChangePassword";
import { UsagePanel } from "@/components/app/UsagePanel";
import { PlanCards } from "@/components/PlanCards";
import { PlatformIcon } from "@/components/PlatformIcon";
import { Alert, Badge, Button, Card, PageHeader, cx } from "@/components/ui";

const PLATFORM_NOTE: Record<Platform, string> = {
  youtube: "Long edits and YouTube Shorts",
  tiktok: "Vertical shorts",
  instagram: "Reels (Business or Creator account)",
};

export default function SettingsPage() {
  const me = useMe();
  const { active: clients, activeClientId, byId } = useClients();
  const [usage, setUsage] = useState<Usage | null>(null);
  const [accounts, setAccounts] = useState<SocialAccount[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setAccounts((await api.listSocialAccounts()).accounts);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);

  useEffect(() => {
    void load();
    api.getUsage().then(setUsage).catch(() => undefined);
    // The OAuth and checkout flows send people back here with a result in the query string.
    const q = new URLSearchParams(window.location.search);
    const connected = q.get("connected") as Platform | null;
    if (connected && connected in PLATFORM_META) setInfo(`${PLATFORM_META[connected].name} is connected.`);
    const connectError = q.get("connect_error") ?? q.get("error");
    if (connectError) setError(`Couldn't connect the account: ${connectError}`);
    if (q.get("billing") === "success") setInfo("Thanks! Your plan is active. It can take a few seconds to show here.");
    if (q.get("billing") === "cancelled") setInfo("Checkout was cancelled. You haven't been charged.");
    if ([...q.keys()].length) window.history.replaceState(null, "", window.location.pathname + window.location.hash);
  }, [load]);

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  const connect = (platform: Platform) =>
    run(`connect-${platform}`, async () => {
      const { authorizeUrl } = await api.connectSocialAccount({ body: { platform, clientId: activeClientId ?? undefined } });
      window.location.href = authorizeUrl;
    });

  const assign = (a: SocialAccount, clientId: string | null) =>
    run(`assign-${a.id}`, async () => {
      const { account } = await api.updateSocialAccount({ params: { id: a.id }, body: { clientId } });
      setAccounts((list) => list?.map((x) => (x.id === a.id ? account : x)) ?? null);
    });

  const disconnect = (a: SocialAccount) =>
    run(`disconnect-${a.id}`, async () => {
      if (!confirm(`Disconnect ${a.displayName}? Scheduled posts to it will fail.`)) return;
      await api.disconnectSocialAccount({ params: { id: a.id } });
      setAccounts((list) => list?.filter((x) => x.id !== a.id) ?? null);
    });

  const checkout = (plan: PaidPlan) =>
    run(`plan-${plan}`, async () => {
      const { url } = await api.createCheckoutSession({ body: { plan } });
      window.location.href = url;
    });

  const portal = () =>
    run("portal", async () => {
      const { url } = await api.createBillingPortalSession();
      window.location.href = url;
    });

  const paid = hasPlan(me.workspace.plan);
  const canManageBilling = me.workspace.role !== "member";

  return (
    <div className="flex flex-col">
      <PageHeader title="Settings" description={`Workspace: ${me.workspace.name}`} />
      {info && (
        <Alert tone="info" onDismiss={() => setInfo(null)}>
          {info}
        </Alert>
      )}
      {error && <Alert onDismiss={() => setError(null)}>{error}</Alert>}

      {/* Without a plan, choosing one comes first. */}
      <section id="accounts" className={cx("mb-12 scroll-mt-24", !paid && "order-1")}>
        <h2 className="text-lg font-semibold">Connected accounts</h2>
        <p className="mb-4 text-sm text-zinc-400">
          Connect the channels you want us to post to.
          {clients.length > 0 &&
            (activeClientId
              ? ` New accounts are connected for ${byId(activeClientId)?.name}.`
              : " Pick a client in the sidebar first to connect accounts for them, or assign each account below.")}
        </p>
        <Card className="divide-y divide-ink-700">
          {PLATFORMS.map((platform) => {
            const linked = accounts?.filter((a) => a.platform === platform) ?? [];
            return (
              <div key={platform} className="flex flex-col gap-3 p-4">
                <div className="flex items-center gap-3">
                  <PlatformIcon platform={platform} className="size-9 text-xs" />
                  <div className="flex-1">
                    <p className="font-medium">{PLATFORM_META[platform].name}</p>
                    <p className="text-xs text-zinc-500">{PLATFORM_NOTE[platform]}</p>
                  </div>
                  <Button size="sm" variant={linked.length ? "secondary" : "primary"} onClick={() => connect(platform)} loading={busy === `connect-${platform}`}>
                    {linked.length ? "Add another" : "Connect"}
                  </Button>
                </div>
                {linked.map((a) => (
                  <div key={a.id} className="ml-12 flex items-center gap-3 rounded-lg bg-ink-850 px-3 py-2 text-sm">
                    <span className="size-2 rounded-full bg-emerald-400" />
                    <span className="flex-1 truncate">{a.displayName}</span>
                    {clients.length > 0 && (
                      <select
                        value={a.clientId ?? ""}
                        onChange={(e) => void assign(a, e.target.value || null)}
                        disabled={busy === `assign-${a.id}`}
                        aria-label={`Client for ${a.displayName}`}
                        className={cx(
                          "max-w-40 rounded-md border border-ink-600 bg-ink-900 px-2 py-1 text-xs text-zinc-200",
                          !a.clientId && "text-zinc-500",
                        )}
                      >
                        <option value="">Our own account</option>
                        {clients.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    )}
                    <span className="hidden text-xs text-zinc-500 sm:inline">Connected {formatRelative(a.connectedAt)}</span>
                    <Button size="sm" variant="ghost" onClick={() => disconnect(a)} loading={busy === `disconnect-${a.id}`}>
                      Disconnect
                    </Button>
                  </div>
                ))}
              </div>
            );
          })}
        </Card>
      </section>

      <section id="billing" className="mb-12 scroll-mt-24">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Plan and billing</h2>
            <p className="flex items-center gap-2 text-sm text-zinc-400">
              Current plan: <Badge tone={paid ? "brand" : "neutral"}>{paid ? me.workspace.plan.replace("_", " ") : "None yet"}</Badge>
              {me.workspace.subscriptionStatus && me.workspace.subscriptionStatus !== "active" && (
                <Badge tone={me.workspace.subscriptionStatus === "trialing" ? "brand" : "warning"}>
                  {me.workspace.subscriptionStatus.replace("_", " ")}
                </Badge>
              )}
            </p>
          </div>
          {paid && (
            <Button variant="secondary" size="sm" onClick={portal} loading={busy === "portal"}>
              Manage billing
            </Button>
          )}
        </div>
        {!paid && (
          <p className="mb-6 text-sm text-zinc-300">
            {canManageBilling ? "Choose a plan to start creating. You can cancel any time." : "Ask a workspace owner or admin to choose a plan."}
          </p>
        )}
        {paid && usage && <UsagePanel usage={usage} />}
        <PlanCards
          action={(p) =>
            me.workspace.plan === p.plan ? (
              <Button variant="secondary" disabled>
                Current plan
              </Button>
            ) : (
              <Button variant={p.highlighted ? "primary" : "secondary"} onClick={() => checkout(p.plan)} disabled={!canManageBilling} loading={busy === `plan-${p.plan}`}>
                {paid ? `Switch to ${p.name}` : `Choose ${p.name}`}
              </Button>
            )
          }
        />
      </section>

      <section className={cx("mb-12", !paid && "order-1")}>
        <h2 className="mb-4 text-lg font-semibold">Profile</h2>
        <Card className="grid gap-4 p-5 text-sm sm:grid-cols-2">
          <div>
            <p className="text-zinc-500">Name</p>
            <p className="font-medium">{me.user.name}</p>
          </div>
          <div>
            <p className="text-zinc-500">Email</p>
            <p className="font-medium">{me.user.email}</p>
          </div>
        </Card>
        <ChangePassword email={me.user.email} />
      </section>
    </div>
  );
}
