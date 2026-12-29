import { readdir, readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import type { PoolClient } from 'pg';
import { pool } from './db.ts';

const dir = new URL('../../../db/migrations/', import.meta.url);

export async function migrate() {
  const client = await pool.connect();
  try {
    await client.query('select pg_advisory_lock(727001)');
    await client.query('create table if not exists schema_migrations (name text primary key, applied_at timestamptz default now())');
    const done = new Set((await client.query('select name from schema_migrations')).rows.map((r) => r.name));
    for (const name of (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort()) {
      if (done.has(name)) continue;
      await client.query('begin');
      try {
        await client.query(await readFile(new URL(name, dir), 'utf8'));
        await client.query('insert into schema_migrations (name) values ($1)', [name]);
        await client.query('commit');
        console.log(`applied ${name}`);
      } catch (error) {
        await client.query('rollback');
        throw error;
      }
    }
    await closePublicApi(client);
  } finally {
    await client.query('select pg_advisory_unlock(727001)');
    client.release();
  }
}

/**
 * Supabase serves every table in "public" on a web API that anyone with the project's public key can call.
 * Only our API may read this data, so take those roles' access away. Runs after each migrate, to cover new tables.
 * Does nothing on other Postgres hosts. Our API connects as the tables' owner, which row level security lets through.
 */
async function closePublicApi(client: Pick<PoolClient, 'query'>) {
  await client.query(`do $$
    declare
      item record;
      web_roles text := (select string_agg(quote_ident(rolname), ', ') from pg_roles where rolname in ('anon', 'authenticated', 'service_role'));
    begin
      if web_roles is null then return; end if;
      for item in select c.oid::regclass as name from pg_class c
        where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and pg_get_userbyid(c.relowner) = current_user
      loop
        execute format('alter table %s enable row level security', item.name);
      end loop;
      execute 'revoke all on all tables in schema public from ' || web_roles;
      execute 'revoke all on all sequences in schema public from ' || web_roles;
      execute 'alter default privileges in schema public revoke all on tables from ' || web_roles;
      execute 'alter default privileges in schema public revoke all on sequences from ' || web_roles;
      execute 'alter default privileges in schema public revoke all on functions from ' || web_roles;
    end $$`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  await migrate();
  await pool.end();
}
