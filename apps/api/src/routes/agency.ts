/**
 * Agency features: workspaces and team seats, clients with brand kits, client
 * approval of clips, and white-label branding. Plan limits come from limits.ts.
 *
 * Routes under /api/public/* need no sign-in: they are opened from links we
 * hand out (invites, client review pages) or by custom-domain sign-in pages.
 */
import { resolveCname, resolveTxt } from "node:dns/promises";
import type { FastifyInstance, FastifyReply } from "fastify";
import { and, asc, desc, eq, gte, inArray, isNull, ne, schema } from "@c4y/db";
import { PLAN_LIMITS, brandKitSchema, storageKeys, type BrandKit, type BusinessProfile } from "@c4y/shared";
import { decideClip } from "../approvals.js";
import { appOrigin, normalizeHost, toBranding, workspaceByHost } from "../branding.js";
import {
  ACTIVE_WORKSPACE_COOKIE,
  requireRole,
  requireSession,
  requireUser,
  type AppContext,
  type RequestUser,
} from "../context.js";
import { createStripe, syncExtraClients } from "../integrations/billing.js";
import { HttpError, notFound, route } from "../lib/http.js";
import { createLinkToken, domainVerificationValue, verifyLinkToken } from "../lib/signedLinks.js";
import { assertCanAddClient, assertCanInvite, assertFeature, getUsage } from "../limits.js";
import { parseBrandKit, toClient, toClip } from "../serializers.js";

const INVITE_TTL_MS = 14 * 24 * 3600_000;
const REVIEW_URL_TTL_SEC = 6 * 3600;
const DOMAIN_TXT_PREFIX = "_content4you";

const ASSET_RULES = {
  logo: { maxBytes: 5 * 1024 ** 2, types: ["image/png", "image/jpeg", "image/webp"], ext: /\.(png|jpe?g|webp)$/i },
  font: { maxBytes: 10 * 1024 ** 2, types: null, ext: /\.(ttf|otf)$/i },
} as const;

export function agencyRoutes(app: FastifyInstance, ctx: AppContext) {
  const { db, env, storage } = ctx;
  const stripe = createStripe(env);
  const secret = env.BETTER_AUTH_SECRET;

  const loadWorkspace = async (id: string) => {
    const [ws] = await db.select().from(schema.workspace).where(eq(schema.workspace.id, id));
    if (!ws) throw notFound("Workspace");
    return ws;
  };

  /** Brand asset keys must be ones this workspace uploaded. */
  const assertOwnAsset = (workspaceId: string, key: string | null | undefined) => {
    if (key && !key.startsWith(storageKeys.brandAssetPrefix(workspaceId))) {
      throw new HttpError(400, "invalid_asset", "That file doesn't belong to this workspace. Upload it again.");
    }
  };

  const syncBilling = (workspaceId: string) =>
    syncExtraClients(db, env, stripe, workspaceId).catch((err) => app.log.error({ err, workspaceId }, "extra client billing sync failed"));

  // ---------- Workspaces ----------

  route(app, "listWorkspaces", async (_i, req) => {
    const me = await requireUser(ctx, req);
    const rows = await db
      .select({ id: schema.workspace.id, name: schema.workspace.name, role: schema.workspaceMember.role })
      .from(schema.workspaceMember)
      .innerJoin(schema.workspace, eq(schema.workspace.id, schema.workspaceMember.workspaceId))
      .where(eq(schema.workspaceMember.userId, me.user.id))
      .orderBy(asc(schema.workspace.name));
    return { workspaces: rows.map((r) => ({ ...r, active: r.id === me.workspaceId })) };
  });

  route(app, "switchWorkspace", async ({ body }, req, reply) => {
    const user = await requireSession(ctx, req);
    const [m] = await db
      .select({ id: schema.workspaceMember.workspaceId })
      .from(schema.workspaceMember)
      .where(and(eq(schema.workspaceMember.userId, user.id), eq(schema.workspaceMember.workspaceId, body.workspaceId)));
    if (!m) throw notFound("Workspace");
    setActiveWorkspace(reply, body.workspaceId);
    return { ok: true as const };
  });

  route(app, "renameWorkspace", async ({ body }, req) => {
    const me = await requireUser(ctx, req);
    requireRole(me, "admin", "rename the workspace");
    await db.update(schema.workspace).set({ name: body.name }).where(eq(schema.workspace.id, me.workspaceId));
    return { ok: true as const };
  });

  route(app, "getUsage", async (_i, req) => {
    const { workspaceId } = await requireUser(ctx, req);
    return getUsage(ctx, workspaceId);
  });

  function setActiveWorkspace(reply: FastifyReply, workspaceId: string) {
    const secure = env.WEB_URL.startsWith("https://") ? "; Secure" : "";
    reply.header(
      "set-cookie",
      `${ACTIVE_WORKSPACE_COOKIE}=${encodeURIComponent(workspaceId)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000${secure}`,
    );
  }

  // ---------- Team ----------

  const inviteUrl = (origin: string, id: string) => `${origin}/invite/${createLinkToken("invite", id, 1, secret)}`;

  const toInvite = (origin: string, i: typeof schema.workspaceInvite.$inferSelect) => ({
    id: i.id,
    email: i.email,
    role: i.role === "owner" ? ("admin" as const) : i.role,
    url: inviteUrl(origin, i.id),
    expiresAt: i.expiresAt.toISOString(),
    createdAt: i.createdAt.toISOString(),
  });

  route(app, "listMembers", async (_i, req) => {
    const { workspaceId } = await requireUser(ctx, req);
    const ws = await loadWorkspace(workspaceId);
    const [members, invites] = await Promise.all([
      db
        .select({
          userId: schema.user.id,
          name: schema.user.name,
          email: schema.user.email,
          role: schema.workspaceMember.role,
          joinedAt: schema.workspaceMember.createdAt,
        })
        .from(schema.workspaceMember)
        .innerJoin(schema.user, eq(schema.user.id, schema.workspaceMember.userId))
        .where(eq(schema.workspaceMember.workspaceId, workspaceId))
        .orderBy(asc(schema.workspaceMember.createdAt)),
      db
        .select()
        .from(schema.workspaceInvite)
        .where(
          and(
            eq(schema.workspaceInvite.workspaceId, workspaceId),
            isNull(schema.workspaceInvite.acceptedAt),
            gte(schema.workspaceInvite.expiresAt, new Date()),
          ),
        )
        .orderBy(desc(schema.workspaceInvite.createdAt)),
    ]);
    const origin = appOrigin(env, ws);
    return {
      members: members.map((m) => ({ ...m, joinedAt: m.joinedAt.toISOString() })),
      invites: invites.map((i) => toInvite(origin, i)),
    };
  });

  route(app, "inviteMember", async ({ body }, req) => {
    const me = await requireUser(ctx, req);
    requireRole(me, "admin", "invite people");
    const ws = await loadWorkspace(me.workspaceId);
    const [existing] = await db
      .select({ id: schema.user.id })
      .from(schema.workspaceMember)
      .innerJoin(schema.user, eq(schema.user.id, schema.workspaceMember.userId))
      .where(and(eq(schema.workspaceMember.workspaceId, me.workspaceId), eq(schema.user.email, body.email)));
    if (existing) throw new HttpError(409, "already_member", `${body.email} is already in this workspace`);

    // Re-inviting replaces the old invite (and doesn't use another seat).
    await db
      .delete(schema.workspaceInvite)
      .where(and(eq(schema.workspaceInvite.workspaceId, me.workspaceId), eq(schema.workspaceInvite.email, body.email)));
    assertCanInvite(await getUsage(ctx, me.workspaceId));

    const [invite] = await db
      .insert(schema.workspaceInvite)
      .values({
        workspaceId: me.workspaceId,
        email: body.email,
        role: body.role,
        invitedById: me.user.id,
        expiresAt: new Date(Date.now() + INVITE_TTL_MS),
      })
      .returning();
    return { invite: toInvite(appOrigin(env, ws), invite!) };
  });

  route(app, "revokeInvite", async ({ params }, req) => {
    const me = await requireUser(ctx, req);
    requireRole(me, "admin", "manage invites");
    const [row] = await db
      .delete(schema.workspaceInvite)
      .where(and(eq(schema.workspaceInvite.id, params.id), eq(schema.workspaceInvite.workspaceId, me.workspaceId)))
      .returning({ id: schema.workspaceInvite.id });
    if (!row) throw notFound("Invite");
    return { ok: true as const };
  });

  const findMember = async (workspaceId: string, userId: string) => {
    const [m] = await db
      .select()
      .from(schema.workspaceMember)
      .where(and(eq(schema.workspaceMember.workspaceId, workspaceId), eq(schema.workspaceMember.userId, userId)));
    if (!m) throw notFound("Member");
    return m;
  };
  const ownerCount = async (workspaceId: string) =>
    (
      await db
        .select({ id: schema.workspaceMember.userId })
        .from(schema.workspaceMember)
        .where(and(eq(schema.workspaceMember.workspaceId, workspaceId), eq(schema.workspaceMember.role, "owner")))
    ).length;

  route(app, "updateMemberRole", async ({ params, body }, req) => {
    const me = await requireUser(ctx, req);
    requireRole(me, "admin", "change roles");
    const target = await findMember(me.workspaceId, params.userId);
    if ((target.role === "owner" || body.role === "owner") && me.role !== "owner") {
      throw new HttpError(403, "forbidden", "Only owners can add or remove owners");
    }
    if (target.role === "owner" && body.role !== "owner" && (await ownerCount(me.workspaceId)) <= 1) {
      throw new HttpError(409, "last_owner", "Make someone else an owner first");
    }
    await db
      .update(schema.workspaceMember)
      .set({ role: body.role })
      .where(and(eq(schema.workspaceMember.workspaceId, me.workspaceId), eq(schema.workspaceMember.userId, params.userId)));
    return { ok: true as const };
  });

  route(app, "removeMember", async ({ params }, req) => {
    const me = await requireUser(ctx, req);
    const self = params.userId === me.user.id;
    if (!self) requireRole(me, "admin", "remove people");
    const target = await findMember(me.workspaceId, params.userId);
    if (target.role === "owner" && !self && me.role !== "owner") {
      throw new HttpError(403, "forbidden", "Only owners can remove an owner");
    }
    if (target.role === "owner" && (await ownerCount(me.workspaceId)) <= 1) {
      throw new HttpError(409, "last_owner", "A workspace needs an owner. Make someone else an owner first.");
    }
    await db
      .delete(schema.workspaceMember)
      .where(and(eq(schema.workspaceMember.workspaceId, me.workspaceId), eq(schema.workspaceMember.userId, params.userId)));
    return { ok: true as const };
  });

  const loadInvite = async (token: string) => {
    const parsed = verifyLinkToken("invite", token, secret);
    if (!parsed) throw notFound("Invite");
    const [row] = await db
      .select({ invite: schema.workspaceInvite, ws: schema.workspace })
      .from(schema.workspaceInvite)
      .innerJoin(schema.workspace, eq(schema.workspace.id, schema.workspaceInvite.workspaceId))
      .where(eq(schema.workspaceInvite.id, parsed.id));
    if (!row) throw notFound("Invite");
    return row;
  };

  route(app, "getInvite", async ({ params }, _req, reply) => {
    reply.header("cache-control", "no-store");
    const { invite, ws } = await loadInvite(params.token);
    return {
      workspaceName: ws.brandName && PLAN_LIMITS[ws.plan].whiteLabel ? ws.brandName : ws.name,
      email: invite.email,
      role: invite.role,
      expired: !!invite.acceptedAt || invite.expiresAt < new Date(),
      branding: await toBranding(ws, storage),
    };
  });

  route(app, "acceptInvite", async ({ body }, req, reply) => {
    const user = await requireSession(ctx, req);
    const { invite } = await loadInvite(body.token);
    if (invite.acceptedAt || invite.expiresAt < new Date()) {
      throw new HttpError(410, "invite_expired", "This invite has expired. Ask for a new one.");
    }
    if (invite.email.toLowerCase() !== user.email.toLowerCase()) {
      throw new HttpError(
        403,
        "wrong_account",
        `This invite is for ${invite.email}. Sign in with that email (you're signed in as ${user.email}).`,
      );
    }
    await db.transaction(async (tx) => {
      await tx
        .insert(schema.workspaceMember)
        .values({ workspaceId: invite.workspaceId, userId: user.id, role: invite.role })
        .onConflictDoNothing();
      await tx.update(schema.workspaceInvite).set({ acceptedAt: new Date() }).where(eq(schema.workspaceInvite.id, invite.id));
    });
    setActiveWorkspace(reply, invite.workspaceId);
    return { workspaceId: invite.workspaceId };
  });

  // ---------- Clients and brand kits ----------

  const findClient = async (workspaceId: string, id: string) => {
    const [row] = await db
      .select()
      .from(schema.client)
      .where(and(eq(schema.client.id, id), eq(schema.client.workspaceId, workspaceId)));
    if (!row) throw notFound("Client");
    return row;
  };
  const serializeClient = async (c: typeof schema.client.$inferSelect) => {
    const kit = parseBrandKit(c.brandKit);
    return toClient(c, kit.logoKey ? await storage.presignDownload(kit.logoKey, 24 * 3600) : null);
  };
  const validateKit = (workspaceId: string, kit: BrandKit) => {
    assertOwnAsset(workspaceId, kit.logoKey);
    assertOwnAsset(workspaceId, kit.fontKey);
    return brandKitSchema.parse(kit);
  };

  const validateProfile = (workspaceId: string, profile: BusinessProfile) => {
    assertOwnAsset(workspaceId, profile.logoKey);
    return profile;
  };

  route(app, "listClients", async (_i, req) => {
    const { workspaceId } = await requireUser(ctx, req);
    const rows = await db
      .select()
      .from(schema.client)
      .where(eq(schema.client.workspaceId, workspaceId))
      .orderBy(asc(schema.client.name));
    return { clients: await Promise.all(rows.map(serializeClient)) };
  });

  route(app, "createClient", async ({ body }, req) => {
    const me = await requireUser(ctx, req);
    requireRole(me, "admin", "add clients");
    assertCanAddClient(await getUsage(ctx, me.workspaceId));
    const [row] = await db
      .insert(schema.client)
      .values({
        workspaceId: me.workspaceId,
        name: body.name,
        brandKit: validateKit(me.workspaceId, body.brandKit ?? brandKitSchema.parse({})),
        businessProfile: body.businessProfile ? validateProfile(me.workspaceId, body.businessProfile) : null,
        ...(body.requireApproval !== undefined ? { requireApproval: body.requireApproval } : {}),
      })
      .returning();
    await syncBilling(me.workspaceId);
    return { client: await serializeClient(row!) };
  });

  route(app, "updateClient", async ({ params, body }, req) => {
    const me = await requireUser(ctx, req);
    requireRole(me, "admin", "edit clients");
    const existing = await findClient(me.workspaceId, params.id);
    const unarchiving = body.archived === false && existing.archivedAt !== null;
    if (unarchiving) assertCanAddClient(await getUsage(ctx, me.workspaceId));

    const [row] = await db
      .update(schema.client)
      .set({
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.brandKit !== undefined ? { brandKit: validateKit(me.workspaceId, body.brandKit) } : {}),
        ...(body.businessProfile !== undefined ? { businessProfile: validateProfile(me.workspaceId, body.businessProfile) } : {}),
        ...(body.requireApproval !== undefined ? { requireApproval: body.requireApproval } : {}),
        ...(body.archived !== undefined ? { archivedAt: body.archived ? (existing.archivedAt ?? new Date()) : null } : {}),
      })
      .where(eq(schema.client.id, existing.id))
      .returning();
    if (body.archived !== undefined && (existing.archivedAt !== null) !== body.archived) await syncBilling(me.workspaceId);
    return { client: await serializeClient(row!) };
  });

  route(app, "createBrandAssetUpload", async ({ body }, req) => {
    const me = await requireUser(ctx, req);
    requireRole(me, "admin", "upload brand files");
    const rule = ASSET_RULES[body.kind];
    if (body.sizeBytes > rule.maxBytes) {
      throw new HttpError(413, "too_large", `${body.kind === "logo" ? "Logos" : "Fonts"} must be under ${rule.maxBytes / 1024 ** 2} MB`);
    }
    if (!rule.ext.test(body.filename) || (rule.types && !(rule.types as readonly string[]).includes(body.contentType))) {
      throw new HttpError(
        400,
        "wrong_type",
        body.kind === "logo" ? "Logos must be PNG, JPEG or WebP (PNG with transparency looks best)" : "Fonts must be .ttf or .otf files",
      );
    }
    const key = storageKeys.brandAsset(me.workspaceId, crypto.randomUUID(), body.filename);
    const contentType = body.kind === "font" ? "application/octet-stream" : body.contentType;
    return { key, uploadUrl: await storage.presignUpload(key, contentType, 15 * 60) };
  });

  const reviewUrl = async (c: typeof schema.client.$inferSelect) => {
    const ws = await loadWorkspace(c.workspaceId);
    return `${appOrigin(env, ws)}/review/${createLinkToken("review", c.id, c.reviewLinkVersion, secret)}`;
  };

  route(app, "getClientReviewLink", async ({ params }, req) => {
    const me = await requireUser(ctx, req);
    return { url: await reviewUrl(await findClient(me.workspaceId, params.id)) };
  });

  route(app, "resetClientReviewLink", async ({ params }, req) => {
    const me = await requireUser(ctx, req);
    requireRole(me, "admin", "reset review links");
    const existing = await findClient(me.workspaceId, params.id);
    const [row] = await db
      .update(schema.client)
      .set({ reviewLinkVersion: existing.reviewLinkVersion + 1 })
      .where(eq(schema.client.id, existing.id))
      .returning();
    return { url: await reviewUrl(row!) };
  });

  // ---------- Approvals ----------

  const thumbs = (rows: (typeof schema.clip.$inferSelect)[]) =>
    Promise.all(rows.map(async (c) => (c.thumbnailKey ? await storage.presignDownload(c.thumbnailKey) : null)));

  route(app, "listApprovals", async (_i, req) => {
    const { workspaceId } = await requireUser(ctx, req);
    const rows = await db
      .select({ clip: schema.clip, videoTitle: schema.video.title, clientName: schema.client.name })
      .from(schema.clip)
      .innerJoin(schema.video, eq(schema.video.id, schema.clip.videoId))
      .leftJoin(schema.client, eq(schema.client.id, schema.clip.clientId))
      .where(and(eq(schema.clip.workspaceId, workspaceId), ne(schema.clip.approvalStatus, "not_requested")))
      .orderBy(desc(schema.clip.approvalUpdatedAt))
      .limit(300);
    const urls = await thumbs(rows.map((r) => r.clip));
    return {
      clips: rows.map((r, i) => ({ ...toClip(r.clip, urls[i]), videoTitle: r.videoTitle, clientName: r.clientName })),
    };
  });

  route(app, "requestApproval", async ({ body }, req) => {
    const me = await requireUser(ctx, req);
    assertFeature(await getUsage(ctx, me.workspaceId), "approvals");
    const clips = await db
      .select()
      .from(schema.clip)
      .where(and(eq(schema.clip.workspaceId, me.workspaceId), inArray(schema.clip.id, body.clipIds)));
    if (clips.length !== new Set(body.clipIds).size) throw notFound("Clip");
    const noClient = clips.find((c) => !c.clientId);
    if (noClient) {
      throw new HttpError(400, "no_client", `"${noClient.title}" isn't assigned to a client, so there's nobody to approve it`);
    }
    const updated = await db
      .update(schema.clip)
      .set({ approvalStatus: "pending", approvalNote: null, approvalBy: null, approvalUpdatedAt: new Date() })
      .where(
        and(
          eq(schema.clip.workspaceId, me.workspaceId),
          inArray(schema.clip.id, body.clipIds),
          ne(schema.clip.approvalStatus, "approved"),
        ),
      )
      .returning();
    const byId = new Map(updated.map((c) => [c.id, c]));
    const all = clips.map((c) => byId.get(c.id) ?? c);
    const urls = await thumbs(all);
    return { clips: all.map((c, i) => toClip(c, urls[i])) };
  });

  route(app, "setClipApproval", async ({ params, body }, req) => {
    const me = await requireUser(ctx, req);
    requireRole(me, "admin", "approve clips for a client");
    const clip = await decideClip(ctx, me.workspaceId, params.id, body.decision, me.user.name || me.user.email, body.note);
    if (!clip) throw notFound("Clip");
    return { clip: toClip(clip, (await thumbs([clip]))[0]) };
  });

  /** Resolves a review link to its client and workspace; 404 if reset, archived or forged. */
  const loadReview = async (token: string) => {
    const parsed = verifyLinkToken("review", token, secret);
    if (!parsed) throw notFound("Review page");
    const [row] = await db
      .select({ client: schema.client, ws: schema.workspace })
      .from(schema.client)
      .innerJoin(schema.workspace, eq(schema.workspace.id, schema.client.workspaceId))
      .where(eq(schema.client.id, parsed.id));
    if (!row || row.client.reviewLinkVersion !== parsed.version || row.client.archivedAt) throw notFound("Review page");
    return row;
  };

  const toReviewClip = async (c: typeof schema.clip.$inferSelect, videoTitle: string) => ({
    id: c.id,
    videoTitle,
    title: c.title,
    description: c.description,
    kind: c.kind,
    durationSec: Math.max(0, c.endSec - c.startSec),
    videoUrl: c.status === "ready" && c.outputKey ? await storage.presignDownload(c.outputKey, REVIEW_URL_TTL_SEC) : null,
    thumbnailUrl: c.thumbnailKey ? await storage.presignDownload(c.thumbnailKey, REVIEW_URL_TTL_SEC) : null,
    approvalStatus: c.approvalStatus,
    approvalNote: c.approvalNote,
    approvalBy: c.approvalBy,
    updatedAt: (c.approvalUpdatedAt ?? c.updatedAt).toISOString(),
  });

  route(app, "getReview", async ({ params }, _req, reply) => {
    reply.header("cache-control", "no-store");
    const { client, ws } = await loadReview(params.token);
    const rows = await db
      .select({ clip: schema.clip, videoTitle: schema.video.title })
      .from(schema.clip)
      .innerJoin(schema.video, eq(schema.video.id, schema.clip.videoId))
      .where(
        and(
          eq(schema.clip.workspaceId, ws.id),
          eq(schema.clip.clientId, client.id),
          ne(schema.clip.approvalStatus, "not_requested"),
        ),
      )
      .orderBy(desc(schema.clip.approvalUpdatedAt))
      .limit(100);
    const branding = await toBranding(ws, storage);
    return {
      clientName: client.name,
      agencyName: branding?.brandName ?? ws.name,
      branding,
      clips: await Promise.all(rows.map((r) => toReviewClip(r.clip, r.videoTitle))),
    };
  });

  route(app, "submitReview", async ({ params, body }, _req, reply) => {
    reply.header("cache-control", "no-store");
    const { client, ws } = await loadReview(params.token);
    const [row] = await db
      .select({ clip: schema.clip, videoTitle: schema.video.title })
      .from(schema.clip)
      .innerJoin(schema.video, eq(schema.video.id, schema.clip.videoId))
      .where(and(eq(schema.clip.id, body.clipId), eq(schema.clip.workspaceId, ws.id), eq(schema.clip.clientId, client.id)));
    if (!row || row.clip.approvalStatus === "not_requested") throw notFound("Clip");
    if (body.decision === "request_changes" && !body.note?.trim()) {
      throw new HttpError(400, "note_required", "Tell the team what to change");
    }
    const clip = await decideClip(ctx, ws.id, row.clip.id, body.decision, body.reviewerName, body.note);
    return { clip: await toReviewClip(clip!, row.videoTitle) };
  });

  // ---------- White-label ----------

  const whiteLabelOf = async (ws: typeof schema.workspace.$inferSelect) => {
    const domain = ws.customDomain;
    return {
      brandName: ws.brandName,
      logoKey: ws.brandLogoKey,
      logoUrl: ws.brandLogoKey ? await storage.presignDownload(ws.brandLogoKey, 24 * 3600) : null,
      accentColor: ws.brandAccentColor,
      hidePoweredBy: ws.hidePoweredBy,
      customDomain: domain,
      customDomainVerified: !!domain && !!ws.customDomainVerifiedAt,
      dns: domain
        ? {
            cname: env.CUSTOM_DOMAIN_CNAME_TARGET ? { host: domain, value: env.CUSTOM_DOMAIN_CNAME_TARGET } : null,
            txt: { host: `${DOMAIN_TXT_PREFIX}.${domain}`, value: domainVerificationValue(ws.id, secret) },
          }
        : null,
    };
  };

  const requireWhiteLabel = async (me: RequestUser) => {
    requireRole(me, "admin", "change branding");
    assertFeature(await getUsage(ctx, me.workspaceId), "whiteLabel");
  };

  route(app, "getWhiteLabel", async (_i, req) => {
    const { workspaceId } = await requireUser(ctx, req);
    return whiteLabelOf(await loadWorkspace(workspaceId));
  });

  route(app, "updateWhiteLabel", async ({ body }, req) => {
    const me = await requireUser(ctx, req);
    await requireWhiteLabel(me);
    assertOwnAsset(me.workspaceId, body.logoKey);
    const ws = await loadWorkspace(me.workspaceId);
    const domainChanged = body.customDomain !== undefined && body.customDomain !== ws.customDomain;
    if (domainChanged && body.customDomain) {
      const webHost = normalizeHost(new URL(env.WEB_URL).host);
      if (body.customDomain === webHost || body.customDomain.endsWith(`.${webHost}`)) {
        throw new HttpError(400, "invalid_domain", "Use a domain your agency owns");
      }
      const [taken] = await db
        .select({ id: schema.workspace.id })
        .from(schema.workspace)
        .where(and(eq(schema.workspace.customDomain, body.customDomain), ne(schema.workspace.id, ws.id)));
      if (taken) throw new HttpError(409, "domain_taken", "Another workspace already uses that domain");
    }
    const [row] = await db
      .update(schema.workspace)
      .set({
        ...(body.brandName !== undefined ? { brandName: body.brandName || null } : {}),
        ...(body.logoKey !== undefined ? { brandLogoKey: body.logoKey } : {}),
        ...(body.accentColor !== undefined ? { brandAccentColor: body.accentColor } : {}),
        ...(body.hidePoweredBy !== undefined ? { hidePoweredBy: body.hidePoweredBy } : {}),
        ...(domainChanged ? { customDomain: body.customDomain, customDomainVerifiedAt: null } : {}),
      })
      .where(eq(schema.workspace.id, ws.id))
      .returning();
    return whiteLabelOf(row!);
  });

  route(app, "verifyCustomDomain", async (_i, req) => {
    const me = await requireUser(ctx, req);
    await requireWhiteLabel(me);
    const ws = await loadWorkspace(me.workspaceId);
    if (!ws.customDomain) throw new HttpError(400, "no_domain", "Add a custom domain first");
    const domain = ws.customDomain;
    const problems: string[] = [];

    const expected = domainVerificationValue(ws.id, secret);
    const txt = await resolveTxt(`${DOMAIN_TXT_PREFIX}.${domain}`).catch(() => [] as string[][]);
    const txtOk = txt.some((parts) => parts.join("") === expected);
    if (!txtOk) problems.push(`TXT record ${DOMAIN_TXT_PREFIX}.${domain} not found yet (DNS changes can take up to an hour)`);

    if (env.CUSTOM_DOMAIN_CNAME_TARGET) {
      const target = normalizeHost(env.CUSTOM_DOMAIN_CNAME_TARGET);
      const cname = await resolveCname(domain).catch(() => [] as string[]);
      if (!cname.map(normalizeHost).includes(target)) problems.push(`${domain} should be a CNAME pointing to ${target}`);
    }

    const [row] = await db
      .update(schema.workspace)
      .set({ customDomainVerifiedAt: txtOk ? (ws.customDomainVerifiedAt ?? new Date()) : null })
      .where(eq(schema.workspace.id, ws.id))
      .returning();
    return { ...(await whiteLabelOf(row!)), problems };
  });

  route(app, "getPublicBranding", async ({ params }, _req, reply) => {
    reply.header("cache-control", "public, max-age=300");
    const ws = await workspaceByHost(db, params.host);
    return { branding: ws ? await toBranding(ws, storage) : null };
  });
}

