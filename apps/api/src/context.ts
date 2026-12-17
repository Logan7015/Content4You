import type { FastifyRequest } from "fastify";
import { and, eq, schema, type Db } from "@c4y/db";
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

/**
 * Resolves the signed-in user and their workspace, or throws 401.
 * TODO(frontend/backend): when users can belong to several workspaces, read the
 * active one from a header or the session instead of taking the first.
 */
export async function requireUser(ctx: AppContext, req: FastifyRequest): Promise<RequestUser> {
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    if (typeof v === "string") headers.set(k, v);
    else if (Array.isArray(v)) headers.set(k, v.join(", "));
  }
  const session = await ctx.auth.api.getSession({ headers });
  if (!session) throw new HttpError(401, "unauthorized", "Sign in required");

  const [membership] = await ctx.db
    .select({ workspaceId: schema.workspaceMember.workspaceId, role: schema.workspaceMember.role })
    .from(schema.workspaceMember)
    .where(eq(schema.workspaceMember.userId, session.user.id))
    .limit(1);
  if (!membership) throw new HttpError(403, "no_workspace", "No workspace for this user");

  const u = session.user;
  return {
    user: { id: u.id, email: u.email, name: u.name, image: u.image ?? null },
    workspaceId: membership.workspaceId,
    role: membership.role,
  };
}

/** Loads a row by id only if it belongs to the workspace. */
export async function findVideo(ctx: AppContext, workspaceId: string, id: string) {
  const [row] = await ctx.db
    .select()
    .from(schema.video)
    .where(and(eq(schema.video.id, id), eq(schema.video.workspaceId, workspaceId)));
  return row;
}
