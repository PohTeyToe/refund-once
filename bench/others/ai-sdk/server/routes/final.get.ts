import { defineEventHandler } from 'nitro/h3';
import { getRun } from 'workflow/api';
import { db } from '../db';

export default defineEventHandler(async ({ url }) => {
  const { rows } = await db.query('select run_id from jobs where thread = $1', [url.searchParams.get('thread')]);
  const run = rows[0] && getRun<string>(rows[0].run_id);
  return { text: run && (await run.status) === 'completed' ? await run.returnValue : null };
});
