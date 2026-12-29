import { many, one, pool, tx } from './db.ts';
import { customers, nextWave } from './dispatch.ts';
import { addEvent } from './events.ts';
import { notify, notifyDispatchers, sendDue } from './notify.ts';
import { checkOrders } from './payments.ts';

/** Short tick: alert waves and outgoing messages. Safe to run in several processes. */
export async function tick() {
  const due = await many(pool,
    `select id from jobs where status = 'matching' and (wave_ends_at is null or wave_ends_at <= now()) order by created_at limit 50`);
  await Promise.all(due.map((job) => nextWave(job.id).catch((error) => console.error('wave failed', job.id, error))));
  await checkOrders();
  await sendDue();
}

/** For hosting without a worker: keeps going until nothing is due, so a search with no mechanics nearby moves on at once. */
export async function runDue(maxMs = 20_000) {
  const end = Date.now() + maxMs;
  do await tick();
  while (await workDue() && Date.now() < end && await new Promise((resolve) => setTimeout(resolve, 300, true)));
}
/** Keep the same as the check in db/vercel/schedule.sql. */
const workDue = async () => (await one(pool, `select exists (select 1 from jobs where status = 'matching' and (wave_ends_at is null or wave_ends_at <= now()))
  or exists (select 1 from notifications where status = 'queued' and send_after <= now()) as due`))!.due as boolean;

/** Slow tick: warnings and clean-up. */
export async function housekeeping() {
  await lateMechanics();
  await ewayWarnings();
  await truckReminders();
  await pool.query(
    `update jobs j set status = 'closed', closed_at = now() where status = 'paid'
       and completed_at < now() - interval '24 hours'
       and not exists (select 1 from disputes d where d.job_id = j.id and d.status = 'open')`);
  await pool.query(
    `delete from location_pings where created_at < now() - make_interval(days => (select location_retention_days from settings))`);
  await pool.query(`delete from otp_codes where created_at < now() - interval '1 day'`);
  await pool.query('delete from sessions where expires_at < now()');
}

/** Papers are announced 30, 7 and 1 days before they expire and on the day itself; services three days ahead. Only in the daytime. */
async function truckReminders() {
  const hour = Number(new Date().toLocaleString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', hour12: false }));
  if (hour < 9 || hour >= 20) return;
  const people = `(select array_agg(distinct x) from unnest(array[v.driver_id, f.owner_id, case when f.id is null then v.created_by end]) x where x is not null)`;
  await tx(async (db) => {
    const papers = await many(db,
      `select p.id, p.kind, v.id as vehicle_id, v.registration, p.expires_on - (now() at time zone 'Asia/Kolkata')::date as days, ${people} as people,
         (select min(step) from unnest(array[0, 1, 7, 30]) step where step >= p.expires_on - (now() at time zone 'Asia/Kolkata')::date) as step
       from vehicle_papers p join vehicles v on v.id = p.vehicle_id and v.archived_at is null left join fleets f on f.id = v.fleet_id
       where p.expires_on - (now() at time zone 'Asia/Kolkata')::date between 0 and 30
         and (p.reminded_days is null or p.reminded_days > (select min(step) from unnest(array[0, 1, 7, 30]) step where step >= p.expires_on - (now() at time zone 'Asia/Kolkata')::date))
       limit 200 for update of p skip locked`);
    for (const p of papers) {
      await db.query('update vehicle_papers set reminded_days = $2 where id = $1', [p.id, p.step]);
      for (const person of p.people ?? []) await notify(db, person, 'paper_expiring', { vehicleId: p.vehicle_id, registration: p.registration, kind: p.kind, days: p.days });
    }
    const services = await many(db,
      `select s.id, v.id as vehicle_id, v.registration, ${people} as people from vehicle_services s join vehicles v on v.id = s.vehicle_id and v.archived_at is null left join fleets f on f.id = v.fleet_id
       where not s.reminded and s.next_on <= (now() at time zone 'Asia/Kolkata')::date + 3
         and not exists (select 1 from vehicle_services n where n.vehicle_id = s.vehicle_id and n.kind = s.kind and n.done_on > s.done_on) limit 200 for update of s skip locked`);
    for (const v of services) {
      await db.query('update vehicle_services set reminded = true where id = $1', [v.id]);
      for (const person of v.people ?? []) await notify(db, person, 'service_due', { vehicleId: v.vehicle_id, registration: v.registration });
    }
  });
}

async function lateMechanics() {
  const late = await many(pool,
    `select id, number from jobs j where status in ('accepted', 'en_route')
       and now() > accepted_at + make_interval(mins => (eta_minutes * 1.5)::int + 10)
       and not exists (select 1 from job_events e where e.job_id = j.id and e.type = 'late' and e.created_at > j.accepted_at)`);
  for (const job of late) {
    await tx(async (db) => {
      await addEvent(db, job.id, 'late');
      await notifyDispatchers(db, job.number, 'mechanic is late');
    });
  }
}

async function ewayWarnings() {
  for (const hours of [2, 6]) {
    const type = `eway_${hours}h`;
    const due = await many(pool,
      `select j.*, v.registration from jobs j join vehicles v on v.id = j.vehicle_id
       where j.eway_expires_at between now() and now() + make_interval(hours => $1)
         and j.status not in ('paid', 'closed', 'cancelled')
         and not exists (select 1 from job_events e where e.job_id = j.id and e.type in ($2, 'eway_2h'))`, [hours, type]);
    for (const job of due) {
      await tx(async (db) => {
        await one(db, 'select 1 from jobs where id = $1 for update', [job.id]);
        await addEvent(db, job.id, type);
        for (const person of await customers(db, job)) {
          await notify(db, person, 'eway_warning', { jobId: job.id, registration: job.registration, hours }, { channels: ['push', 'sms'] });
        }
      });
    }
  }
}
