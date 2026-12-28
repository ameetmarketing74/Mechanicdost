import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { currentUser } from '../auth.ts';
import { many, one, pool, tx } from '../db.ts';
import { accept, reject } from '../dispatch.ts';
import { invalid } from '../errors.ts';
import { visitFee, settings } from '../pricing.ts';
import * as s from '../schemas.ts';

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export async function mechanicRoutes(app: FastifyInstance) {
  app.get('/mechanic/profile', async (request) => {
    const user = await currentUser(request, 'mechanic');
    const profile = await one(pool,
      `select m.*, m.skills::text[] as skills, to_char(m.holiday_until, 'YYYY-MM-DD') as holiday_until, st_y(base::geometry) as base_lat, st_x(base::geometry) as base_lng, u.name, u.phone,
         (select coalesce(sum(amount_paise), 0) from commission_ledger where mechanic_id = m.user_id) as due_paise
       from mechanic_profiles m join users u on u.id = m.user_id where m.user_id = $1`, [user.id]);
    const documents = await many(pool,
      'select id, kind, status, refusal_reason, created_at from kyc_documents where mechanic_id = $1 order by created_at desc', [user.id]);
    const { base, last_location, ...rest } = profile!;
    return { ...rest, documents };
  });

  app.patch('/mechanic/profile', async (request) => {
    const user = await currentUser(request, 'mechanic');
    const b = z.object({
      name: s.text(80), garageName: s.text(100), photoId: s.id, vehicleNumber: s.registration,
      base: z.object(s.point), radiusKm: z.number().int().min(1).max(50), skills: z.array(s.fault).min(1),
      brands: z.array(s.text(40)).max(20), tools: z.array(s.text(40)).max(30), nightAvailable: z.boolean(),
      shiftStart: time.nullable(), shiftEnd: time.nullable(), upiId: z.string().regex(/^[\w.-]{2,256}@[a-zA-Z]{2,64}$/),
    }).partial().parse(request.body);
    await tx(async (db) => {
      if (b.name) await db.query('update users set name = $2 where id = $1', [user.id, b.name]);
      if (b.photoId && !await one(db, `select 1 from media where id = $1 and owner_id = $2 and kind = 'profile'`, [b.photoId, user.id])) throw invalid('wrong_file');
      await db.query(
        `update mechanic_profiles set garage_name = coalesce($2, garage_name), photo_id = coalesce($3, photo_id),
           vehicle_number = coalesce($4, vehicle_number),
           base = case when $5::float8 is null then base else st_point($6, $5, 4326)::geography end,
           radius_km = coalesce($7, radius_km), skills = coalesce($8::fault[], skills), brands = coalesce($9, brands),
           night_available = coalesce($10, night_available), upi_id = coalesce($11, upi_id), tools = coalesce($12, tools) where user_id = $1`,
        [user.id, b.garageName ?? null, b.photoId ?? null, b.vehicleNumber ?? null, b.base?.lat ?? null, b.base?.lng ?? null,
          b.radiusKm ?? null, b.skills ?? null, b.brands ?? null, b.nightAvailable ?? null, b.upiId ?? null, b.tools ?? null]);
      if (b.shiftStart !== undefined && b.shiftEnd !== undefined) {
        await db.query('update mechanic_profiles set shift_start = $2, shift_end = $3 where user_id = $1', [user.id, b.shiftStart, b.shiftEnd]);
      }
    });
    return { ok: true };
  });

  app.post('/mechanic/documents', async (request) => {
    const user = await currentUser(request, 'mechanic');
    const b = z.object({ kind: z.enum(['pan', 'driving_licence', 'voter_id', 'address_proof', 'reference']), mediaId: s.id }).parse(request.body);
    return tx(async (db) => {
      if (!await one(db, `select 1 from media where id = $1 and owner_id = $2 and kind = 'kyc'`, [b.mediaId, user.id])) throw invalid('wrong_file');
      const doc = await one(db, 'insert into kyc_documents (mechanic_id, kind, media_id) values ($1, $2, $3) returning id, status', [user.id, b.kind, b.mediaId]);
      await db.query(`update mechanic_profiles set id_check = 'pending' where user_id = $1 and id_check in ('not_submitted', 'refused')`, [user.id]);
      return doc;
    });
  });

  app.post('/mechanic/online', async (request) => {
    const user = await currentUser(request, 'mechanic');
    // A holiday is a planned time offline. Going online again ends it early.
    const { online, holidayUntil } = z.object({ online: z.boolean(), holidayUntil: z.iso.date().optional() }).parse(request.body);
    if (online) {
      const p = (await one(pool, 'select * from mechanic_profiles where user_id = $1', [user.id]))!;
      if (p.suspended_at) throw invalid('suspended');
      if (p.id_check !== 'approved') throw invalid('id_not_approved');
      if (!p.base || p.skills === '{}') throw invalid('profile_incomplete');
    }
    await pool.query('update mechanic_profiles set online = $2, missed_alerts = 0, holiday_until = $3 where user_id = $1', [user.id, online, online ? null : holidayUntil ?? null]);
    return { online };
  });

  /** Position is stored on the job only while travelling to it or working on it. */
  app.post('/mechanic/position', async (request) => {
    const user = await currentUser(request, 'mechanic');
    const p = z.object(s.point).parse(request.body);
    const updated = await pool.query(
      `update mechanic_profiles set last_location = st_point($3, $2, 4326)::geography, last_seen_at = now() where user_id = $1
         and (online or exists (select 1 from jobs where mechanic_id = $1 and status in ('accepted', 'en_route')))`, [user.id, p.lat, p.lng]);
    const ping = await pool.query(
      `insert into location_pings (job_id, location) select id, st_point($3, $2, 4326)::geography from jobs
       where mechanic_id = $1 and status in ('accepted', 'en_route')`, [user.id, p.lat, p.lng]);
    return { stored: Boolean(updated.rowCount), tracking: Boolean(ping.rowCount) };
  });

  app.get('/mechanic/alerts', async (request) => {
    const user = await currentUser(request, 'mechanic');
    const st = await settings(pool);
    const rows = await many(pool,
      `select a.id, a.distance_m, a.eta_minutes, j.wave_ends_at, now() as now, j.fault, j.note, j.landmark, j.night, j.loaded, j.hazardous,
         v.make, v.model, v.class, r.labour_min_paise, r.labour_max_paise
       from dispatch_attempts a join jobs j on j.id = a.job_id join vehicles v on v.id = j.vehicle_id
       left join rate_cards r on r.fault = j.fault and r.class = v.class
       where a.mechanic_id = $1 and a.response = 'pending' and j.status = 'matching' and j.wave_ends_at > now() order by a.notified_at`, [user.id]);
    return rows.map(({ labour_min_paise, labour_max_paise, ...a }) => {
      const service = visitFee(st, a.distance_m) + (a.night ? st.night_fee_paise : 0);
      const net = (paise: number) => Math.round((paise + service) * (1 - st.commission_bps / 10_000));
      return { ...a, earn_min_paise: net(labour_min_paise ?? 0), earn_max_paise: net(labour_max_paise ?? 0) };
    });
  });

  app.post('/mechanic/alerts/:id/accept', async (request) => {
    const user = await currentUser(request, 'mechanic');
    const { id } = s.params.parse(request.params);
    return { jobId: await tx((db) => accept(db, id, user.id)) };
  });
  app.post('/mechanic/alerts/:id/reject', async (request) => {
    const user = await currentUser(request, 'mechanic');
    const { id } = s.params.parse(request.params);
    const { reason } = z.object({ reason: s.text(200).optional() }).parse(request.body ?? {});
    await tx((db) => reject(db, id, user.id, reason));
    return { ok: true };
  });

  app.get('/mechanic/earnings', async (request) => {
    const user = await currentUser(request, 'mechanic');
    const [days, totals, ledger, ratings] = await Promise.all([
      many(pool,
        `select to_char(d, 'YYYY-MM-DD') as day, coalesce(sum(p.amount_paise), 0) as paise, count(p.id) as jobs
         from generate_series((now() at time zone 'Asia/Kolkata')::date - 6, (now() at time zone 'Asia/Kolkata')::date, interval '1 day') d
         left join (select p.* from payments p join jobs j on j.id = p.job_id where j.mechanic_id = $1 and p.mechanic_confirmed_at is not null) p
           on (p.mechanic_confirmed_at at time zone 'Asia/Kolkata')::date = d::date group by d order by d`, [user.id]),
      one(pool,
        `select coalesce(sum(amount_paise) filter (where day = today), 0) as today_paise,
           coalesce(sum(amount_paise) filter (where day > today - 7), 0) as week_paise,
           coalesce(sum(amount_paise) filter (where date_trunc('month', day) = date_trunc('month', today)), 0) as month_paise
         from (select p.amount_paise, (p.mechanic_confirmed_at at time zone 'Asia/Kolkata')::date as day, (now() at time zone 'Asia/Kolkata')::date as today
           from payments p join jobs j on j.id = p.job_id where j.mechanic_id = $1 and p.mechanic_confirmed_at is not null) x`, [user.id]),
      many(pool, `select l.kind, l.amount_paise, l.note, l.created_at, j.number from commission_ledger l left join jobs j on j.id = l.job_id
        where l.mechanic_id = $1 order by l.id desc limit 50`, [user.id]),
      many(pool, 'select score, comment, created_at from ratings where to_user = $1 order by created_at desc limit 20', [user.id]),
    ]);
    const due = await one(pool, 'select coalesce(sum(amount_paise), 0) as paise from commission_ledger where mechanic_id = $1', [user.id]);
    return { days, ...totals, due_paise: due!.paise, ledger, ratings };
  });
}
