import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { currentUser } from '../auth.ts';
import { many, one, pool, tx } from '../db.ts';
import { billsOf, makeOwnBill } from '../bills.ts';
import { accept, reject } from '../dispatch.ts';
import { invalid, notFound } from '../errors.ts';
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
      gstin: s.gstin.nullable(), address: s.text(200).nullable(),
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
      if (b.gstin !== undefined) await db.query('update mechanic_profiles set gstin = $2 where user_id = $1', [user.id, b.gstin]);
      if (b.address !== undefined) await db.query('update mechanic_profiles set address = $2 where user_id = $1', [user.id, b.address]);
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
         v.make, v.model, v.class, j.warranty and exists (select 1 from jobs o where o.id = j.rework_of and o.mechanic_id = $1) as free_repair, r.labour_min_paise, r.labour_max_paise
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
    const [days, totals, ledger, ratings, account, expenses] = await Promise.all([
      many(pool,
        `select to_char(d, 'YYYY-MM-DD') as day, coalesce(sum(p.amount_paise), 0) as paise, count(p.id) as jobs
         from generate_series((now() at time zone 'Asia/Kolkata')::date - 6, (now() at time zone 'Asia/Kolkata')::date, interval '1 day') d
         left join (select p.* from payments p join jobs j on j.id = p.job_id where j.mechanic_id = $1 and p.mechanic_confirmed_at is not null and p.refunded_at is null) p
           on (p.mechanic_confirmed_at at time zone 'Asia/Kolkata')::date = d::date group by d order by d`, [user.id]),
      one(pool,
        `select coalesce(sum(amount_paise) filter (where day = today), 0) as today_paise,
           coalesce(sum(amount_paise) filter (where day > today - 7), 0) as week_paise,
           coalesce(sum(amount_paise) filter (where date_trunc('month', day) = date_trunc('month', today)), 0) as month_paise
         from (select p.amount_paise, (p.mechanic_confirmed_at at time zone 'Asia/Kolkata')::date as day, (now() at time zone 'Asia/Kolkata')::date as today
           from payments p join jobs j on j.id = p.job_id where j.mechanic_id = $1 and p.mechanic_confirmed_at is not null and p.refunded_at is null) x`, [user.id]),
      many(pool, `select l.kind, l.amount_paise, l.note, l.created_at, j.number from commission_ledger l left join jobs j on j.id = l.job_id
        where l.mechanic_id = $1 order by l.id desc limit 50`, [user.id]),
      many(pool, 'select score, comment, created_at from ratings where to_user = $1 order by created_at desc limit 20', [user.id]),
      // This month's account: app jobs and own customers, less commission and expenses.
      one(pool, `with month as (select date_trunc('month', now() at time zone 'Asia/Kolkata') as start)
        select (select coalesce(sum(p.amount_paise), 0) from payments p join jobs j on j.id = p.job_id where j.mechanic_id = $1 and p.refunded_at is null and p.mechanic_confirmed_at at time zone 'Asia/Kolkata' >= start) as app_paise,
          (select coalesce(sum(total_paise), 0) from invoices where mechanic_id = $1 and job_id is null and void_at is null and paid_at at time zone 'Asia/Kolkata' >= start) as own_paise,
          (select coalesce(sum(amount_paise), 0) from commission_ledger l where mechanic_id = $1 and kind = 'commission' and not exists (select 1 from commission_ledger r where r.job_id = l.job_id and r.kind = 'refund') and created_at at time zone 'Asia/Kolkata' >= start) as commission_paise,
          (select coalesce(sum(amount_paise), 0) from mechanic_expenses where mechanic_id = $1 and spent_on >= start) as expense_paise from month`, [user.id]),
      many(pool, `select id, kind, amount_paise, to_char(spent_on, 'YYYY-MM-DD') as spent_on, note from mechanic_expenses where mechanic_id = $1 order by spent_on desc, created_at desc limit 50`, [user.id]),
    ]);
    const due = await one(pool, 'select coalesce(sum(amount_paise), 0) as paise from commission_ledger where mechanic_id = $1', [user.id]);
    return { days, ...totals, due_paise: due!.paise, ledger, ratings, account, expenses };
  });

  app.post('/mechanic/expenses', async (request) => {
    const user = await currentUser(request, 'mechanic');
    const b = z.object({ kind: z.enum(['parts', 'fuel', 'tools', 'food', 'rent', 'other']), amountPaise: s.paise.min(1), spentOn: s.day, note: s.text(200).optional() }).parse(request.body);
    return one(pool, 'insert into mechanic_expenses (mechanic_id, kind, amount_paise, spent_on, note) values ($1, $2, $3, $4, $5) returning id', [user.id, b.kind, b.amountPaise, b.spentOn, b.note ?? null]);
  });
  app.delete('/mechanic/expenses/:id', async (request) => {
    const user = await currentUser(request, 'mechanic');
    await pool.query('delete from mechanic_expenses where id = $1 and mechanic_id = $2', [s.params.parse(request.params).id, user.id]);
    return { ok: true };
  });

  // Bill book: bills for app jobs, and bills the mechanic writes for their own customers.
  app.get('/mechanic/bills', async (request) => {
    const user = await currentUser(request, 'mechanic');
    return billsOf(pool, user.id);
  });
  app.post('/mechanic/bills', async (request) => {
    const user = await currentUser(request, 'mechanic');
    const b = s.bill.extend({
      buyerName: s.text(100), buyerPhone: s.phone.optional(), registration: s.text(20).optional(), paid: z.enum(['upi', 'cash']).optional(),
      items: z.array(z.object({ name: s.text(80), quantity: z.number().int().min(1).max(99), unitPaise: s.paise, labour: z.boolean().default(false) })).min(1).max(40),
    }).parse(request.body);
    const bill = await tx((db) => makeOwnBill(db, user.id, b));
    return { id: bill.id, token: bill.share_token };
  });
  app.patch('/mechanic/bills/:id', async (request) => {
    const user = await currentUser(request, 'mechanic');
    const { id } = s.params.parse(request.params);
    const b = z.object({ paid: z.enum(['upi', 'cash']).nullable().optional(), void: z.literal(true).optional() }).parse(request.body);
    // Bills are cancelled, never deleted, so the numbers still add up for the accountant.
    const result = await pool.query(
      `update invoices set paid_method = case when $3 then $4 else paid_method end, paid_at = case when $3 then case when $4::text is null then null else now() end else paid_at end,
         void_at = case when $5 then coalesce(void_at, now()) else void_at end
       where id = $1 and mechanic_id = $2 and job_id is null and void_at is null`, [id, user.id, b.paid !== undefined, b.paid ?? null, b.void ?? false]);
    if (result.rowCount === 0) throw notFound();
    return { ok: true };
  });

  /** Parts this mechanic has used before, with the last price, to add again in one tap. */
  app.get('/mechanic/parts', async (request) => {
    const user = await currentUser(request, 'mechanic');
    return many(pool,
      `select name, unit_paise, uses from (
         select distinct on (lower(name)) name, unit_paise, count(*) over (partition by lower(name)) as uses from (
           select p.name, p.unit_paise, e.created_at as at from estimate_parts p join estimates e on e.id = p.estimate_id join jobs j on j.id = e.job_id where j.mechanic_id = $1
           union all select x->>'name', (x->>'unit_paise')::bigint, i.issued_at from invoices i, jsonb_array_elements(i.items) x
             where i.mechanic_id = $1 and i.job_id is null and x->>'kind' = 'part') used
         order by lower(name), at desc) t order by uses desc, name limit 20`, [user.id]);
  });
}
