import type { User } from './auth.ts';
import { many, one, type Db, type Row } from './db.ts';
import { conflict, notFound } from './errors.ts';
import { FINISHED } from './jobs.ts';
import { notifyDispatchers } from './notify.ts';

export const REASONS = ['abuse', 'threat', 'sexual', 'fraud', 'spam', 'other'] as const;

/** Everyone but our own team who is on this job or has written in its chat. */
async function people(db: Db, job: Row): Promise<Row[]> {
  return many(db,
    `select u.id, u.name, case u.id when $2::uuid then 'driver' when $4::uuid then 'owner' else 'mechanic' end as role
     from users u where u.deleted_at is null and (u.id in ($2, $3::uuid, $4)
       or exists (select 1 from messages m where m.job_id = $1 and m.sender_id = u.id) and not exists (select 1 from staff s where s.user_id = u.id))
     order by role, u.id = $3 desc`,
    [job.id, job.driver_id ?? job.created_by, job.mechanic_id, job.owner_id]);
}

async function around(db: Db, job: Row, user: User) {
  return {
    others: (await people(db, job)).filter((p) => p.id !== user.id),
    blocks: await many(db, 'select blocker_id, blocked_id from user_blocks where blocker_id = $1 or blocked_id = $1', [user.id]),
  };
}

/** Messages this person may see. A block hides the other side: all of it for the one who blocked, what came later for both. */
const VISIBLE = `m.removed_at is null and not exists (select 1 from user_blocks b
  where (b.blocker_id = $2 and b.blocked_id = m.sender_id) or (b.blocker_id = m.sender_id and b.blocked_id = $2 and b.created_at <= m.created_at))`;

export async function chat(db: Db, job: Row, user: User) {
  const { others, blocks } = await around(db, job, user);
  const messages = await many(db,
    `select m.id, m.body, m.media_id, m.created_at, m.sender_id, u.name as sender, md.content_type
     from messages m join users u on u.id = m.sender_id left join media md on md.id = m.media_id
     where m.job_id = $1 and ${VISIBLE} order by m.id`, [job.id, user.id]);
  return {
    messages,
    people: others.map((p) => ({ ...p, blocked: blocks.some((b) => b.blocked_id === p.id) })),
    can_write: canReach(user, others, blocks),
    finished: FINISHED.includes(job.status),
  };
}

/**
 * Messages are for the other side of the repair: the driver at the truck, or the mechanic. When a block stands between
 * those two the chat closes, even if a truck owner could still read it, so nobody waits for an answer that cannot come.
 */
function canReach(user: User, others: Row[], blocks: Row[]) {
  const target = others.find((p) => p.role === (user.app === 'mechanic' ? 'driver' : 'mechanic'));
  return !target || !blocks.some((b) => b.blocker_id === target.id || b.blocked_id === target.id);
}

/** Says that the chat is closed instead of losing the message, because the sender may be waiting for help. */
export async function checkCanWrite(db: Db, job: Row, user: User) {
  const { others, blocks } = await around(db, job, user);
  if (!canReach(user, others, blocks)) throw conflict('chat_closed');
}

async function personOnJob(db: Db, job: Row, user: User, otherId: string) {
  const other = (await people(db, job)).find((p) => p.id === otherId && p.id !== user.id);
  if (!other) throw notFound();
  return other;
}

/**
 * Stops messages and new jobs between two people. A job they already share goes on: steps, calls and payment keep
 * working, and the ops desk hears about it so that it can send someone else.
 */
export async function block(db: Db, job: Row, user: User, otherId: string) {
  const other = await personOnJob(db, job, user, otherId);
  const added = await one(db, 'insert into user_blocks (blocker_id, blocked_id) values ($1, $2) on conflict do nothing returning 1 as ok', [user.id, other.id]);
  if (!added) return;
  await db.query(`delete from preferred_mechanics p using fleets f where f.id = p.fleet_id
    and ((f.owner_id = $1 and p.mechanic_id = $2) or (f.owner_id = $2 and p.mechanic_id = $1))`, [user.id, other.id]);
  if (!FINISHED.includes(job.status) && [user.id, other.id].includes(job.mechanic_id)) {
    await notifyDispatchers(db, job.number, user.app === 'mechanic' ? 'mechanic blocked the customer' : 'customer blocked the mechanic');
  }
}

export async function report(db: Db, job: Row, user: User, input: { userId: string; messageId?: number; reason: string; note?: string }) {
  await personOnJob(db, job, user, input.userId);
  if (input.messageId && !await one(db, 'select 1 from messages where id = $1 and job_id = $2 and sender_id = $3', [input.messageId, job.id, input.userId])) throw notFound();
  const added = await one(db,
    `insert into user_reports (job_id, reporter_id, reported_id, message_id, reason, note) values ($1, $2, $3, $4, $5, $6) on conflict do nothing returning id`,
    [job.id, user.id, input.userId, input.messageId ?? null, input.reason, input.note ?? null]);
  if (added) await notifyDispatchers(db, job.number, 'someone was reported in the chat');
}
