import { and, eq, schema, type Db } from "@c4y/db";
import { profileToText } from "./ads/copy.js";
import { brandKitSchema, businessProfileSchema, type BusinessProfile } from "@c4y/shared";

/**
 * The business profile that applies to a piece of content: the agency
 * client's when there is one, otherwise the workspace's own. Also returns the
 * logo to use (profile logo, else the client's brand kit logo).
 */
export async function loadBusinessProfile(
  db: Db,
  workspaceId: string,
  clientId: string | null,
): Promise<{ profile: BusinessProfile | null; logoKey: string | null }> {
  if (clientId) {
    const [c] = await db
      .select({ profile: schema.client.businessProfile, brandKit: schema.client.brandKit })
      .from(schema.client)
      .where(and(eq(schema.client.id, clientId), eq(schema.client.workspaceId, workspaceId)));
    const profile = parseProfile(c?.profile);
    const kit = brandKitSchema.safeParse(c?.brandKit ?? {});
    return { profile, logoKey: profile?.logoKey || (kit.success ? kit.data.logoKey : null) || null };
  }
  const [ws] = await db
    .select({ profile: schema.workspace.businessProfile })
    .from(schema.workspace)
    .where(eq(schema.workspace.id, workspaceId));
  const profile = parseProfile(ws?.profile);
  return { profile, logoKey: profile?.logoKey ?? null };
}

export function parseProfile(raw: unknown): BusinessProfile | null {
  if (!raw) return null;
  const r = businessProfileSchema.safeParse(raw);
  return r.success ? r.data : null;
}

/** The profile as prompt text, or null when there is none. Never throws: clips must still work. */
export async function businessContext(db: Db, workspaceId: string, clientId: string | null): Promise<string | null> {
  try {
    const { profile } = await loadBusinessProfile(db, workspaceId, clientId);
    const text = profile ? profileToText(profile) : "";
    return text || null;
  } catch {
    return null;
  }
}
