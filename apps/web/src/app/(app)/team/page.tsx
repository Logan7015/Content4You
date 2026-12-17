"use client";
import { useCallback, useEffect, useState } from "react";
import type { Invite, Member, Usage, WorkspaceRole } from "@c4y/shared";
import { api, ApiError } from "@/lib/api";
import { copyText } from "@/lib/brandAssets";
import { errorMessage } from "@/lib/errors";
import { formatRelative } from "@/lib/format";
import { useMe } from "@/components/app/AppShell";
import { Alert, Badge, Button, ButtonLink, Card, Field, PageHeader, inputClass } from "@/components/ui";

const ROLE_HELP: Record<WorkspaceRole, string> = {
  owner: "Everything, including billing and removing owners",
  admin: "Manage clients, brand kits, team, billing and approvals",
  member: "Upload, edit clips and schedule posts",
};

export default function TeamPage() {
  const me = useMe();
  const [members, setMembers] = useState<Member[] | null>(null);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"admin" | "member">("member");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [upgrade, setUpgrade] = useState(false);
  const canManage = me.workspace.role !== "member";

  const load = useCallback(async () => {
    try {
      const [team, u] = await Promise.all([api.listMembers(), api.getUsage()]);
      setMembers(team.members);
      setInvites(team.invites);
      setUsage(u);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);
  useEffect(() => void load(), [load]);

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

  const invite = () =>
    run("invite", async () => {
      const { invite } = await api.inviteMember({ body: { email: email.trim(), role } });
      setEmail("");
      await copyText(invite.url);
      setNotice(`Invite link for ${invite.email} copied. Send it to them; it works for 14 days. (We don't email it yet.)`);
      await load();
    });

  const changeRole = (m: Member, r: WorkspaceRole) =>
    run(`role-${m.userId}`, async () => {
      await api.updateMemberRole({ params: { userId: m.userId }, body: { role: r } });
      await load();
    });

  const remove = (m: Member) =>
    run(`remove-${m.userId}`, async () => {
      const self = m.userId === me.user.id;
      if (!confirm(self ? "Leave this workspace?" : `Remove ${m.name || m.email} from the workspace?`)) return;
      await api.removeMember({ params: { userId: m.userId } });
      if (self) window.location.assign("/dashboard");
      else await load();
    });

  const revoke = (i: Invite) =>
    run(`revoke-${i.id}`, async () => {
      await api.revokeInvite({ params: { id: i.id } });
      await load();
    });

  const roleOptions: WorkspaceRole[] = me.workspace.role === "owner" ? ["owner", "admin", "member"] : ["admin", "member"];

  return (
    <>
      <PageHeader
        title="Team"
        description={usage ? `${usage.seatsUsed} of ${usage.seats} seats used, including pending invites.` : "People who can work in this workspace."}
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

      {canManage && (
        <Card className="mb-8 p-5">
          <form
            className="grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end"
            onSubmit={(e) => {
              e.preventDefault();
              void invite();
            }}
          >
            <Field label="Invite by email">
              <input className={inputClass} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="editor@youragency.com" />
            </Field>
            <Field label="Role">
              <select className={inputClass} value={role} onChange={(e) => setRole(e.target.value as "admin" | "member")}>
                <option value="member">Member</option>
                <option value="admin">Admin</option>
              </select>
            </Field>
            <Button type="submit" loading={busy === "invite"}>
              Create invite link
            </Button>
          </form>
          <p className="mt-3 text-xs text-zinc-500">
            Members: {ROLE_HELP.member.toLowerCase()}. Admins: {ROLE_HELP.admin.toLowerCase()}.
          </p>
        </Card>
      )}

      <Card className="divide-y divide-ink-700">
        {members === null ? (
          <div className="skeleton m-4 h-16 rounded-xl" />
        ) : (
          members.map((m) => {
            const self = m.userId === me.user.id;
            return (
              <div key={m.userId} className="flex flex-wrap items-center gap-3 p-4">
                <span className="flex size-9 items-center justify-center rounded-full bg-ink-700 text-xs font-semibold">
                  {(m.name || m.email).slice(0, 2).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">
                    {m.name || m.email} {self && <span className="text-zinc-500">(you)</span>}
                  </p>
                  <p className="truncate text-xs text-zinc-500">
                    {m.email} · joined {formatRelative(m.joinedAt)}
                  </p>
                </div>
                {canManage && !self && (m.role !== "owner" || me.workspace.role === "owner") ? (
                  <select
                    className="rounded-md border border-ink-600 bg-ink-900 px-2 py-1 text-sm"
                    value={m.role}
                    onChange={(e) => void changeRole(m, e.target.value as WorkspaceRole)}
                    disabled={busy === `role-${m.userId}`}
                    aria-label={`Role for ${m.email}`}
                  >
                    {roleOptions.map((r) => (
                      <option key={r} value={r}>
                        {r[0]!.toUpperCase() + r.slice(1)}
                      </option>
                    ))}
                  </select>
                ) : (
                  <Badge tone={m.role === "owner" ? "brand" : "neutral"}>{m.role}</Badge>
                )}
                {(self || (canManage && (m.role !== "owner" || me.workspace.role === "owner"))) && (
                  <Button size="sm" variant="ghost" onClick={() => remove(m)} loading={busy === `remove-${m.userId}`}>
                    {self ? "Leave" : "Remove"}
                  </Button>
                )}
              </div>
            );
          })
        )}
      </Card>

      {invites.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 text-sm font-medium uppercase tracking-wider text-zinc-500">Pending invites</h2>
          <Card className="divide-y divide-ink-700">
            {invites.map((i) => (
              <div key={i.id} className="flex flex-wrap items-center gap-3 p-4 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{i.email}</p>
                  <p className="text-xs text-zinc-500">
                    {i.role} · expires {formatRelative(i.expiresAt)}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void copyText(i.url).then(() => setNotice(`Invite link for ${i.email} copied.`))}
                >
                  Copy link
                </Button>
                {canManage && (
                  <Button size="sm" variant="ghost" onClick={() => revoke(i)} loading={busy === `revoke-${i.id}`}>
                    Revoke
                  </Button>
                )}
              </div>
            ))}
          </Card>
        </section>
      )}
    </>
  );
}
