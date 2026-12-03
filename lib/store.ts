import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Pool } from 'pg';
import type { Room } from './poker';

export type Credentials = { id: string; session: string; recovery: string };
export type RoomState = { room: Room; credentials: Credentials[]; receipts: string[] };
type Stored = { version: number; state: RoomState };
const globals = globalThis as typeof globalThis & { feltPool?: Pool; feltLocal?: DatabaseSync };

function postgres() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required in production.');
  return globals.feltPool ??= new Pool({
    connectionString: process.env.DATABASE_URL, max: 2, idleTimeoutMillis: 4_000,
    connectionTimeoutMillis: 8_000, allowExitOnIdle: true,
  }).on('error', (error) => console.error('Idle database connection closed:', error.message));
}

function sqlite() {
  if (process.env.DATABASE_URL || process.env.VERCEL || (process.env.NODE_ENV === 'production' && process.env.POKER_LOCAL_DB !== '1')) return null;
  if (!globals.feltLocal) {
    const folder = resolve('.felt');
    mkdirSync(folder, { recursive: true });
    const db = new DatabaseSync(resolve(folder, 'rooms.sqlite'));
    db.exec(`PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS poker_rooms (code TEXT PRIMARY KEY, version INTEGER NOT NULL DEFAULT 1, state TEXT NOT NULL)`);
    globals.feltLocal = db;
  }
  return globals.feltLocal;
}

export async function readRoom(code: string): Promise<Stored | null> {
  const db = sqlite();
  if (db) {
    const row = db.prepare('SELECT version, state FROM poker_rooms WHERE code = ?').get(code);
    return row ? { version: Number(row.version), state: JSON.parse(String(row.state)) } : null;
  }
  const result = await postgres().query<Stored>('SELECT version, state FROM poker_rooms WHERE code = $1', [code]);
  return result.rows[0] ?? null;
}

type RoomView = { version: number; viewer: string | null; room: Room | null };

export async function readRoomView(code: string, session: string, since: string | null): Promise<RoomView | null> {
  if (sqlite()) {
    const row = await readRoom(code);
    if (!row) return null;
    const viewer = row.state.credentials.find((entry) => entry.session === session)?.id ?? null;
    return { version: row.version, viewer, room: viewer && String(row.version) !== since ? row.state.room : null };
  }
  const result = await postgres().query<RoomView>(`
    SELECT version, seat.viewer,
           CASE WHEN seat.viewer IS NOT NULL AND version::text IS DISTINCT FROM $3 THEN state->'room' END AS room
    FROM poker_rooms
    LEFT JOIN LATERAL (
      SELECT credential->>'id' AS viewer
      FROM jsonb_array_elements(state->'credentials') AS credential
      WHERE credential->>'session' = $2
    ) AS seat ON true
    WHERE code = $1
  `, [code, session, since]);
  return result.rows[0] ?? null;
}

export async function insertRoom(code: string, state: RoomState) {
  const serialized = JSON.stringify(state);
  const db = sqlite();
  if (db) return db.prepare('INSERT OR IGNORE INTO poker_rooms (code, state) VALUES (?, ?)').run(code, serialized).changes === 1;
  const result = await postgres().query('INSERT INTO poker_rooms (code, state) VALUES ($1, $2) ON CONFLICT DO NOTHING', [code, serialized]);
  return result.rowCount === 1;
}

export async function updateRoom(code: string, version: number, state: RoomState) {
  const serialized = JSON.stringify(state);
  const db = sqlite();
  if (db) return db.prepare('UPDATE poker_rooms SET state = ?, version = version + 1 WHERE code = ? AND version = ?').run(serialized, code, version).changes === 1;
  const result = await postgres().query('UPDATE poker_rooms SET state = $1, version = version + 1 WHERE code = $2 AND version = $3', [serialized, code, version]);
  return result.rowCount === 1;
}
