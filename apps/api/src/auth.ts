import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { schema, type Db } from "@c4y/db";
import { trustedOriginsLoader } from "./branding.js";
import type { Env } from "./env.js";
import { createMailer } from "./lib/email.js";
import { RESET_LINK_MINUTES, resetPasswordSender } from "./passwordReset.js";

/**
 * Better Auth: email + password, plus Google when GOOGLE_CLIENT_ID is set.
 * Routes are served under /api/auth/* (see server.ts).
 * Every new user gets their own workspace (one business = one workspace).
 */
export function createAuth(db: Db, env: Env) {
  const mailer = createMailer(env);
  return betterAuth({
    baseURL: env.API_URL,
    basePath: "/api/auth",
    secret: env.BETTER_AUTH_SECRET,
    // WEB_URL plus agencies' verified custom domains (white-label).
    trustedOrigins: trustedOriginsLoader(db, env),
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
      },
    }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      // Without a mailer, requesting a reset answers 400 RESET_PASSWORD_DISABLED.
      sendResetPassword: mailer ? resetPasswordSender(db, env, mailer) : undefined,
      resetPasswordTokenExpiresIn: RESET_LINK_MINUTES * 60,
      revokeSessionsOnPasswordReset: true,
    },
    socialProviders:
      env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
        ? { google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET } }
        : {},
    databaseHooks: {
      user: {
        create: {
          after: async (created) => {
            await db.transaction(async (tx) => {
              const [ws] = await tx
                .insert(schema.workspace)
                .values({ name: `${created.name || created.email.split("@")[0]}'s workspace` })
                .returning();
              await tx.insert(schema.workspaceMember).values({ workspaceId: ws!.id, userId: created.id, role: "owner" });
            });
          },
        },
      },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
