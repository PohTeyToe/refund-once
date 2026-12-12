// The bench's Mastra instance. One build serves every process; env picks the config.
//   BENCH_CONFIG=single  default engine, PostgresStore, durable recovery on boot.
//   BENCH_CONFIG=split   evented agent, RedisStreamsPubSub, PostgresStore, RedisServerCache.
//                        The API runs with MASTRA_WORKERS=false, each worker with
//                        MASTRA_WORKERS=orchestration (set by the harness).
import { Mastra } from '@mastra/core/mastra';
import { OrchestrationWorker } from '@mastra/core/worker';
import { PostgresStore } from '@mastra/pg';
import { RedisServerCache } from '@mastra/redis';
import { RedisStreamsPubSub } from '@mastra/redis-streams';
import { Redis } from 'ioredis';
import { createRefundAgent } from '../agent/agent';

const split = process.env.BENCH_CONFIG === 'split';
const num = (name: string, fallback: number) => Number(process.env[name] ?? fallback);

// Lowered from the 60 s / 30 s / 10 s defaults so a run recovers in seconds.
// reclaimIdleMs stays above the worker heartbeat, as the RedisStreamsPubSub docs require.
export const TIMINGS = {
  reclaimIdleMs: num('BENCH_RECLAIM_IDLE_MS', 8000),
  reclaimIntervalMs: num('BENCH_RECLAIM_INTERVAL_MS', 1000),
  leaseRenewIntervalMs: num('BENCH_LEASE_RENEW_MS', 2000),
};

const storage = new PostgresStore({ id: 'mastra-storage', connectionString: process.env.DATABASE_URL! });

export const mastra = new Mastra({
  agents: { refundAgent: createRefundAgent({ engine: split ? 'evented' : 'default', memory: true }) },
  storage,
  recovery: { durableAgents: 'auto' },
  // `mastra worker build` (CLI 1.43.0) fails without this: "We couldn't load
  // supports-color from ioredis". `mastra build` does not need it. See findings/.
  bundler: { externals: ['supports-color'] },
  ...(split
    ? {
        pubsub: new RedisStreamsPubSub({
          url: process.env.REDIS_URL!,
          keyPrefix: 'refund-once',
          reclaimIdleMs: TIMINGS.reclaimIdleMs,
          reclaimIntervalMs: TIMINGS.reclaimIntervalMs,
        }),
        cache: new RedisServerCache({ client: new Redis(process.env.REDIS_URL!) }, { keyPrefix: 'refund-once:cache:' }),
        workers: [new OrchestrationWorker({ leaseRenewIntervalMs: TIMINGS.leaseRenewIntervalMs })],
      }
    : {}),
});
