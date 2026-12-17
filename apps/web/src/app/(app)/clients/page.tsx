"use client";
import { useEffect, useState } from "react";
import type { ClientBrand, Usage } from "@c4y/shared";
import { PLAN_PRICES } from "@c4y/shared";
import { api, ApiError } from "@/lib/api";
import { copyText } from "@/lib/brandAssets";
import { errorMessage } from "@/lib/errors";
import { useClients, useMe } from "@/components/app/AppShell";
import { BrandKitEditor } from "@/components/app/BrandKitEditor";
import { IconBriefcase, IconLink } from "@/components/icons";
import { Alert, Badge, Button, ButtonLink, Card, EmptyState, Field, Modal, PageHeader, inputClass } from "@/components/ui";

export default function ClientsPage() {
  const me = useMe();
  const { clients, reload, setActiveClientId } = useClients();
  const [usage, setUsage] = useState<Usage | null>(null);
  const [editing, setEditing] = useState<ClientBrand | null>(null);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [upgrade, setUpgrade] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const canManage = me.workspace.role !== "member";

  const refreshUsage = () => api.getUsage().then(setUsage).catch(() => undefined);
  useEffect(() => {
    void refreshUsage();
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key);
    setError(null);
    setUpgrade(false);
    try {
      await fn();
    } catch (e) {
      if (e instanceof ApiError && e.code === "plan_limit") setUpgrade(true);
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  const create = () =>
    run("create", async () => {
      const { client } = await api.createClient({ body: { name: newName.trim() } });
      setNewName("");
      setCreating(false);
      await Promise.all([reload(), refreshUsage()]);
      setEditing(client);
    });

  const copyReviewLink = (c: ClientBrand) =>
    run(`link-${c.id}`, async () => {
      const { url } = await api.getClientReviewLink({ params: { id: c.id } });
      await copyText(url);
      setNotice(`Review link for ${c.name} copied. Send it to them: they can watch and approve clips without an account.`);
    });

  const resetReviewLink = (c: ClientBrand) =>
    run(`reset-${c.id}`, async () => {
      if (!confirm(`Make a new review link for ${c.name}? The old link stops working.`)) return;
      const { url } = await api.resetClientReviewLink({ params: { id: c.id } });
      await copyText(url);
      setNotice(`New review link for ${c.name} copied.`);
    });

  const setArchived = (c: ClientBrand, archived: boolean) =>
    run(`archive-${c.id}`, async () => {
      if (archived && !confirm(`Archive ${c.name}? Their videos stay, but you can't upload for them until you restore them.`)) return;
      await api.updateClient({ params: { id: c.id }, body: { archived } });
      await Promise.all([reload(), refreshUsage()]);
    });

  const visible = clients.filter((c) => showArchived || !c.archived);
  const archivedCount = clients.filter((c) => c.archived).length;
  const atLimit = usage && usage.maxClients !== null && usage.clients >= usage.maxClients;

  return (
    <>
      <PageHeader
        title="Clients"
        description="Each client gets their own brand kit, social accounts and review link for approving clips."
        actions={
          canManage && (
            <Button onClick={() => setCreating(true)} disabled={!!atLimit}>
              Add client
            </Button>
          )
        }
      />

      {usage && (
        <p className="-mt-4 mb-6 text-sm text-zinc-400">
          {usage.clients} active client{usage.clients === 1 ? "" : "s"}
          {usage.maxClients !== null
            ? ` of ${usage.maxClients} on your plan.`
            : ` · ${usage.includedClients} included${usage.extraClients ? `, ${usage.extraClients} extra at $${PLAN_PRICES.agency.perExtraClient}/month each` : ""}.`}
          {atLimit && " Upgrade to the Agency plan to add more."}
        </p>
      )}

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

      {visible.length === 0 ? (
        <EmptyState icon={<IconBriefcase className="size-8" />} title="No clients yet">
          Add a client to give them a brand kit (caption style, logo, font), their own social accounts, and a link to approve clips.
        </EmptyState>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {visible.map((c) => (
            <Card key={c.id} className="flex flex-col gap-4 p-5">
              <div className="flex items-center gap-3">
                <div className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-ink-800">
                  {c.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={c.logoUrl} alt="" className="max-h-full max-w-full object-contain" />
                  ) : (
                    <span className="text-sm font-semibold text-zinc-400">{c.name.slice(0, 2).toUpperCase()}</span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{c.name}</p>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {c.archived && <Badge>Archived</Badge>}
                    {c.requireApproval ? <Badge tone="warning">Approves clips</Badge> : <Badge>Posts without approval</Badge>}
                    {c.brandKit.logoKey && <Badge tone="brand">Logo watermark</Badge>}
                    {c.brandKit.fontKey && <Badge tone="brand">Brand font</Badge>}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {!c.archived && (
                  <>
                    <ButtonLink href="/dashboard" size="sm" variant="secondary" onClick={() => setActiveClientId(c.id)}>
                      Open videos
                    </ButtonLink>
                    <ButtonLink href="/settings#accounts" size="sm" variant="secondary" onClick={() => setActiveClientId(c.id)}>
                      Social accounts
                    </ButtonLink>
                    <Button size="sm" variant="secondary" onClick={() => copyReviewLink(c)} loading={busy === `link-${c.id}`}>
                      <IconLink className="size-4" /> Copy review link
                    </Button>
                  </>
                )}
                {canManage && (
                  <>
                    {!c.archived && (
                      <Button size="sm" variant="secondary" onClick={() => setEditing(c)}>
                        Brand kit
                      </Button>
                    )}
                    {!c.archived && (
                      <Button size="sm" variant="ghost" onClick={() => resetReviewLink(c)} loading={busy === `reset-${c.id}`}>
                        New review link
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" onClick={() => setArchived(c, !c.archived)} loading={busy === `archive-${c.id}`}>
                      {c.archived ? "Restore" : "Archive"}
                    </Button>
                  </>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      {archivedCount > 0 && (
        <button className="mt-6 text-sm text-zinc-400 hover:text-zinc-200" onClick={() => setShowArchived((s) => !s)}>
          {showArchived ? "Hide archived clients" : `Show ${archivedCount} archived client${archivedCount === 1 ? "" : "s"}`}
        </button>
      )}

      <Modal open={creating} onClose={() => setCreating(false)} title="Add a client">
        <form
          className="flex flex-col gap-4 p-5"
          onSubmit={(e) => {
            e.preventDefault();
            void create();
          }}
        >
          <Field label="Client or brand name">
            <input className={inputClass} value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={100} autoFocus />
          </Field>
          {usage && usage.maxClients === null && usage.clients >= usage.includedClients && (
            <p className="text-xs text-zinc-400">
              This client is over the {usage.includedClients} included in your plan and adds ${PLAN_PRICES.agency.perExtraClient}/month, prorated.
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setCreating(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={busy === "create"} disabled={!newName.trim()}>
              Add and set up brand kit
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing ? `${editing.name}: brand kit` : "Brand kit"} size="xl">
        {editing && (
          <BrandKitEditor
            key={editing.id}
            client={editing}
            onCancel={() => setEditing(null)}
            onSaved={() => {
              setEditing(null);
              void reload();
              setNotice("Brand kit saved. It applies to new uploads for this client.");
            }}
          />
        )}
      </Modal>
    </>
  );
}
