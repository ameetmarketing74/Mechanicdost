import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { currentUser } from '../auth.ts';
import { answerBill, inbox } from '../bills.ts';
import { many, one, pool, tx } from '../db.ts';
import { invalid, notFound } from '../errors.ts';
import * as s from '../schemas.ts';

/** The driver of the truck, the fleet's owner, or whoever added a truck that has no fleet. The same rule as the truck list. */
export async function mayUseTruck(vehicleId: string, userId: string): Promise<boolean> {
  return Boolean(await one(pool,
    `select 1 from vehicles v left join fleets f on f.id = v.fleet_id
     where v.id = $1 and v.archived_at is null and (v.driver_id = $2 or v.created_by = $2 or f.owner_id = $2)`, [vehicleId, userId]));
}
async function truck(request: FastifyRequest) {
  const user = await currentUser(request, 'driver');
  const { id } = s.params.parse(request.params);
  if (!await mayUseTruck(id, user.id)) throw notFound();
  return { user, id };
}
const paperKind = z.enum(['rc', 'insurance', 'fitness', 'pollution', 'permit', 'road_tax']);

export async function truckRoutes(app: FastifyInstance) {
  /** One truck's file: papers, services and every repair. */
  app.get('/vehicles/:id/record', async (request) => {
    const { user, id } = await truck(request);
    const [vehicle, papers, services, jobs] = await Promise.all([
      one(pool, `select v.id, v.registration, v.make, v.model, v.class, v.bs_stage, d.name as driver_name from vehicles v left join users d on d.id = v.driver_id where v.id = $1`, [id]),
      many(pool, `select kind, number, to_char(expires_on, 'YYYY-MM-DD') as expires_on, expires_on - (now() at time zone 'Asia/Kolkata')::date as days_left, media_id from vehicle_papers where vehicle_id = $1`, [id]),
      many(pool, `select id, kind, to_char(done_on, 'YYYY-MM-DD') as done_on, odometer_km, cost_paise, to_char(next_on, 'YYYY-MM-DD') as next_on, note,
          next_on - (now() at time zone 'Asia/Kolkata')::date as days_left,
          exists (select 1 from vehicle_services n where n.vehicle_id = s.vehicle_id and n.kind = s.kind and n.done_on > s.done_on) as replaced
        from vehicle_services s where vehicle_id = $1 order by done_on desc, created_at desc limit 100`, [id]),
      // A new driver of a company truck sees only the repairs they were part of; the owner sees them all.
      many(pool, `select j.id, j.number, j.fault, j.status, j.created_at, i.total_paise, u.name as mechanic_name, case when i.warranty_days > 0 then j.completed_at + make_interval(days => i.warranty_days) end as warranty_until
        from jobs j left join fleets f on f.id = j.fleet_id left join invoices i on i.job_id = j.id left join users u on u.id = j.mechanic_id
        where j.vehicle_id = $1 and (j.driver_id = $2 or j.created_by = $2 or f.owner_id = $2) order by j.created_at desc limit 100`, [id, user.id]),
    ]);
    return { vehicle, papers, services, jobs };
  });

  app.put('/vehicles/:id/papers/:kind', async (request) => {
    const { user, id } = await truck(request);
    const { kind } = z.object({ kind: paperKind }).parse(request.params);
    const b = z.object({ number: s.text(60).nullable().default(null), expiresOn: s.day.nullable().default(null), mediaId: s.id.nullable().default(null) }).parse(request.body);
    if (!b.number && !b.expiresOn && !b.mediaId) throw invalid('empty_paper');
    await tx(async (db) => {
      const old = await one(db, 'select media_id from vehicle_papers where vehicle_id = $1 and kind = $2 for update', [id, kind]);
      if (b.mediaId && b.mediaId !== old?.media_id
        && !await one(db, `select 1 from media where id = $1 and owner_id = $2 and kind = 'vehicle_paper'`, [b.mediaId, user.id])) throw invalid('wrong_file');
      await db.query(
        `insert into vehicle_papers (vehicle_id, kind, number, expires_on, media_id, updated_by) values ($1, $2, $3, $4, $5, $6)
         on conflict (vehicle_id, kind) do update set number = excluded.number, media_id = excluded.media_id, updated_by = excluded.updated_by, updated_at = now(),
           reminded_days = case when vehicle_papers.expires_on is not distinct from excluded.expires_on then vehicle_papers.reminded_days end, expires_on = excluded.expires_on`,
        [id, kind, b.number, b.expiresOn, b.mediaId, user.id]);
    });
    return { ok: true };
  });
  app.delete('/vehicles/:id/papers/:kind', async (request) => {
    const { id } = await truck(request);
    await pool.query('delete from vehicle_papers where vehicle_id = $1 and kind = $2', [id, z.object({ kind: paperKind }).parse(request.params).kind]);
    return { ok: true };
  });

  app.post('/vehicles/:id/services', async (request) => {
    const { user, id } = await truck(request);
    const b = z.object({
      kind: z.enum(['engine_oil', 'greasing', 'tyres', 'brakes', 'battery', 'coolant', 'filters', 'other']), doneOn: s.day, odometerKm: z.number().int().min(0).max(5_000_000).optional(),
      costPaise: s.paise.default(0), nextOn: s.day.optional(), note: s.text(300).optional(),
    }).refine((v) => !v.nextOn || v.nextOn > v.doneOn).parse(request.body);
    return one(pool, 'insert into vehicle_services (vehicle_id, kind, done_on, odometer_km, cost_paise, next_on, note, created_by) values ($1, $2, $3, $4, $5, $6, $7, $8) returning id',
      [id, b.kind, b.doneOn, b.odometerKm ?? null, b.costPaise, b.nextOn ?? null, b.note ?? null, user.id]);
  });
  app.delete('/vehicles/:id/services/:serviceId', async (request) => {
    const { id } = await truck(request);
    await pool.query('delete from vehicle_services where vehicle_id = $1 and id = $2', [id, z.object({ serviceId: s.id }).parse(request.params).serviceId]);
    return { ok: true };
  });

  // Bills a driver has sent to this person.
  app.get('/bills/inbox', async (request) => inbox(pool, (await currentUser(request, 'driver')).id));
  app.post('/bills/inbox/:id', async (request) => {
    const user = await currentUser(request, 'driver');
    const { id } = s.params.parse(request.params);
    const { paid } = z.object({ paid: z.enum(['upi', 'cash']).optional() }).parse(request.body ?? {});
    await tx((db) => answerBill(db, id, user, paid));
    return { ok: true };
  });

  app.get('/announcements', async (request) => {
    const user = await currentUser(request);
    return many(pool, `select id, title_hi, title_en, body_hi, body_en from announcements where ends_at > now() and audience in ('all', $1) order by created_at desc limit 5`, [user.app]);
  });
}
