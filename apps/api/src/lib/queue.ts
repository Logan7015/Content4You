import { Queue } from "bullmq";
import { Redis } from "ioredis";
import { QUEUES, type JobPayloads } from "@c4y/shared";

type QueueName = keyof JobPayloads;

export function createQueues(redisUrl: string) {
  const connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
  const queues = new Map<QueueName, Queue>();
  const get = (name: QueueName) => {
    let q = queues.get(name);
    if (!q) {
      q = new Queue(name, { connection });
      queues.set(name, q);
    }
    return q;
  };

  return {
    enqueue<N extends QueueName>(name: N, data: JobPayloads[N], opts?: { delayMs?: number; jobId?: string }) {
      return get(name).add(name, data, {
        delay: opts?.delayMs,
        jobId: opts?.jobId,
        attempts: 3,
        backoff: { type: "exponential", delay: 30_000 },
        removeOnComplete: 1000,
        removeOnFail: 5000,
      });
    },
    async close() {
      await Promise.all([...queues.values()].map((q) => q.close()));
      connection.disconnect();
    },
  };
}

export type Queues = ReturnType<typeof createQueues>;
export { QUEUES };
