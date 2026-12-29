import { connectors, type Point } from './connectors/index.ts';
import { many, one, tx, type Db, type Row } from './db.ts';
import { conflict } from './errors.ts';
import { addEvent } from './events.ts';
import { notify, notifyDispatchers } from './notify.ts';
import { settings } from './pricing.ts';

const SHORTLIST = 10;
const ALERTS_PER_WAVE = 5;
const VOICE_DELAY_SECONDS = 15;
const MAX_MISSED_ALERTS = 5;

/** Someone on this job's side and this mechanic have blocked each other, so they never get a job together again. */
const blockedPair = (mechanic: string) => `exists (select 1 from user_blocks b
  where (b.blocker_id = ${mechanic} and b.blocked_id in (j.driver_id, j.created_by, (select owner_id from fleets f where f.id = j.fleet_id)))
     or (b.blocked_id = ${mechanic} and b.blocker_id in (j.driver_id, j.created_by, (select owner_id from fleets f where f.id = j.fleet_id))))`;

/** Mechanics who could take this job now, nearest first. `ignoreRadius` is for the ops desk's own search. */
export async function candidates(db: Db, job: Row, radiusKm: number, ignoreRadius = false, sameAsJob: string | null = null): Promise<Row[]> {
  return many(db,
    `select m.user_id as id, u.name, u.phone, m.garage_name, m.rating_avg, m.jobs_completed, m.online, m.night_available,
       st_y(at::geometry) as lat, st_x(at::geometry) as lng, st_distance(at, j.location) as straight_m,
       v.make = any(m.brands) as knows_brand,
       exists (select 1 from preferred_mechanics p where p.fleet_id = j.fleet_id and p.mechanic_id = m.user_id) as preferred
     from jobs j
     join vehicles v on v.id = j.vehicle_id
     cross join mechanic_profiles m
     join users u on u.id = m.user_id and u.blocked_at is null and u.deleted_at is null
     cross join lateral (select case when m.last_seen_at > now() - interval '2 hours'
       then coalesce(m.last_location, m.base) else m.base end as at) p
     where j.id = $1 and ($5::uuid is null or m.user_id = (select mechanic_id from jobs where id = $5)) and m.suspended_at is null and m.id_check = 'approved'
       and not ${blockedPair('m.user_id')}
       and (j.fault = 'other' or j.fault = any(m.skills))
       and st_dwithin(at, j.location, $2)
       and ($3 or (
         m.online
         and st_dwithin(at, j.location, m.radius_km * 1000)
         and (not j.night or m.night_available)
         and (m.shift_start is null or m.shift_end is null or m.shift_start = m.shift_end or
           case when m.shift_start < m.shift_end
             then (now() at time zone 'Asia/Kolkata')::time between m.shift_start and m.shift_end
             else (now() at time zone 'Asia/Kolkata')::time not between m.shift_end and m.shift_start end)
         and not exists (select 1 from dispatch_attempts a where a.job_id = j.id and a.mechanic_id = m.user_id)))
       and not exists (select 1 from jobs o where o.mechanic_id = m.user_id
         and o.status in ('accepted', 'en_route', 'arrived', 'estimate_sent', 'estimate_approved', 'repairing', 'work_done'))
     order by straight_m limit $4`, [job.id, radiusKm * 1000, ignoreRadius, ignoreRadius ? 25 : SHORTLIST, sameAsJob]);
}

export async function rank(job: Row, list: Row[]): Promise<Row[]> {
  const etas = await connectors.maps.eta(list.map((m) => ({ lat: m.lat, lng: m.lng })), job as unknown as Point);
  return list
    .map((m, i): Row => ({ ...m, ...etas[i]! }))
    // Minutes decide. A preferred mechanic, brand knowledge or a strong rating can outweigh a small gap.
    .sort((a, b) => score(a) - score(b));
}
const score = (m: Row) =>
  m.minutes - (m.preferred ? 15 : 0) - (m.knows_brand ? 4 : 0) - (m.jobs_completed >= 5 ? (m.rating_avg - 3) * 3 : 0);

/** Locks the job and starts its next wave, or hands it to the ops desk when all waves are used. */
export async function nextWave(jobId: string): Promise<void> {
  // Road times are fetched before the lock is taken, so a slow maps reply never blocks an accept.
  const preview = await tx(async (db) => {
    const job = await one(db,
      `select *, st_y(location::geometry) as lat, st_x(location::geometry) as lng from jobs where id = $1`, [jobId]);
    if (!job || job.status !== 'matching') return;
    const s = await settings(db);
    const radius = s.wave_radii_km[job.wave];
    // Under warranty the first call goes only to the mechanic who did the repair, from as far as we ever search.
    if (job.warranty && job.wave === 0) {
      const first = (await candidates(db, job, s.wave_radii_km.at(-1), false, job.rework_of));
      if (first.length > 0) return { job, radius, list: first };
    }
    return { job, radius, list: radius ? await candidates(db, job, radius) : [] };
  });
  if (!preview) return;
  const { job, radius } = preview;
  const ranked = (await rank(job, preview.list)).slice(0, ALERTS_PER_WAVE);

  await tx(async (db) => {
    const locked = await one(db, `select wave, number, driver_id, fleet_id, created_by from jobs
      where id = $1 and status = 'matching' and wave = $2 and (wave_ends_at is null or wave_ends_at <= now()) for update`, [jobId, job.wave]);
    if (!locked) return;
    await expirePending(db, jobId);

    if (radius === undefined) {
      await db.query(`update jobs set status = 'no_supply', wave_ends_at = null where id = $1`, [jobId]);
      await addEvent(db, jobId, 'no_supply');
      for (const person of await customers(db, locked)) await notify(db, person, 'no_supply', { jobId });
      await notifyDispatchers(db, locked.number, 'no mechanic accepted');
      return;
    }
    const s = await settings(db);
    // An empty wave does not make the driver wait: the next one starts on the worker's next pass.
    await db.query(`update jobs set wave = wave + 1, wave_ends_at = now() + make_interval(secs => $2) where id = $1`,
      [jobId, ranked.length > 0 ? s.wave_seconds : 0]);
    await addEvent(db, jobId, 'wave_started', null, { wave: job.wave + 1, radiusKm: radius, alerted: ranked.length });
    for (const m of ranked) await alert(db, jobId, m, job.wave + 1);
  });
}

async function alert(db: Db, jobId: string, m: Row, wave: number) {
  const attempt = await one(db,
    `insert into dispatch_attempts (job_id, mechanic_id, wave, distance_m, eta_minutes) values ($1, $2, $3, $4, $5)
     on conflict (job_id, mechanic_id) do nothing returning id`, [jobId, m.id, wave, m.distanceM, m.minutes]);
  if (!attempt) return;
  const data = { jobId, attempt: attempt.id, km: Math.round(m.distanceM / 1000), minutes: m.minutes };
  await notify(db, m.id, 'job_alert', data, { channels: ['push', 'sms'] });
  await notify(db, m.id, 'job_alert', data, { channels: ['voice'], delaySeconds: VOICE_DELAY_SECONDS });
}

async function expirePending(db: Db, jobId: string) {
  await db.query(
    `with missed as (
       update dispatch_attempts set response = 'expired', responded_at = now()
       where job_id = $1 and response = 'pending' returning mechanic_id)
     update mechanic_profiles m set missed_alerts = missed_alerts + 1,
       online = online and missed_alerts + 1 < $2
     from missed where m.user_id = missed.mechanic_id`, [jobId, MAX_MISSED_ALERTS]);
}

/** The people who asked for help: the driver, or whoever raised it for them, plus the fleet owner. */
export async function customers(db: Db, job: Row): Promise<string[]> {
  const owner = job.fleet_id && await one(db, 'select owner_id from fleets where id = $1', [job.fleet_id]);
  return [...new Set([job.driver_id ?? job.created_by, owner?.owner_id].filter(Boolean))] as string[];
}

export async function accept(db: Db, attemptId: string, mechanicId: string): Promise<string> {
  const attempt = await one(db, 'select * from dispatch_attempts where id = $1 and mechanic_id = $2', [attemptId, mechanicId]);
  // Someone who refused or dropped the job cannot take it back.
  if (!attempt || attempt.response === 'rejected') throw conflict('job_taken');
  // A weak network can repeat an accept that already worked.
  if (await one(db, 'select 1 from jobs where id = $1 and mechanic_id = $2', [attempt.job_id, mechanicId])) return attempt.job_id;
  await assign(db, attempt.job_id, mechanicId, attempt.distance_m, attempt.eta_minutes, ['matching'], mechanicId);
  return attempt.job_id;
}

/** Gives the job to one mechanic. The status check and row lock make the first accept win. */
export async function assign(
  db: Db, jobId: string, mechanicId: string, distanceM: number, minutes: number, from: string[], actorId: string,
) {
  // The block may be newer than the alert.
  if (await one(db, `select 1 from jobs j where j.id = $1 and ${blockedPair('$2')}`, [jobId, mechanicId])) throw conflict('job_taken');
  const job = await one(db,
    `update jobs set status = 'accepted', mechanic_id = $2, distance_m = $3, eta_minutes = $4,
       accepted_at = now(), wave_ends_at = null
     where id = $1 and status = any($5::job_status[]) returning *`, [jobId, mechanicId, distanceM, minutes, from])
    .catch((error) => {
      if (error.constraint === 'one_open_job_per_mechanic') throw conflict('mechanic_busy');
      throw error;
    });
  if (!job) throw conflict('job_taken');
  const manual = actorId !== mechanicId;
  await db.query(
    `insert into dispatch_attempts (job_id, mechanic_id, wave, manual, distance_m, eta_minutes, response, responded_at)
     values ($1, $2, $3, $4, $5, $6, 'accepted', now())
     on conflict (job_id, mechanic_id) do update set response = 'accepted', responded_at = now(), manual = excluded.manual`,
    [jobId, mechanicId, job.wave, manual, distanceM, minutes]);
  await db.query(`update dispatch_attempts set response = 'lost', responded_at = now() where job_id = $1 and response = 'pending'`, [jobId]);
  await db.query('update mechanic_profiles set missed_alerts = 0 where user_id = $1', [mechanicId]);
  await addEvent(db, jobId, 'accepted', actorId, { manual, minutes });
  const name = (await one(db, 'select name from users where id = $1', [mechanicId]))?.name ?? '';
  for (const person of await customers(db, job)) {
    await notify(db, person, 'mechanic_assigned', { jobId, name, minutes }, { channels: ['push', 'sms'] });
  }
  if (manual) await notify(db, mechanicId, 'job_assigned', { jobId, number: job.number }, { channels: ['push', 'sms'] });
}

export async function reject(db: Db, attemptId: string, mechanicId: string, reason?: string) {
  const attempt = await one(db,
    `update dispatch_attempts set response = 'rejected', reject_reason = $3, responded_at = now()
     where id = $1 and mechanic_id = $2 and response = 'pending' returning job_id`, [attemptId, mechanicId, reason ?? null]);
  if (!attempt) return;
  await db.query('update mechanic_profiles set missed_alerts = 0 where user_id = $1', [mechanicId]);
  // When everyone in the wave has said no, move on at once.
  await db.query(
    `update jobs set wave_ends_at = now() where id = $1 and status = 'matching'
       and not exists (select 1 from dispatch_attempts where job_id = $1 and response = 'pending')`, [attempt.job_id]);
}

/** Puts a job back into matching, for example after a mechanic cancels or the driver chooses to keep waiting. */
export async function restart(db: Db, jobId: string, from: string[], actorId: string, reason: string) {
  const job = await one(db,
    `update jobs set status = 'matching', mechanic_id = null, accepted_at = null, arrived_at = null, eta_minutes = null,
       distance_m = null, wave = 0, wave_ends_at = null
     where id = $1 and status = any($2::job_status[]) returning *`, [jobId, from]);
  if (!job) throw conflict('wrong_status');
  // Mechanics who missed the alert can be asked again. Those who refused or dropped the job are not.
  await db.query(`delete from dispatch_attempts where job_id = $1 and response in ('expired', 'lost')`, [jobId]);
  await addEvent(db, jobId, 'search_restarted', actorId, { reason });
  return job;
}
