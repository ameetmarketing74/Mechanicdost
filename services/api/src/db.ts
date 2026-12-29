import pg from 'pg';
import { config } from './config.ts';
import { SUPABASE_CA } from './supabase-ca.ts';

// Amounts are bigint paise; they stay far below 2^53, so plain numbers are safe.
pg.types.setTypeParser(pg.types.builtins.INT8, Number);
pg.types.setTypeParser(pg.types.builtins.NUMERIC, Number);

export const pool = new pg.Pool({ connectionString: config.databaseUrl, max: config.databasePoolMax,
  ...(config.databaseSsl && { ssl: { ca: SUPABASE_CA } }) });
// A waiting connection the database closed is replaced by itself. Without this line it would stop the whole process.
pool.on('error', (error) => console.error('database connection lost', error.message));

export type Db = Pick<pg.PoolClient, 'query'>;
export type Row = Record<string, any>;

export async function many(db: Db, sql: string, params: unknown[] = []): Promise<Row[]> {
  return (await db.query(sql, params)).rows;
}
export async function one(db: Db, sql: string, params: unknown[] = []): Promise<Row | undefined> {
  return (await db.query(sql, params)).rows[0];
}

export async function tx<T>(fn: (db: Db) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    const result = await fn(client);
    await client.query('commit');
    return result;
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }
}
