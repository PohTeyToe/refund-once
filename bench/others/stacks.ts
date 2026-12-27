// The frameworks the harness can run besides Mastra. To add one:
//   1. A worker: one process on $PORT with GET /health, POST /run ({messages, memory: {thread}}) and
//      GET /final?thread= ({text}, null until the run has ended). When it starts, it resumes every run
//      it had not finished, the way its framework's docs say to.
//   2. Its model step is respond() from src/agent/scripted-model.ts and its tools are lookupOrder,
//      issueRefund and sendReply from src/agent/refund.ts. The guards and kill points come with them.
//   3. An entry here, a name in src/guards.ts and the framework in .github/workflows/measure.yml.
// A worker in another language can't import those files. It needs its own copy of the kill points
// (src/agent/hooks.ts) and the guards, and test/ has the payment service's rules to hold it to.
import { readFileSync } from 'node:fs';

type Stack = {
  worker: string[];
  /** The packages under test and their installed versions, logged with every stack. */
  versions: () => Record<string, string>;
  /** Only for a framework that doesn't keep its state in Postgres: puts the run named in the last
   *  argument back to where it was before the model was asked for the refund. */
  rewind?: string[];
};

const node = (file: string) => [process.execPath, '--import', 'tsx', `others/${file}`];
const npm = (...names: string[]) => () =>
  Object.fromEntries(names.map((n) => [n, JSON.parse(readFileSync(`others/node_modules/${n}/package.json`, 'utf8')).version as string]));

export const OTHERS: Record<string, Stack | undefined> = {
  langgraph: {
    worker: node('langgraph/worker.ts'),
    versions: npm('@langchain/langgraph', '@langchain/langgraph-checkpoint-postgres', '@langchain/core'),
  },
  temporal: {
    worker: node('temporal/worker.ts'),
    versions: npm('@temporalio/worker', '@temporalio/workflow', '@temporalio/activity', '@temporalio/client'),
    rewind: node('temporal/rewind.ts'),
  },
};
