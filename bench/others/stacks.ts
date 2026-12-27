// The frameworks the harness can run besides Mastra. To add one:
//   1. Its setup. In Python, an agent.py with boot(), run() and final() (see python/worker.py). In
//      TypeScript, a server on $PORT with GET /health, POST /run ({messages, memory: {thread}}) and GET
//      /final?thread= ({text}, null until the run has ended). When it starts it resumes every run it had
//      not finished, the way its framework's docs say to.
//   2. Its model is harness/model-server.ts, which speaks OpenAI's Chat Completions format: set
//      modelServer and the framework's own client finds it through OPENAI_BASE_URL. Its tools are
//      lookupOrder, issueRefund and sendReply from src/agent/refund.ts, or the same in python/refund.py.
//      The guards and kill points come with them.
//   3. An entry here, a name in src/guards.ts and the framework in .github/workflows/measure.yml.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

type Stack = {
  worker: string[];
  env?: Record<string, string>;
  /** Run once on the empty database, before the worker starts. */
  prepare?: string[];
  /** The packages under test and their installed versions, logged with every stack. */
  versions: () => Record<string, string>;
  /** Only for a framework that doesn't keep its state in Postgres: puts the run named in the last
   *  argument back to where it was before the model was asked for the refund. */
  rewind?: string[];
  modelServer?: boolean;
};

const node = (file: string, ...args: string[]) => [process.execPath, '--import', 'tsx', `others/${file}`, ...args];
const npm = (dir: string, ...names: string[]) => () =>
  Object.fromEntries(names.map((n) => [n, JSON.parse(readFileSync(`${dir}/node_modules/${n}/package.json`, 'utf8')).version as string]));

export const venv = (dir: string) => `others/${dir}/.venv/bin/python`;
const python = (dir: string, ...packages: string[]): Stack => ({
  worker: [venv(dir), 'others/python/worker.py', `others/${dir}`],
  modelServer: true,
  versions: () =>
    JSON.parse(
      execFileSync(venv(dir), ['-c', 'import sys, json, importlib.metadata as m; print(json.dumps({p + " (Python)": m.version(p) for p in sys.argv[1:]}))', ...packages], { encoding: 'utf8' }),
    ),
});

export const OTHERS: Record<string, Stack | undefined> = {
  langgraph: {
    worker: node('langgraph/worker.ts'),
    versions: npm('others', '@langchain/langgraph', '@langchain/langgraph-checkpoint-postgres', '@langchain/core'),
  },
  temporal: {
    worker: node('temporal/worker.ts'),
    versions: npm('others', '@temporalio/worker', '@temporalio/workflow', '@temporalio/activity', '@temporalio/client'),
    rewind: node('temporal/rewind.ts', 'askModel'),
  },
  crewai: {
    ...python('crewai', 'crewai'),
    // Telemetry off: nothing in the bench calls out.
    env: { CREWAI_DISABLE_TELEMETRY: 'true', OTEL_SDK_DISABLED: 'true' },
    // Its checkpoints are files. The latest one is always from before the last model call.
    rewind: [venv('crewai'), 'others/crewai/rewind.py'],
  },
  'pydantic-ai': python('pydantic-ai', 'pydantic-ai-slim', 'pydantic-ai-harness', 'dbos'),
  'openai-agents': {
    ...python('openai-agents', 'openai-agents', 'temporalio-openai-agents', 'temporalio'),
    env: { OPENAI_AGENTS_DISABLE_TRACING: '1' },
    rewind: node('temporal/rewind.ts', 'invoke_model_activity'),
  },
  'ai-sdk': {
    worker: [process.execPath, 'others/ai-sdk/.output/server/index.mjs'],
    modelServer: true,
    env: { WORKFLOW_TARGET_WORLD: '@workflow/world-postgres', WORKFLOW_POSTGRES_JOB_LOCK_STALE_SECONDS: '30' },
    prepare: ['npx', '--prefix', 'others/ai-sdk', '--package=@workflow/world-postgres', 'bootstrap'],
    versions: npm('others/ai-sdk', 'ai', '@ai-sdk/workflow', 'workflow', '@workflow/world-postgres', '@ai-sdk/openai'),
  },
};
