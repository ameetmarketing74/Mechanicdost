import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { buildApp } from '../src/app.ts';
import { pool, type Db } from '../src/db.ts';
import { migrate } from '../src/migrate.ts';
import { seedBase } from '../src/seed.ts';
import { hashPassword, seedAdmin } from '../src/staff.ts';

export const HERE = { lat: 28.09, lng: 76.62 };
export const ADMIN = 'admin@example.com', PASSWORD = 'a long test password';
const adminHash = hashPassword(PASSWORD);
export let app: FastifyInstance;

export async function reset() {
  if (!process.env.DATABASE_URL!.endsWith('_test')) throw new Error('refusing to wipe a database that is not a test one');
  if (!app) {
    // Built from the migrations each time, so tests always see the current tables.
    await pool.query('drop schema public cascade; create schema public');
    await migrate();
    app = await buildApp();
  }
  await pool.query(`do $$ begin execute (select 'truncate ' || string_agg(quote_ident(tablename), ', ') || ' cascade' from pg_tables
    where schemaname = 'public' and tablename not in ('schema_migrations', 'spatial_ref_sys')); end $$`);
  await pool.query('insert into settings default values');
  await seedBase(pool as unknown as Db);
  await seedAdmin(pool as unknown as Db, ADMIN);
  await pool.query('update staff set password_hash = $1', [await adminHash]);
  // Fixed night window, so results do not depend on when the tests run.
  await pool.query(`update settings set night_start = '00:00', night_end = '00:00'`);
}

let n = 0;
export const nextPhone = () => `+9198${String(++n).padStart(8, '0')}`;

export class Client {
  token = '';
  id = '';
  phone: string;
  ip = `10.0.${(++n >> 8) & 255}.${n & 255}`;
  constructor(phone: string) { this.phone = phone; }
  async raw(method: string, url: string, body?: unknown, headers: Record<string, string> = {}) {
    const response = await app.inject({
      method: method as 'GET', remoteAddress: this.ip, url: `/v1${url}`,
      headers: { ...(this.token && { authorization: `Bearer ${this.token}` }), ...headers },
      ...(body !== undefined && { payload: body as object }),
    });
    const json = response.headers['content-type']?.toString().includes('json');
    return { status: response.statusCode, body: json ? response.json() : response.body };
  }
  async ok(method: string, url: string, body?: unknown, headers?: Record<string, string>) {
    const r = await this.raw(method, url, body, headers);
    if (r.status !== 200) throw new Error(`${method} ${url} -> ${r.status} ${JSON.stringify(r.body)}`);
    return r.body;
  }
}

export async function signIn(as: 'driver' | 'mechanic', phone = nextPhone()) {
  const c = new Client(phone);
  await c.ok('POST', '/auth/otp', { phone });
  c.token = (await c.ok('POST', '/auth/verify', { phone, code: '123456', app: as })).token;
  c.id = (await c.ok('GET', '/me')).id;
  return c;
}

export async function signInStaff(email = ADMIN, password = PASSWORD) {
  const c = new Client('');
  c.token = (await c.ok('POST', '/auth/staff', { email, password })).token;
  c.id = (await c.ok('GET', '/me')).id;
  return c;
}

export async function driver() {
  const c = await signIn('driver');
  await c.ok('PATCH', '/me', { name: 'Ramesh', roles: ['driver'] });
  const vehicle = await c.ok('POST', '/vehicles', { registration: `HR55A${String(1000 + ++n)}`, make: 'Tata', class: 'hcv' });
  return { c, vehicle };
}

export async function photo(c: Client, kind: string, jobId?: string) {
  return (await c.ok('POST', `/media?kind=${kind}${jobId ? `&jobId=${jobId}` : ''}`, Buffer.from('fake-image'), { 'content-type': 'image/jpeg' })).id as string;
}

export async function mechanic(admin: Client, at = HERE, extra: object = {}) {
  const c = await signIn('mechanic');
  await c.ok('PATCH', '/mechanic/profile', { name: `Mechanic ${n}`, base: at, radiusKm: 50, skills: ['tyre', 'brake'], brands: ['Tata'], nightAvailable: true, upiId: 'mechanic@upi', ...extra });
  for (const kind of ['pan', 'address_proof']) await c.ok('POST', '/mechanic/documents', { kind, mediaId: await photo(c, 'kyc') });
  for (const doc of await admin.ok('GET', '/admin/documents')) await admin.ok('POST', `/admin/documents/${doc.id}`, { approve: true });
  await c.ok('POST', '/mechanic/online', { online: true });
  return c;
}

export const sos = (vehicleId: string, extra: object = {}) => ({ clientKey: randomUUID(), vehicleId, fault: 'tyre', ...HERE, ...extra });
export const endWave = (id: string) => pool.query(`update jobs set wave_ends_at = now() - interval '1 second' where id = $1`, [id]);
