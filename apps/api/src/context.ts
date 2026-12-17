import type { FastifyRequest } from "fastify";
import { and, desc, eq, schema, type Db } from "@c4y/db";
import type { WorkspaceRole } from "@c4y/shared";
import type { Auth } from "./auth.js";
import type { Env } from "./env.js";
import { HttpError } from "./lib/http.js";
import type { Queues } from "./lib/queue.js";
import type { Storage } from "./lib/storage.js";

/** Everything a route needs. Passed explicitly so routes are easy to test. */
export interface AppContext {
  env: Env;
  db: Db;
  auth: Auth;
  storage: Storage;
  queues: Queues;
}

export interface RequestUser {
  user: { id: string; email: string; name: string; image: string | null };
  workspaceId: string;
  role: WorkspaceRole;
}

/** Cookie holding the browser's active workspace (users can belong to several). */
export const ACTIVE_WORKSPACE_COOKIE = "c4y_ws";

export function readCookie(req: FastifyRequest, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return undefined;
}

/** The signed-in user, or throws 401. Does not need a workspace (e.g. accepting an invite). */
export async function requireSession(ctx: AppContext, req: FastifyRequest) {
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    if (typeof v === "string") headers.set(k, v);
    else if (Array.isArray(v)) headers.set(k, v.join(", "));
  }
  const session = await ctx.auth.api.getSession({ headers });
  if (!session) throw new HttpError(401, "unauthorized", "Sign in required");
  const u = session.user;
  return { id: u.id, email: u.email, name: u.name, image: u.image ?? null };
}

/**
 * Resolves the signed-in user and their active workspace, or throws 401.
 * The active workspace comes from the c4y_ws cookie (set by switchWorkspace);
 * without it, the most recently joined workspace is used, so someone who just
 * accepted an agency invite lands in the agency.
 */
export async function requireUser(ctx: AppContext, req: FastifyRequest): Promise<RequestUser> {
  const user = await requireSession(ctx, req);
  const memberships = await ctx.db
    .select({ workspaceId: schema.workspaceMember.workspaceId, role: schema.workspaceMember.role })
    .from(schema.workspaceMember)
    .where(eq(schema.workspaceMember.userId, user.id))
    .orderBy(desc(schema.workspaceMember.createdAt));
  if (!memberships.length) throw new HttpError(403, "no_workspace", "No workspace for this user");
  const wanted = readCookie(req, ACTIVE_WORKSPACE_COOKIE);
  const membership = memberships.find((m) => m.workspaceId === wanted) ?? memberships[0]!;
  return { user, workspaceId: membership.workspaceId, role: membership.role };
}

const RANK: Record<WorkspaceRole, number> = { member: 0, admin: 1, owner: 2 };

/** Throws 403 unless the user's role is at least `min`. */
export function requireRole(u: RequestUser, min: WorkspaceRole, what = "do this") {
  if (RANK[u.role] < RANK[min]) {
    throw new HttpError(403, "forbidden", `Only workspace ${min === "owner" ? "owners" : "owners and admins"} can ${what}`);
  }
}

/** Loads a row by id only if it belongs to the workspace. */
export async function findVideo(ctx: AppContext, workspaceId: string, id: string) {
  const [row] = await ctx.db
    .select()
    .from(schema.video)
    .where(and(eq(schema.video.id, id), eq(schema.video.workspaceId, workspaceId)));
  return row;
}
