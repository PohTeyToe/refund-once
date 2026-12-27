import { defineEventHandler } from 'nitro/h3';
import { start } from 'workflow/api';
import { db } from '../db';
import { refundAgent } from '../../workflows/refund';

export default defineEventHandler(async ({ req }) => {
  const { messages, memory } = (await req.json()) as { messages: { content: string }[]; memory: { thread: string } };
  const run = await start(refundAgent, [messages[0].content, memory.thread]);
  await db.query('insert into jobs (thread, run_id) values ($1, $2)', [memory.thread, run.runId]);
  return 'ok';
});
