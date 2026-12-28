import { many, one, pool, tx } from './db.ts';
import { customers, nextWave } from './dispatch.ts';
import { addEvent } from './events.ts';
import { notify, notifyDispatchers, sendDue } from './notify.ts';

/** Short tick: alert waves and outgoing messages. Safe to run in several processes. */
export async function tick() {
  const due = await many(pool,
    `select id from jobs where status = 'matching' and (wave_ends_at is null or wave_ends_at <= now()) order by created_at limit 50`);
  await Promise.all(due.map((job) => nextWave(job.id).catch((error) => console.error('wave failed', job.id, error))));
  await sendDue();
}

/** Slow tick: warnings and clean-up. */
export async function housekeeping() {
  await lateMechanics();
  await ewayWarnings();
  await pool.query(
    `update jobs j set status = 'closed', closed_at = now() where status = 'paid'
       and completed_at < now() - interval '24 hours'
       and not exists (select 1 from disputes d where d.job_id = j.id and d.status = 'open')`);
  await pool.query(
    `delete from location_pings where created_at < now() - make_interval(days => (select location_retention_days from settings))`);
  await pool.query(`delete from otp_codes where created_at < now() - interval '1 day'`);
  await pool.query('delete from sessions where expires_at < now()');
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
