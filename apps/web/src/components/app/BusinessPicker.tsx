"use client";
import { useClients, useMe } from "@/components/app/AppShell";

/**
 * Who the profile or ads are for: the workspace's own business, or one of the
 * agency's clients. Bound to the app-wide client filter so it stays in sync.
 */
export function BusinessPicker() {
  const me = useMe();
  const { active, activeClientId, setActiveClientId } = useClients();
  if (!active.length) return null;
  return (
    <label className="flex items-center gap-2 text-sm text-zinc-400">
      For
      <select
        value={activeClientId ?? ""}
        onChange={(e) => setActiveClientId(e.target.value || null)}
        className="rounded-lg border border-ink-600 bg-ink-850 px-2.5 py-1.5 text-sm text-zinc-100 focus:border-brand-400 focus:outline-none"
      >
        <option value="">{me.workspace.name} (your business)</option>
        {active.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
    </label>
  );
}
