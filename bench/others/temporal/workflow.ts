// The refund agent as a Temporal workflow: a loop that asks the model and runs the tool it names.
// Every model answer and tool result is an activity, so it is in the workflow's history before the
// next step starts.
import { proxyActivities, workflowInfo } from '@temporalio/workflow';
import type * as activities from './activities';

// startToCloseTimeout is how long the server waits before it gives a dead worker's activity to the
// next one. 3 s keeps recovery in seconds; nothing here runs longer than half a second.
const { askModel, runTool } = proxyActivities<typeof activities>({ startToCloseTimeout: '3 seconds', retry: { initialInterval: '500 ms' } });

export async function refundWorkflow(message: string): Promise<string> {
  const results: activities.ToolResult[] = [];
  for (;;) {
    const step = await askModel(message, results);
    if (step.kind === 'text') return step.text;
    results.push({ toolName: step.toolName, value: await runTool(step, workflowInfo().workflowId) });
  }
}
