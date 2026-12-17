/**
 * White-label branding (agency plan): the agency's name, logo and colour in
 * place of Content4You, and their own domain for the app and client links.
 */
import { and, eq, isNotNull, schema, type Db } from "@c4y/db";
import { PLAN_LIMITS, type Branding } from "@c4y/shared";
import type { Env } from "./env.js";
import type { Storage } from "./lib/storage.js";

type WorkspaceRow = typeof schema.workspace.$inferSelect;

export const hasWhiteLabel = (ws: Pick<WorkspaceRow, "plan">) => PLAN_LIMITS[ws.plan].whiteLabel;

/** Branding to show for a workspace, or null for the default Content4You look. */
export async function toBranding(ws: WorkspaceRow, storage: Storage): Promise<Branding | null> {
  if (!hasWhiteLabel(ws)) return null;
  if (!ws.brandName && !ws.brandLogoKey && !ws.brandAccentColor && !ws.hidePoweredBy) return null;
  return {
    brandName: ws.brandName,
    logoUrl: ws.brandLogoKey ? await storage.presignDownload(ws.brandLogoKey, 24 * 3600) : null,
    accentColor: ws.brandAccentColor,
    hidePoweredBy: ws.hidePoweredBy,
  };
}

/** Where links we hand out for this workspace should point: its verified custom domain, else WEB_URL. */
export function appOrigin(env: Env, ws: Pick<WorkspaceRow, "plan" | "customDomain" | "customDomainVerifiedAt">) {
  if (ws.customDomain && ws.customDomainVerifiedAt && hasWhiteLabel(ws)) return `https://${ws.customDomain}`;
  return env.WEB_URL.replace(/\/$/, "");
}

/** "Clips.Agency.com:443" -> "clips.agency.com" */
export const normalizeHost = (host: string) => host.trim().toLowerCase().replace(/:\d+$/, "").replace(/\.$/, "");

/**
 * Origins Better Auth accepts sign-ins from: WEB_URL plus every verified custom
 * domain. Cached briefly because it runs on every auth request.
 */
export function trustedOriginsLoader(db: Db, env: Env, ttlMs = 60_000) {
  let cache: { at: number; origins: string[] } | null = null;
  return async (): Promise<string[]> => {
    if (cache && Date.now() - cache.at < ttlMs) return cache.origins;
    const rows = await db
      .select({ domain: schema.workspace.customDomain, plan: schema.workspace.plan })
      .from(schema.workspace)
      .where(and(isNotNull(schema.workspace.customDomain), isNotNull(schema.workspace.customDomainVerifiedAt)))
      .catch(() => []);
    const origins = [env.WEB_URL, ...rows.filter((r) => r.domain && hasWhiteLabel(r)).map((r) => `https://${r.domain}`)];
    cache = { at: Date.now(), origins };
    return origins;
  };
}

/** Looks up a workspace by verified custom domain. */
export async function workspaceByHost(db: Db, host: string) {
  const [ws] = await db
    .select()
    .from(schema.workspace)
    .where(and(eq(schema.workspace.customDomain, normalizeHost(host)), isNotNull(schema.workspace.customDomainVerifiedAt)));
  return ws && hasWhiteLabel(ws) ? ws : null;
}
