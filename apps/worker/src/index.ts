import { Worker, type Job } from "bullmq";
import { Redis } from "ioredis";
import { createDb } from "@c4y/db";
import { QUEUES, type GenerateAdsJob, type PublishPostJob, type RegenerateShortsJob, type RenderClipJob, type VideoPipelineJob } from "@c4y/shared";
import { loadEnv } from "./env.js";
import { runVideoPipeline } from "./pipeline/index.js";
import { regenerateShorts } from "./pipeline/regenerateShorts.js";
import { renderClip } from "./pipeline/render.js";
import { publishPost } from "./publish/index.js";
import { generateAds } from "./ads/index.js";
import { createStorage } from "./storage.js";

const env = loadEnv();
const db = createDb(env.DATABASE_URL);
const storage = createStorage(env);
const connection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
const log = (msg: string) => console.log(`[worker] ${msg}`);

const workers = [
  new Worker<VideoPipelineJob>(
    QUEUES.videoPipeline,
    (job: Job<VideoPipelineJob>) => runVideoPipeline({ env, db, storage, log }, job.data.videoId, { shortClipSec: job.data.shortClipSec }),
    { connection, concurrency: env.WORKER_CONCURRENCY, lockDuration: 10 * 60_000 },
  ),
  new Worker<RegenerateShortsJob>(
    QUEUES.regenerateShorts,
    (job: Job<RegenerateShortsJob>) => regenerateShorts({ env, db, storage, log }, job.data.videoId, job.data.shortClipSec),
    { connection, concurrency: env.WORKER_CONCURRENCY, lockDuration: 10 * 60_000 },
  ),
  new Worker<RenderClipJob>(
    QUEUES.renderClip,
    (job: Job<RenderClipJob>) => renderClip({ env, db, storage, log }, job.data.clipId),
    { connection, concurrency: env.WORKER_CONCURRENCY, lockDuration: 5 * 60_000 },
  ),
  new Worker<PublishPostJob>(
    QUEUES.publishPost,
    (job: Job<PublishPostJob>) => publishPost({ env, db, storage, log }, job),
    // Uploads and platform-side processing can take several minutes.
    { connection, concurrency: env.PUBLISH_CONCURRENCY, lockDuration: 10 * 60_000 },
  ),
  new Worker<GenerateAdsJob>(
    QUEUES.generateAds,
    (job: Job<GenerateAdsJob>) => generateAds({ env, db, storage, log }, job.data.batchId),
    // Up to 6 ideas x 2 pictures, each up to a minute or two.
    { connection, concurrency: env.WORKER_CONCURRENCY, lockDuration: 15 * 60_000 },
  ),
];

for (const w of workers) {
  w.on("failed", (job, err) => log(`${w.name} job ${job?.id} failed: ${err.message}`));
  w.on("completed", (job) => log(`${w.name} job ${job.id} done`));
}
log(`listening on ${workers.map((w) => w.name).join(", ")}`);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, async () => {
    await Promise.all(workers.map((w) => w.close()));
    connection.disconnect();
    process.exit(0);
  });
}
