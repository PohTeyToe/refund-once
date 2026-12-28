# `mastra worker build` fails on ioredis's optional `supports-color`; `mastra build` passes

Not filed upstream. Searched open and closed issues for "supports-color" and "worker build" on 2026-12-12; no match.
Checked again on 2026-12-27: the CLI released with core 1.91.0 (1.44.1) fails the same way.

## Versions

- `mastra` (CLI) 1.43.0
- `@mastra/core` 1.89.0, `@mastra/redis` 1.4.16, `@mastra/redis-streams` 0.10.0
- `ioredis` 5.11.1, Node 24.23.0, Linux x64

## Minimal repro

`src/mastra/index.ts`:

```ts
import { Mastra } from '@mastra/core/mastra';
import { RedisServerCache } from '@mastra/redis';
import { RedisStreamsPubSub } from '@mastra/redis-streams';
import { Redis } from 'ioredis';

export const mastra = new Mastra({
  pubsub: new RedisStreamsPubSub({ url: process.env.REDIS_URL! }),
  cache: new RedisServerCache({ client: new Redis(process.env.REDIS_URL!) }),
});
```

This is the split-process setup from the Workers page.

```bash
npx mastra build                                     # succeeds
npx mastra worker build --output-dir .mastra/worker  # fails
```

The second command stops with:

```
Mastra wasn't able to build your project, We couldn't load "supports-color" from "ioredis".
Make sure "supports-color" is installed or add `supports-color` to your externals.
```

## Expected

Both builds bundle the same project the same way. Either `mastra worker build` treats optional
dependencies of `debug` (pulled in by ioredis) as `mastra build` does, or the Workers page shows the
`externals` line next to the split-process example.

## Workaround

```ts
export const mastra = new Mastra({
  // ...
  bundler: { externals: ['supports-color'] },
});
```
