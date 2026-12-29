import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { readLink } from '../auth.ts';
import { billByToken } from '../bills.ts';
import { many, one, pool, tx } from '../db.ts';
import { gone, notFound } from '../errors.ts';
import { decideEstimate } from '../jobs.ts';
import * as s from '../schemas.ts';

/** Pages opened from a link, without signing in. They show only what that link is for. */
export async function publicRoutes(app: FastifyInstance) {
  app.get('/public/corridors', async () => many(pool,
    `select slug, highway, name_en, name_hi,
       (select count(*) from mechanic_profiles m where m.id_check = 'approved' and m.suspended_at is null and st_dwithin(m.base, c.path, 25000)) as mechanics
     from corridor_segments c where live order by highway, st_y(st_startpoint(path::geometry)) desc`));

  /** Labour ranges and fees, the same ones a driver sees before asking for help. */
  app.get('/public/rates', async () => ({
    rates: await many(pool, 'select fault, class, labour_min_paise, labour_max_paise from rate_cards order by fault, class'),
    ...await one(pool, `select visit_base_paise, visit_per_km_paise, night_fee_paise, to_char(night_start, 'HH24:MI') as night_start, to_char(night_end, 'HH24:MI') as night_end from settings`),
  }));

  app.post('/public/leads', { config: { rateLimit: { max: 5, timeWindow: '1 hour' } } }, async (request) => {
    const b = z.object({
      kind: z.enum(['mechanic', 'fleet']), name: s.text(100), phone: s.phone, city: s.text(100).optional(),
      details: z.object({ skills: z.string().max(300), trucks: z.string().max(100), message: z.string().max(1000) }).partial().default({}),
      website: z.string().max(200).optional(), // hidden field; only bots fill it
    }).parse(request.body);
    if (b.website) return { ok: true };
    await pool.query('insert into leads (kind, name, phone, city, details) values ($1, $2, $3, $4, $5)',
      [b.kind, b.name, b.phone, b.city ?? null, JSON.stringify(b.details)]);
    return { ok: true };
  });

  app.get('/public/share/:token', async (request) => {
    const { token } = z.object({ token: z.string().max(40) }).parse(request.params);
    const job = await one(pool,
      `select j.number, j.status, j.fault, j.landmark, j.eta_minutes, j.created_at, j.accepted_at, j.arrived_at, j.completed_at, j.closed_at,
         v.registration, m.name as mechanic_name, st_y(j.location::geometry) as lat, st_x(j.location::geometry) as lng, p.lat as mechanic_lat, p.lng as mechanic_lng
       from jobs j join vehicles v on v.id = j.vehicle_id left join users m on m.id = j.mechanic_id
       left join lateral (select st_y(location::geometry) as lat, st_x(location::geometry) as lng from location_pings
         where job_id = j.id and j.status in ('accepted', 'en_route') order by created_at desc limit 1) p on true
       where j.share_token = $1`, [token]);
    if (!job) throw notFound();
    // The link stops working a day after the job ends.
    const ended = job.closed_at ?? job.completed_at;
    if (ended && Date.now() - ended.getTime() > 86_400_000) throw gone();
    return job;
  });

  /** The bill, from the link on it. The token cannot be guessed, and phone numbers are left out for app jobs. */
  app.get('/public/bills/:token', async (request) => {
    const bill = await billByToken(pool, z.object({ token: z.string().max(40) }).parse(request.params).token);
    if (!bill) throw notFound();
    const { id, job_id, ...rest } = bill;
    return rest;
  });

  async function estimateFrom(token: string) {
    const id = readLink('estimate', token);
    const estimate = await one(pool,
      `select e.*, j.number, j.fault, j.landmark, j.range_min_paise, j.range_max_paise, v.registration, u.name as mechanic_name, f.owner_id,
         m.rating_avg, m.jobs_completed, (select coalesce(json_agg(json_build_object('name', p.name, 'quantity', p.quantity, 'unit_paise', p.unit_paise)), '[]')
           from estimate_parts p where p.estimate_id = e.id) as parts
       from estimates e join jobs j on j.id = e.job_id join vehicles v on v.id = j.vehicle_id left join fleets f on f.id = j.fleet_id
       left join users u on u.id = j.mechanic_id left join mechanic_profiles m on m.user_id = j.mechanic_id where e.id = $1`, [id]);
    if (!estimate) throw notFound();
    return estimate;
  }
  const token = z.object({ token: z.string().max(300) });

  app.get('/public/estimates/:token', async (request) => {
    const { owner_id, decided_by, job_id, ...view } = await estimateFrom(token.parse(request.params).token);
    return view;
  });

  app.post('/public/estimates/:token', async (request) => {
    const estimate = await estimateFrom(token.parse(request.params).token);
    const { approve } = z.object({ approve: z.boolean() }).parse(request.body);
    await tx(async (db) => {
      const job = (await one(db, 'select * from jobs where id = $1 for update', [estimate.job_id]))!;
      const latest = await one(db, `select id from estimates where job_id = $1 and status = 'sent'`, [job.id]);
      if (latest?.id !== estimate.id) throw gone(); // a newer estimate replaced this one
      await decideEstimate(db, job, approve, estimate.owner_id
        ? { viewer: 'owner', userId: estimate.owner_id } : { viewer: 'driver', userId: job.driver_id ?? job.created_by });
    });
    return { ok: true };
  });
}
