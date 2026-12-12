// The same refund agent, deployed with Mastra's VercelDeployer. Scripted model, no key,
// no database: the default in-memory storage and the in-process mock store, so anyone can
// call it and watch issue_refund fire against the mock. No kill hooks run here.
//   npx mastra build --dir src/vercel   ->  .vercel/output (Build Output API v3)
import { Mastra } from '@mastra/core/mastra';
import { InMemoryStore } from '@mastra/core/storage';
import { VercelDeployer } from '@mastra/deployer-vercel';
import { createRefundAgent } from '../agent/agent';

export const mastra = new Mastra({
  agents: { refundAgent: createRefundAgent({ engine: 'default', memory: false }) },
  storage: new InMemoryStore(),
  deployer: new VercelDeployer({ studio: true, maxDuration: 30 }),
  bundler: { externals: ['supports-color'] },
});
