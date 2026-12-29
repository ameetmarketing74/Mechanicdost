import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { newSession, readLink, signLink } from './auth.ts';
import { config } from './config.ts';
import { one, pool, tx, type Db } from './db.ts';
import { AppError, gone, invalid } from './errors.ts';

/** Sign-in for CRM staff: email and password. Passwords are only ever chosen by their owner, through a one-time link. */

const COST = { N: 32_768, r: 8, p: 3 };
const LINK_HOURS = 24, TRIES = 10;

const derive = (password: string, salt: Buffer, { N, r, p }: typeof COST) => new Promise<Buffer>((resolve, reject) =>
  scrypt(password.normalize('NFKC'), salt, 32, { N, r, p, maxmem: 256 * N * r }, (error, key) => error ? reject(error) : resolve(key)));

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return ['scrypt', COST.N, COST.r, COST.p, salt.toString('base64url'), (await derive(password, salt, COST)).toString('base64url')].join('$');
}

async function matches(password: string, hash: string) {
  const [, N, r, p, salt, key] = hash.split('$');
  const expected = Buffer.from(key!, 'base64url');
  return timingSafeEqual(expected, await derive(password, Buffer.from(salt!, 'base64url'), { N: Number(N), r: Number(r), p: Number(p) }));
}
/** Compared when there is no such account, so the time taken does not reveal which emails exist. */
const nobody = hashPassword(randomBytes(16).toString('hex'));

export async function signInStaff(email: string, password: string) {
  // Count the try before comparing, so parallel guesses cannot get past the limit.
  const staff = await one(pool,
    `update staff s set
       login_tries = case when login_tries_since < now() - interval '15 minutes' then 1 else login_tries + 1 end,
       login_tries_since = case when login_tries_since < now() - interval '15 minutes' then now() else login_tries_since end
     from users u where u.id = s.user_id and s.email = $1 and s.active and u.blocked_at is null and u.deleted_at is null
     returning s.user_id, s.password_hash, s.login_tries`, [email]);
  if (staff && staff.login_tries > TRIES) throw new AppError(429, 'too_many_tries');
  const right = await matches(password, staff?.password_hash ?? await nobody);
  if (!staff?.password_hash || !right) throw new AppError(401, 'wrong_login');
  await pool.query('update staff set login_tries = 0 where user_id = $1', [staff.user_id]);
  return newSession(staff.user_id, 'admin');
}

// The signature covers the present password, so a link stops working once it has been used.
const linkKind = (staff: { email: string; password_hash: string | null }) => `staff-password:${staff.email}:${staff.password_hash ?? ''}`;

/** A link that lets one staff member choose their password. Whoever holds it can sign in as them, so show it once and never log it. */
export async function passwordLink(db: Db, userId: string) {
  const staff = await one(db, 'select email, password_hash from staff where user_id = $1 and active and email is not null', [userId]);
  if (!staff) throw invalid('no_access');
  // After the #, so the token never reaches a server log.
  return `${config.crmUrl}/set-password#${signLink(linkKind(staff as any), userId, LINK_HOURS)}`;
}

export async function setPassword(token: string, password: string) {
  const userId = z.uuid().safeParse(token.split('.')[0]).data;
  const staff = userId && await one(pool, 'select email, password_hash from staff where user_id = $1 and active and email is not null', [userId]);
  if (!staff) throw gone();
  readLink(linkKind(staff as any), token);
  const hash = await hashPassword(password);
  await tx(async (db) => {
    const saved = await one(db,
      `update staff set password_hash = $2, login_tries = 0 where user_id = $1 and password_hash is not distinct from $3 returning user_id`,
      [userId, hash, staff.password_hash]);
    if (!saved) throw gone();
    await db.query(`delete from sessions where user_id = $1 and app = 'admin'`, [userId]);
  });
}

/** Makes this email an administrator and returns a one-time link to choose the password. Run it again if the password is lost. */
export async function seedAdmin(db: Db, email: string) {
  let staff = (await db.query(`update staff set role = 'admin', active = true where email = $1 returning user_id`, [email])).rows[0];
  if (!staff) {
    const { rows } = await db.query(`insert into users (name, language, roles) values ('Admin', 'en', '{staff}') returning id`);
    staff = (await db.query(`insert into staff (user_id, email, role) values ($1, $2, 'admin') returning user_id`, [rows[0].id, email])).rows[0];
  }
  return passwordLink(db, staff.user_id);
}
