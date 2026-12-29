import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import type { FastifyRequest } from 'fastify';
import { config } from './config.ts';
import { connectors } from './connectors/index.ts';
import { many, one, pool, type Db } from './db.ts';
import { AppError, forbidden, invalid } from './errors.ts';

export type App = 'driver' | 'mechanic' | 'admin';
export type StaffRole = 'admin' | 'dispatcher' | 'verifier' | 'finance' | 'sales';
export interface User {
  id: string; phone: string | null; name: string | null; language: 'hi' | 'en'; roles: string[]; app: App; staffRole?: StaffRole;
}

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
const hmac = (value: string) => createHmac('sha256', config.secret).update(value).digest('base64url');
const SESSION_DAYS: Record<App, number> = { driver: 180, mechanic: 180, admin: 1 };

export async function requestOtp(phone: string) {
  const recent = await one(pool,
    `select count(*) as n from otp_codes where phone = $1 and created_at > now() - interval '10 minutes'`, [phone]);
  if (recent!.n >= 3) throw new AppError(429, 'too_many_codes');
  const reviewer = config.reviewLogin?.[0] === phone;
  // Staff accounts never get a fixed code.
  if (reviewer && await one(pool, 'select 1 from staff s join users u on u.id = s.user_id where u.phone = $1', [phone])) throw forbidden();
  const code = reviewer ? config.reviewLogin![1] : config.testOtp ?? String(randomInt(100_000, 1_000_000));
  await pool.query(`insert into otp_codes (phone, code_hash, expires_at) values ($1, $2, now() + interval '10 minutes')`,
    [phone, hmac(`${phone}:${code}`)]);
  if (!reviewer) await connectors.sms.send(phone, `${code} is your MechanicDost login code. Do not share it.`, 'login_code');
}

export async function verifyOtp(phone: string, code: string, app: Exclude<App, 'admin'>) {
  // Count the attempt before comparing, so parallel guesses cannot get past the limit.
  const otp = await one(pool,
    `update otp_codes set attempts = attempts + 1
     where id = (select id from otp_codes where phone = $1 order by created_at desc, id desc limit 1)
       and used_at is null and expires_at > now() and attempts < 5
     returning id, code_hash`, [phone]);
  const expected = Buffer.from(hmac(`${phone}:${code}`));
  if (!otp || !timingSafeEqual(expected, Buffer.from(otp.code_hash))) throw new AppError(401, 'wrong_code');
  const used = await pool.query('update otp_codes set used_at = now() where id = $1 and used_at is null', [otp.id]);
  if (used.rowCount === 0) throw new AppError(401, 'wrong_code');

  const user = await one(pool,
    `insert into users (phone, roles) values ($1, $2)
     on conflict (phone) do update set roles =
       (select array_agg(distinct r) from unnest(users.roles || excluded.roles) r)
     returning id, blocked_at`, [phone, app === 'mechanic' ? ['mechanic'] : []]);
  if (user!.blocked_at) throw new AppError(403, 'account_blocked');
  if (app === 'mechanic') {
    await pool.query('insert into mechanic_profiles (user_id) values ($1) on conflict do nothing', [user!.id]);
  }
  return newSession(user!.id, app);
}

export async function newSession(userId: string, app: App) {
  const token = randomBytes(32).toString('base64url');
  await pool.query(`insert into sessions (token_hash, user_id, app, expires_at) values ($1, $2, $3, now() + make_interval(days => $4))`,
    [sha256(token), userId, app, SESSION_DAYS[app]]);
  return token;
}

function bearer(request: FastifyRequest) {
  const header = request.headers.authorization;
  return header?.startsWith('Bearer ') ? header.slice(7) : undefined;
}

export async function currentUser(request: FastifyRequest, app?: App): Promise<User> {
  const token = bearer(request);
  const row = token && await one(pool,
    `select u.id, u.phone, u.name, u.language, u.roles::text[] as roles, s.app, st.role as staff_role
     from sessions s join users u on u.id = s.user_id
     left join staff st on st.user_id = u.id and st.active and s.app = 'admin'
     where s.token_hash = $1 and s.expires_at > now() and u.blocked_at is null and u.deleted_at is null`, [sha256(token)]);
  if (!row) throw new AppError(401, 'signed_out');
  if (app && row.app !== app) throw forbidden();
  const { staff_role, ...user } = row;
  return { ...user, staffRole: staff_role ?? undefined } as User;
}

/** Staff access. Admins pass every check. */
export async function currentStaff(request: FastifyRequest, ...roles: StaffRole[]): Promise<User> {
  const user = await currentUser(request, 'admin');
  if (!user.staffRole) throw forbidden();
  if (user.staffRole !== 'admin' && roles.length > 0 && !roles.includes(user.staffRole)) throw forbidden();
  return user;
}

export async function signOut(request: FastifyRequest) {
  const token = bearer(request);
  if (!token) return;
  // Alerts stop reaching a phone that has signed out.
  await pool.query(`with gone as (delete from sessions where token_hash = $1 returning user_id)
    update users set push_token = null where id in (select user_id from gone)`, [sha256(token)]);
}

export async function deleteAccount(db: Db, userId: string) {
  const open = await many(db,
    `select 1 from jobs where (driver_id = $1 or mechanic_id = $1)
       and status not in ('paid', 'closed', 'cancelled', 'tow_required') limit 1`, [userId]);
  if (open.length > 0) throw invalid('open_job');
  // Money from online payments that the company still has to pass on.
  if (((await one(db, 'select sum(amount_paise) as paise from commission_ledger where mechanic_id = $1', [userId]))?.paise ?? 0) < 0) throw invalid('payout_due');
  // Job and invoice records stay for accounts; the person is no longer identifiable from the user row.
  await db.query(
    `update users set phone = 'deleted:' || id, name = null, push_token = null, deleted_at = now() where id = $1`, [userId]);
  await db.query('update mechanic_profiles set online = false, base = null, last_location = null, upi_id = null, address = null, gstin = null, gateway_vendor_id = null where user_id = $1', [userId]);
  await db.query('delete from mechanic_expenses where mechanic_id = $1', [userId]);
  await db.query('delete from bill_shares where sent_by = $1 or to_user = $1', [userId]);
  await db.query('delete from vehicle_papers where vehicle_id in (select id from vehicles where created_by = $1 and fleet_id is null)', [userId]);
  await db.query('update vehicles set driver_id = null where driver_id = $1', [userId]);
  await db.query('delete from sessions where user_id = $1', [userId]);
}

/** Signed link tokens, for example an owner's estimate link sent by SMS. */
export function signLink(kind: string, id: string, hours: number) {
  const expires = Math.floor(Date.now() / 1000) + hours * 3600;
  return `${id}.${expires}.${hmac(`${kind}:${id}:${expires}`)}`;
}
export function readLink(kind: string, token: string): string {
  const [id, expires, signature] = token.split('.');
  const expected = Buffer.from(hmac(`${kind}:${id}:${expires}`));
  const given = Buffer.from(signature ?? '');
  if (expected.length !== given.length || !timingSafeEqual(expected, given) || Number(expires) * 1000 < Date.now()) {
    throw new AppError(410, 'link_expired');
  }
  return id!;
}
