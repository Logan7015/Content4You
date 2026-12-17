import { createDb } from "@c4y/db";
import { createAuth } from "./auth.js";
import { loadEnv } from "./env.js";
import { createQueues } from "./lib/queue.js";
import { createStorage } from "./lib/storage.js";
import { buildServer } from "./server.js";

const env = loadEnv();
const db = createDb(env.DATABASE_URL);
const ctx = {
  env,
  db,
  auth: createAuth(db, env),
  storage: createStorage(env),
  queues: createQueues(env.REDIS_URL),
};

if (env.NODE_ENV === "development") {
  await ctx.storage.ensureBucket(env.WEB_URL).catch((e: Error) => {
    console.warn(`Could not prepare storage bucket (is \`pnpm infra:up\` running?): ${e.message}`);
  });
}

const app = await buildServer(ctx);
await app.listen({ port: env.API_PORT, host: "0.0.0.0" });

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, async () => {
    await app.close();
    await ctx.queues.close();
    process.exit(0);
  });
}
