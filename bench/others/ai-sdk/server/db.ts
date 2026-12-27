// Which workflow run belongs to which of the bench's threads.
import pg from 'pg';

export const db = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
await db.query('create table if not exists jobs (thread text primary key, run_id text not null)');
