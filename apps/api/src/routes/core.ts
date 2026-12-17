import type { FastifyInstance } from "fastify";
import { eq, schema } from "@c4y/db";
import type { AppContext } from "../context.js";
import { requireUser } from "../context.js";
import { toBranding } from "../branding.js";
import { notFound, route } from "../lib/http.js";

export function coreRoutes(app: FastifyInstance, ctx: AppContext) {
  route(app, "health", async () => ({ ok: true, version: process.env.npm_package_version ?? "dev" }));

  route(app, "me", async (_input, req) => {
    const { user, workspaceId, role } = await requireUser(ctx, req);
    const [ws] = await ctx.db
      .select({ ws: schema.workspace, sub: schema.subscription })
      .from(schema.workspace)
      .leftJoin(schema.subscription, eq(schema.subscription.workspaceId, schema.workspace.id))
      .where(eq(schema.workspace.id, workspaceId));
    if (!ws) throw notFound("Workspace");
    return {
      user,
      workspace: {
        id: ws.ws.id,
        name: ws.ws.name,
        role,
        plan: ws.ws.plan,
        subscriptionStatus: ws.sub?.status ?? null,
        branding: await toBranding(ws.ws, ctx.storage),
      },
    };
  });
}
