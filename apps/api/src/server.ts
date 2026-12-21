import Fastify from "fastify";
import cors from "@fastify/cors";
import type { AppContext } from "./context.js";
import { HttpError } from "./lib/http.js";
import { coreRoutes } from "./routes/core.js";
import { videoRoutes } from "./routes/videos.js";
import { clipRoutes } from "./routes/clips.js";
import { integrationRoutes } from "./routes/integrations.js";
import { agencyRoutes } from "./routes/agency.js";
import { adRoutes } from "./routes/ads.js";

export async function buildServer(ctx: AppContext) {
  const app = Fastify({
    logger:
      ctx.env.NODE_ENV === "development"
        ? { transport: { target: "pino-pretty", options: { ignore: "pid,hostname" } } }
        : ctx.env.NODE_ENV !== "test",
    bodyLimit: 1024 * 1024, // videos never pass through the API; they go straight to storage
  });

  await app.register(cors, { origin: [ctx.env.WEB_URL], credentials: true });

  // Better Auth handles everything under /api/auth/*
  app.route({
    method: ["GET", "POST"],
    url: "/api/auth/*",
    handler: async (req, reply) => {
      const url = new URL(req.url, ctx.env.API_URL);
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) if (v) headers.append(k, String(v));
      const res = await ctx.auth.handler(
        new Request(url, {
          method: req.method,
          headers,
          body: req.body && req.method !== "GET" ? JSON.stringify(req.body) : undefined,
        }),
      );
      reply.status(res.status);
      res.headers.forEach((value, key) => {
        if (key.toLowerCase() !== "set-cookie") reply.header(key, value);
      });
      const cookies = res.headers.getSetCookie();
      if (cookies.length) reply.header("set-cookie", cookies);
      return reply.send(res.body ? await res.text() : null);
    },
  });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof HttpError) {
      return reply.status(err.status).send({ error: { code: err.code, message: err.message } });
    }
    const status = (err as { statusCode?: number }).statusCode;
    if (status && status < 500) {
      return reply.status(status).send({ error: { code: "bad_request", message: (err as Error).message } });
    }
    req.log.error(err);
    return reply.status(500).send({ error: { code: "internal", message: "Something went wrong" } });
  });

  coreRoutes(app, ctx);
  videoRoutes(app, ctx);
  clipRoutes(app, ctx);
  integrationRoutes(app, ctx);
  agencyRoutes(app, ctx);
  adRoutes(app, ctx);

  return app;
}
