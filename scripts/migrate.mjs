import { readFile } from 'node:fs/promises';
import pg from 'pg';

if (!process.env.DATABASE_URL) {
  throw new Error('Set DATABASE_URL before running the PostgreSQL migration.');
}
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  await client.query(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));
  console.log('Poker room storage is ready.');
} finally {
  await client.end();
}
