// Resets a workflow to just before the model was asked for the refund, as an operator would with
// `temporal workflow reset`. Temporal starts a new run from that point in the history.
import { randomUUID } from 'node:crypto';
import { Client, Connection } from '@temporalio/client';

const connection = await Connection.connect({ address: process.env.TEMPORAL_ADDRESS });
const client = new Client({ connection });
const workflowId = process.argv[2];
const { events } = await client.workflow.getHandle(workflowId).fetchHistory();
// The model is asked for the lookup first and for the refund second.
const asked = events!.filter((e) => e.activityTaskScheduledEventAttributes?.activityType?.name === 'askModel')[1];
await connection.workflowService.resetWorkflowExecution({
  namespace: 'default',
  workflowExecution: { workflowId },
  reason: 'restart from an older saved state',
  requestId: randomUUID(),
  workflowTaskFinishEventId: asked.activityTaskScheduledEventAttributes!.workflowTaskCompletedEventId,
});
await connection.close();
