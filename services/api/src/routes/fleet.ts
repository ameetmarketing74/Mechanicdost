import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { currentUser, joinCode } from '../auth.ts';
import { many, one, pool, tx } from '../db.ts';
import { invalid, notFound } from '../errors.ts';
import * as s from '../schemas.ts';
import { toCsv } from '../csv.ts';

async function ownFleet(request: FastifyRequest) {
  const user = await currentUser(request, 'driver');
  const fleet = await one(pool, 'select * from fleets where owner_id = $1', [user.id]);
  if (!fleet) throw notFound();
  return { user, fleet };
}
const month = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) });

const costs = `select v.registration, count(j.id) as jobs, coalesce(sum(i.total_paise), 0) as spend_paise,
    coalesce(round(sum(extract(epoch from (coalesce(j.completed_at, j.closed_at, now()) - j.created_at)) / 3600), 1), 0) as downtime_hours
  from vehicles v
  left join jobs j on j.vehicle_id = v.id and j.fleet_id = $1
    and to_char(j.created_at at time zone 'Asia/Kolkata', 'YYYY-MM') = $2
  left join invoices i on i.job_id = j.id
  where v.fleet_id = $1 group by v.id order by spend_paise desc, v.registration`;

export async function fleetRoutes(app: FastifyInstance) {
  app.put('/fleet', async (request) => {
    const user = await currentUser(request, 'driver');
    const body = z.object({ name: s.text(80), approvalLimitPaise: s.paise.optional() }).parse(request.body);
    await pool.query(`update users set roles = array(select distinct r from unnest(roles || '{owner}'::user_role[]) r) where id = $1`, [user.id]);
    return one(pool,
      `insert into fleets (owner_id, name, approval_limit_paise) values ($1, $2, coalesce($3, 200000))
       on conflict (owner_id) do update set name = excluded.name, approval_limit_paise = coalesce($3, fleets.approval_limit_paise) returning *`,
      [user.id, body.name, body.approvalLimitPaise ?? null]);
  });

  app.get('/fleet', async (request) => {
    const { fleet } = await ownFleet(request);
    const [drivers, preferred, past, summary] = await Promise.all([
      many(pool, `select u.id, u.name, u.phone, u.firebase_uid is not null or u.phone_verified_at is not null as joined, v.registration from fleet_drivers fd join users u on u.id = fd.driver_id
        left join vehicles v on v.driver_id = u.id and v.fleet_id = fd.fleet_id and v.archived_at is null
        where fd.fleet_id = $1 order by u.name nulls last`, [fleet.id]),
      many(pool, `select u.id, u.name, m.garage_name, m.rating_avg, m.jobs_completed from preferred_mechanics p
        join mechanic_profiles m on m.user_id = p.mechanic_id join users u on u.id = m.user_id where p.fleet_id = $1`, [fleet.id]),
      many(pool, `select distinct u.id, u.name, m.garage_name, m.rating_avg from jobs j join mechanic_profiles m on m.user_id = j.mechanic_id
        join users u on u.id = m.user_id where j.fleet_id = $1 and j.completed_at is not null
          and not exists (select 1 from user_blocks b where b.blocker_id = $2 and b.blocked_id = u.id) order by m.rating_avg desc limit 50`, [fleet.id, fleet.owner_id]),
      one(pool, `select
          (select count(*) from vehicles where fleet_id = $1 and archived_at is null) as vehicles,
          count(*) filter (where j.status not in ('paid', 'closed', 'cancelled', 'tow_required')) as open_jobs,
          count(*) filter (where j.status = 'estimate_sent' and exists
            (select 1 from estimates e where e.job_id = j.id and e.status = 'sent' and e.needs_owner)) as to_approve,
          coalesce(sum(i.total_paise) filter (where date_trunc('month', i.issued_at at time zone 'Asia/Kolkata')
            = date_trunc('month', now() at time zone 'Asia/Kolkata')), 0) as month_spend_paise
        from jobs j left join invoices i on i.job_id = j.id where j.fleet_id = $1`, [fleet.id]),
    ]);
    return { ...fleet, drivers, preferred, past_mechanics: past, summary };
  });

  app.post('/fleet/drivers', async (request) => {
    const { fleet } = await ownFleet(request);
    const body = z.object({ phone: s.phone, name: s.text(80) }).parse(request.body);
    return tx(async (db) => {
      const driver = await one(db,
        `insert into users (phone, name, roles) values ($1, $2, '{driver}')
         on conflict (phone) do update set name = coalesce(users.name, excluded.name)
           returning id, name, firebase_uid is null and phone_verified_at is null and not roles && '{staff,owner,mechanic}' as waiting,
             exists(select 1 from fleet_drivers where driver_id = users.id and fleet_id <> $3) or exists(select 1 from jobs where driver_id = users.id) as shared`, [body.phone, body.name, fleet.id]);
      await db.query('insert into fleet_drivers (fleet_id, driver_id) values ($1, $2) on conflict do nothing', [fleet.id, driver!.id]);
      // A driver who has not opened the app yet proves with this code that the number is theirs. Adding them again gives a new code.
      // If the record already holds jobs or another owner's trucks, only the helpline may hand it over.
      return { id: driver!.id, name: driver!.name, code: driver!.waiting && !driver!.shared ? await joinCode(db, driver!.id) : null };
    });
  });

  app.delete('/fleet/drivers/:id', async (request) => {
    const { fleet } = await ownFleet(request);
    const { id } = s.params.parse(request.params);
    await tx(async (db) => {
      await db.query('delete from fleet_drivers where fleet_id = $1 and driver_id = $2', [fleet.id, id]);
      await db.query('update vehicles set driver_id = null where fleet_id = $1 and driver_id = $2', [fleet.id, id]);
    });
    return { ok: true };
  });

  app.put('/fleet/preferred/:id', async (request) => {
    const { fleet } = await ownFleet(request);
    const { id } = s.params.parse(request.params);
    const { preferred } = z.object({ preferred: z.boolean() }).parse(request.body);
    if (preferred) {
      const worked = await one(pool, 'select 1 from jobs where fleet_id = $1 and mechanic_id = $2 limit 1', [fleet.id, id]);
      if (!worked) throw invalid('no_past_job');
      await pool.query('insert into preferred_mechanics (fleet_id, mechanic_id) values ($1, $2) on conflict do nothing', [fleet.id, id]);
    } else await pool.query('delete from preferred_mechanics where fleet_id = $1 and mechanic_id = $2', [fleet.id, id]);
    return { ok: true };
  });

  app.get('/fleet/costs', async (request) => {
    const { fleet } = await ownFleet(request);
    return many(pool, costs, [fleet.id, month.parse(request.query).month]);
  });

  app.get('/fleet/export.csv', async (request, reply) => {
    const { fleet } = await ownFleet(request);
    const q = month.parse(request.query);
    const rows = await many(pool,
      `select i.number as invoice, to_char(i.issued_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD') as date, v.registration as vehicle, j.fault,
         e.labour_paise / 100.0 as labour, e.parts_paise / 100.0 as parts, (e.visit_paise + e.night_paise) / 100.0 as visit_and_night,
         i.total_paise / 100.0 as total, p.method as paid_by, m.name as mechanic
       from invoices i join jobs j on j.id = i.job_id join vehicles v on v.id = j.vehicle_id join estimates e on e.id = i.estimate_id
       left join payments p on p.job_id = j.id and p.kind = 'job' left join users m on m.id = j.mechanic_id
       where j.fleet_id = $1 and to_char(i.issued_at at time zone 'Asia/Kolkata', 'YYYY-MM') = $2 order by i.issued_at`, [fleet.id, q.month]);
    reply.header('content-type', 'text/csv; charset=utf-8').header('content-disposition', `attachment; filename="mechanicdost-${q.month}.csv"`);
    return toCsv(['invoice', 'date', 'vehicle', 'fault', 'labour', 'parts', 'visit_and_night', 'total', 'paid_by', 'mechanic'], rows);
  });
}
