import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { currentStaff } from '../auth.ts';
import { billLink } from '../bills.ts';
import { toCsv } from '../csv.ts';
import { many, one, pool, tx } from '../db.ts';
import { notFound } from '../errors.ts';
import { audit } from '../events.ts';
import * as s from '../schemas.ts';

const like = (q: string) => `%${q.replace(/[\\%_]/g, '\\$&')}%`;
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

/** CRM pages for bills, reports, truck papers and announcements. */
export async function recordRoutes(app: FastifyInstance) {
  const bills = (extra: string) => `select i.id, i.number, i.issued_at, i.total_paise, i.discount_paise, i.gst_bps, i.seller_gstin, i.buyer_gstin, i.buyer_name, i.registration, i.warranty_days, i.void_at,
      i.share_token, i.job_id, j.number as job_number, u.name as mechanic_name, m.garage_name,
      coalesce(p.mechanic_confirmed_at, i.paid_at) as paid_at, coalesce(p.method, i.paid_method) as paid_method, b.purpose as sent_as, b.settled_at,
      i.total_paise - round(i.total_paise * 10000.0 / (10000 + i.gst_bps)) as gst_paise
    from invoices i join users u on u.id = i.mechanic_id join mechanic_profiles m on m.user_id = i.mechanic_id left join jobs j on j.id = i.job_id
    left join payments p on p.job_id = i.job_id and p.kind = 'job'
    left join lateral (select purpose, settled_at from bill_shares where invoice_id = i.id order by created_at desc limit 1) b on true
    where i.job_id is not null ${extra} order by i.issued_at desc`;

  // Only bills for app jobs. What a mechanic bills their own customers is their business, not ours.
  app.get('/admin/bills', async (request) => {
    await currentStaff(request, 'finance', 'dispatcher');
    const { q, status } = z.object({ q: z.string().max(100).default(''), status: z.enum(['', 'due', 'paid']).default('') }).parse(request.query);
    const rows = await many(pool, bills(`and ($1 = '%%' or i.number ilike $1 or i.buyer_name ilike $1 or i.registration ilike $1 or u.name ilike $1)
      and ($2 = '' or ($2 = 'paid') = (p.mechanic_confirmed_at is not null)) `) + ' limit 200', [like(q), status]);
    return rows.map(({ share_token, ...r }) => ({ ...r, link: billLink(share_token) }));
  });
  app.get('/admin/bills.csv', async (request, reply) => {
    await currentStaff(request, 'finance');
    const q = z.object({ month }).parse(request.query);
    const rows = await many(pool, bills(`and to_char(i.issued_at at time zone 'Asia/Kolkata', 'YYYY-MM') = $1`), [q.month]);
    reply.header('content-type', 'text/csv; charset=utf-8').header('content-disposition', `attachment; filename="bills-${q.month}.csv"`);
    const rupees = (v: number) => v / 100;
    return toCsv(['number', 'date', 'job', 'mechanic', 'seller_gstin', 'customer', 'buyer_gstin', 'truck', 'discount', 'gst_percent', 'gst_included', 'total', 'paid_by'],
      rows.map((r) => ({
        number: r.number, date: r.issued_at.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }), job: r.job_number, mechanic: r.mechanic_name, seller_gstin: r.seller_gstin, customer: r.buyer_name, buyer_gstin: r.buyer_gstin,
        truck: r.registration, discount: rupees(r.discount_paise), gst_percent: r.gst_bps / 100, gst_included: rupees(r.gst_paise), total: rupees(r.total_paise), paid_by: r.paid_at ? r.paid_method : 'due',
      })));
  });

  app.get('/admin/reports', async (request) => {
    await currentStaff(request, 'finance', 'dispatcher', 'sales');
    const [months, faults, mechanics, customers] = await Promise.all([
      many(pool, `select to_char(m, 'YYYY-MM') as month, count(j.id) as jobs, count(j.completed_at) as completed, count(*) filter (where j.status = 'cancelled') as cancelled, count(*) filter (where j.warranty) as warranty,
          coalesce(sum(i.total_paise), 0) as billed_paise, coalesce(sum(c.amount_paise), 0) as commission_paise
        from generate_series(date_trunc('month', now() at time zone 'Asia/Kolkata') - interval '5 months', date_trunc('month', now() at time zone 'Asia/Kolkata'), interval '1 month') m
        left join jobs j on date_trunc('month', j.created_at at time zone 'Asia/Kolkata') = m
        left join invoices i on i.job_id = j.id left join commission_ledger c on c.job_id = j.id and c.kind = 'commission' group by m order by m`),
      many(pool, `select j.fault, count(*) as jobs, count(j.completed_at) as completed, round(avg(i.total_paise)) as average_paise from jobs j left join invoices i on i.job_id = j.id
        where j.created_at > now() - interval '90 days' group by j.fault order by jobs desc`),
      many(pool, `select u.id, u.name, m.garage_name, m.rating_avg, count(j.id) as jobs, coalesce(sum(i.total_paise), 0) as billed_paise,
          round(percentile_cont(0.5) within group (order by extract(epoch from j.arrived_at - j.accepted_at) / 60)) as minutes, count(*) filter (where exists (select 1 from disputes d where d.job_id = j.id)) as disputes
        from jobs j join users u on u.id = j.mechanic_id join mechanic_profiles m on m.user_id = u.id left join invoices i on i.job_id = j.id
        where j.completed_at > now() - interval '90 days' group by u.id, u.name, m.garage_name, m.rating_avg order by billed_paise desc limit 15`),
      one(pool, `select count(*) as customers, count(*) filter (where jobs > 1) as repeat_customers from (
        select coalesce(fleet_id, driver_id, created_by) as customer, count(*) as jobs from jobs where completed_at > now() - interval '90 days' group by 1) t`),
    ]);
    return { months, faults, mechanics, ...customers };
  });

  /** Papers that have expired or soon will, so the team can call and help with the renewal. */
  app.get('/admin/papers', async (request) => {
    await currentStaff(request, 'sales', 'dispatcher');
    return many(pool, `select p.id, p.kind, to_char(p.expires_on, 'YYYY-MM-DD') as expires_on, p.expires_on - (now() at time zone 'Asia/Kolkata')::date as days_left, v.registration, v.make, v.model,
        f.name as fleet, coalesce(o.name, d.name, c.name) as contact, coalesce(o.phone, d.phone, c.phone) as phone
      from vehicle_papers p join vehicles v on v.id = p.vehicle_id and v.archived_at is null left join fleets f on f.id = v.fleet_id left join users o on o.id = f.owner_id
      left join users d on d.id = v.driver_id left join users c on c.id = v.created_by
      where p.expires_on < (now() at time zone 'Asia/Kolkata')::date + 45 order by p.expires_on limit 300`);
  });

  app.get('/admin/announcements', async (request) => {
    await currentStaff(request, 'admin');
    return many(pool, 'select a.*, u.name as author, a.ends_at > now() as live from announcements a left join users u on u.id = a.created_by order by a.created_at desc limit 100');
  });
  app.post('/admin/announcements', async (request) => {
    const staff = await currentStaff(request, 'admin');
    const b = z.object({ audience: z.enum(['all', 'driver', 'mechanic']), titleHi: s.text(80), titleEn: s.text(80), bodyHi: s.text(300), bodyEn: s.text(300), days: z.number().int().min(1).max(60) }).parse(request.body);
    return tx(async (db) => {
      const row = (await one(db, `insert into announcements (audience, title_hi, title_en, body_hi, body_en, ends_at, created_by) values ($1, $2, $3, $4, $5, now() + make_interval(days => $6), $7) returning id`,
        [b.audience, b.titleHi, b.titleEn, b.bodyHi, b.bodyEn, b.days, staff.id]))!;
      await audit(db, staff.id, 'announce', 'announcement', row.id, { title: b.titleEn, audience: b.audience });
      return row;
    });
  });
  app.post('/admin/announcements/:id/end', async (request) => {
    const staff = await currentStaff(request, 'admin');
    const { id } = s.params.parse(request.params);
    await tx(async (db) => {
      const result = await db.query('update announcements set ends_at = least(ends_at, now()) where id = $1', [id]);
      if (result.rowCount === 0) throw notFound();
      await audit(db, staff.id, 'end_announcement', 'announcement', id);
    });
    return { ok: true };
  });
}
