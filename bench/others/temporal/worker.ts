// One worker process, killed and restarted by the harness. The Temporal server (the dev server from
// Temporal's own CLI image, in docker-compose.yml) is never killed: it holds the history.
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { Client, Connection, WorkflowNotFoundError } from '@temporalio/client';
import { NativeConnection, Worker } from '@temporalio/worker';
import * as activities from './activities';

const address = process.env.TEMPORAL_ADDRESS;
const taskQueue = 'refunds';
const client = new Client({ connection: await Connection.connect({ address }) });
const worker = await Worker.create({
  connection: await NativeConnection.connect({ address }),
  taskQueue,
  workflowsPath: fileURLToPath(new URL('./workflow.ts', import.meta.url)),
  activities,
  // Default 10 s: how long a workflow task waits for a dead worker before any worker may take it.
  stickyQueueScheduleToStartTimeout: '1 second',
});

createServer(async (req, res) => {
  const url = new URL(req.url!, 'http://x');
  if (url.pathname === '/run') {
    let s = '';
    for await (const c of req) s += c;
    const { messages, memory } = JSON.parse(s);
    await client.workflow.start('refundWorkflow', { taskQueue, workflowId: memory.thread, args: [messages[0].content] });
  }
  if (url.pathname === '/final') {
    const handle = client.workflow.getHandle(url.searchParams.get('thread')!);
    const text = await handle.describe().then(
      (d) => (d.status.name === 'COMPLETED' ? handle.result() : null),
      (e) => {
        if (e instanceof WorkflowNotFoundError) return null; // asked before the workflow started
        throw e;
      },
    );
    return res.end(JSON.stringify({ text }));
  }
  res.end('ok');
}).listen(Number(process.env.PORT));

await worker.run();
process.exit(0); // SIGTERM ends run(), but the server above would keep the process and its port.
