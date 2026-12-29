import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import type { FastifyRequest } from 'fastify';
import { config } from './config.ts';
import { connectors } from './connectors/index.ts';
import { verifyGoogle, type GooglePerson } from './connectors/google.ts';
import { many, one, pool, tx, type Db } from './db.ts';
import { AppError, conflict, forbidden, invalid, unavailable } from './errors.ts';

export type App = 'driver' | 'mechanic' | 'admin';
export type StaffRole = 'admin' | 'dispatcher' | 'verifier' | 'finance' | 'sales';
export interface User {
  id: string; phone: string | null; name: string | null; language: 'hi' | 'en'; roles: string[]; app: App; staffRole?: StaffRole;
}

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
const hmac = (value: string) => createHmac('sha256', config.secret).update(value).digest('base64url');
const SESSION_DAYS: Record<App, number> = { driver: 180, mechanic: 180, admin: 1 };

export async function requestOtp(phone: string) {
  if (!config.smsLogin) throw forbidden();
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
  if (!config.smsLogin) throw forbidden();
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

  // The number on a Google account was only typed in, perhaps with a mistake. It must not open that account.
  if (await one(pool, 'select 1 from users where phone = $1 and firebase_uid is not null and phone_verified_at is null', [phone])) throw conflict('use_google');

  const user = await one(pool,
    `insert into users (phone, roles, phone_verified_at) values ($1, $2, now())
     on conflict (phone) do update set phone_verified_at = coalesce(users.phone_verified_at, now()), roles =
       (select array_agg(distinct r) from unnest(users.roles || excluded.roles) r)
     returning id, blocked_at`, [phone, app === 'mechanic' ? ['mechanic'] : []]);
  if (user!.blocked_at) throw new AppError(403, 'account_blocked');
  if (app === 'mechanic') {
    await pool.query('insert into mechanic_profiles (user_id) values ($1) on conflict do nothing', [user!.id]);
  }
  return newSession(user!.id, app);
}

async function googlePerson(token: string): Promise<GooglePerson> {
  if (config.testLogin && token.startsWith('test:')) {
    const email = token.slice(5).toLowerCase();
    return { uid: `test:${email}`, email };
  }
  if (!config.firebaseProjectId) throw forbidden();
  const person = await verifyGoogle(token, config.firebaseProjectId)
    .catch((error) => { console.error('google sign-in could not be checked', error); throw unavailable('google_down'); });
  if (!person) throw new AppError(401, 'google_failed');
  return person;
}

/** Sign in with Google. Someone new has no mobile number yet, and adds it next with `setPhone`. */
export async function signInGoogle(token: string, app: Exclude<App, 'admin'>) {
  const person = await googlePerson(token);
  const user = (await one(pool,
    `insert into users (firebase_uid, email, roles) values ($1, $2, $3)
     on conflict (firebase_uid) do update set email = excluded.email, roles =
       (select coalesce(array_agg(distinct r), '{}') from unnest(users.roles || excluded.roles) r)
     returning id, blocked_at`, [person.uid, person.email, app === 'mechanic' ? ['mechanic'] : []]))!;
  if (user.blocked_at) throw new AppError(403, 'account_blocked');
  if (app === 'mechanic') await pool.query('insert into mechanic_profiles (user_id) values ($1) on conflict do nothing', [user.id]);
  return newSession(user.id, app);
}

/**
 * Saves the mobile number someone typed. Nobody has checked it, so it never opens a record that is already there:
 * that needs the join code, which the truck owner or the helpline gives to the right person.
 */
export async function setPhone(user: User, phone: string, code?: string) {
  if (phone === user.phone) return;
  // Counted before comparing and outside the transaction below, so failed tries stay counted.
  const known = await one(pool, `select id, firebase_uid, phone_verified_at, join_code_hash, join_code_expires_at > now() and join_code_tries < 5 as open,
    exists(select 1 from staff where user_id = users.id) as staff from users where phone = $1 and id <> $2`, [phone, user.id]);
  if (known) {
    // Someone who already uses the app keeps their own record.
    if (user.phone) throw conflict('phone_taken');
    if (!known.open) throw conflict(known.firebase_uid || known.phone_verified_at || known.staff ? 'phone_taken' : 'phone_known');
    if (!code) throw conflict('phone_known');
    const tried = await one(pool, `update users set join_code_tries = join_code_tries + 1 where id = $1 and join_code_tries < 5 and join_code_expires_at > now() returning join_code_hash`, [known.id]);
    const expected = Buffer.from(hmac(`join:${known.id}:${code}`));
    if (!tried?.join_code_hash || !timingSafeEqual(expected, Buffer.from(tried.join_code_hash))) throw new AppError(401, 'wrong_code');
  }
  await tx(async (db) => {
    if (!known) {
      const changed = await db.query('update users set phone = $2, phone_verified_at = null where id = $1 and firebase_uid is not null', [user.id, phone])
        .catch((error) => { throw error.code === '23505' ? conflict('phone_taken') : error; });
      if (changed.rowCount === 0) throw forbidden();
      return;
    }
    // The new sign-in moves over to the record that was already there. A person without a number has nothing else yet.
    const fresh = await one(db, 'select firebase_uid, email, roles::text[] as roles, language from users where id = $1 and phone is null for update', [user.id]);
    const used = fresh && await db.query('update users set join_code_hash = null, join_code_expires_at = null where id = $1 and join_code_hash is not null', [known.id]);
    if (!fresh || used!.rowCount === 0) throw conflict('phone_taken');
    await db.query('delete from sessions where user_id = $1', [known.id]);
    await db.query('update sessions set user_id = $2 where user_id = $1', [user.id, known.id]);
    await db.query('update consents set user_id = $2 where user_id = $1', [user.id, known.id]);
    await db.query('delete from mechanic_profiles where user_id = $1', [user.id]);
    await db.query('delete from users where id = $1', [user.id]);
    await db.query(`update users set firebase_uid = $2, email = $3, language = $4, push_token = null,
      roles = array(select distinct r from unnest(roles || $5::user_role[]) r) where id = $1`, [known.id, fresh.firebase_uid, fresh.email, fresh.language, fresh.roles]);
    if (fresh.roles.includes('mechanic')) await db.query('insert into mechanic_profiles (user_id) values ($1) on conflict do nothing', [known.id]);
  });
}

/** A new code for taking over this record. Shown once to the person who asked for it, who passes it on. */
export async function joinCode(db: Db, userId: string) {
  const code = String(randomInt(100_000, 1_000_000));
  await db.query(`update users set join_code_hash = $2, join_code_tries = 0, join_code_expires_at = now() + interval '30 days' where id = $1`, [userId, hmac(`join:${userId}:${code}`)]);
  return code;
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

/** `newcomer` lets in someone who has not typed a mobile number yet. Everything else waits for it. */
export async function currentUser(request: FastifyRequest, app?: App, newcomer = false): Promise<User> {
  const token = bearer(request);
  const row = token && await one(pool,
    `select u.id, u.phone, u.name, u.language, u.roles::text[] as roles, s.app, st.role as staff_role
     from sessions s join users u on u.id = s.user_id
     left join staff st on st.user_id = u.id and st.active and s.app = 'admin'
     where s.token_hash = $1 and s.expires_at > now() and u.blocked_at is null and u.deleted_at is null`, [sha256(token)]);
  if (!row) throw new AppError(401, 'signed_out');
  if (app && row.app !== app) throw forbidden();
  if (!row.phone && row.app !== 'admin' && !newcomer) throw forbidden('phone_needed');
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
    `update users set phone = 'deleted:' || id, firebase_uid = null, email = null, join_code_hash = null, name = null, push_token = null, deleted_at = now() where id = $1`, [userId]);
  await db.query('update mechanic_profiles set online = false, base = null, last_location = null, upi_id = null, address = null, gstin = null, gateway_vendor_id = null where user_id = $1', [userId]);
  await db.query('delete from mechanic_expenses where mechanic_id = $1', [userId]);
  await db.query('delete from bill_shares where sent_by = $1 or to_user = $1', [userId]);
  await db.query('delete from vehicle_papers where vehicle_id in (select id from vehicles where created_by = $1 and fleet_id is null)', [userId]);
  await db.query('update vehicles set driver_id = null where driver_id = $1', [userId]);
  await db.query('delete from user_blocks where blocker_id = $1 or blocked_id = $1', [userId]);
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
