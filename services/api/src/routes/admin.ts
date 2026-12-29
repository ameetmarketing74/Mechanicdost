import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { currentStaff, joinCode } from '../auth.ts';
import { many, one, pool, tx } from '../db.ts';
import { assign, candidates, rank, restart } from '../dispatch.ts';
import { conflict, forbidden, invalid, notFound } from '../errors.ts';
import { audit } from '../events.ts';
import * as jobs from '../jobs.ts';
import { notify } from '../notify.ts';
import * as s from '../schemas.ts';
import { passwordLink } from '../staff.ts';
import { jobList } from './jobs.ts';

const search = z.object({ q: z.string().max(100).default(''), status: z.string().max(30).default('') });
const like = (q: string) => `%${q.replace(/[\\%_]/g, '\\$&')}%`;

export async function adminRoutes(app: FastifyInstance) {
  app.get('/admin/dashboard', async (request) => {
    await currentStaff(request);
    const [now, times, daily] = await Promise.all([
      one(pool, `select
          count(*) filter (where status in ('matching', 'no_supply')) as waiting,
          count(*) filter (where status in ('accepted', 'en_route')) as travelling,
          count(*) filter (where status in ('arrived', 'estimate_sent', 'estimate_approved', 'repairing', 'work_done')) as repairing,
          (select count(*) from mechanic_profiles where online) as online,
          (select count(*) from kyc_documents where status = 'pending') as documents,
          (select count(*) from disputes where status = 'open') as disputes,
          (select count(*) from user_reports where status = 'open') as user_reports,
          (select count(*) from leads where stage = 'new') as leads
        from jobs`),
      one(pool, `select
          percentile_cont(0.5) within group (order by extract(epoch from arrived_at - created_at) / 60) filter (where night) as night_minutes,
          percentile_cont(0.5) within group (order by extract(epoch from arrived_at - created_at) / 60) filter (where not night) as day_minutes,
          count(*) as jobs,
          count(*) filter (where exists (select 1 from job_events e where e.job_id = j.id and e.type = 'no_supply')) as no_supply,
          count(*) filter (where completed_at is not null) as completed,
          (select coalesce(sum(amount_paise), 0) from commission_ledger where kind = 'commission' and created_at > now() - interval '30 days') as commission_paise
        from jobs j where created_at > now() - interval '30 days'`),
      many(pool, `select to_char(d, 'YYYY-MM-DD') as day, count(j.id) as jobs, count(j.completed_at) as completed
        from generate_series((now() at time zone 'Asia/Kolkata')::date - 13, (now() at time zone 'Asia/Kolkata')::date, interval '1 day') d
        left join jobs j on (j.created_at at time zone 'Asia/Kolkata')::date = d::date group by d order by d`),
    ]);
    return { now, times, daily };
  });

  // The CRM has no push notifications, so its pages ask for the same alerts here.
  app.get('/admin/alerts', async (request) => {
    const staff = await currentStaff(request, 'dispatcher');
    return many(pool, `select n.id, n.data->>'reason' as reason, (n.data->>'number')::int as number, j.id as job_id, n.created_at from notifications n
      left join jobs j on j.number = (n.data->>'number')::int
      where n.user_id = $1 and n.template = 'ops_alert' and n.channel = 'push' and n.created_at > now() - interval '1 day' order by n.id desc limit 50`, [staff.id]);
  });

  app.get('/admin/live', async (request) => {
    await currentStaff(request, 'dispatcher');
    const [open, mechanics] = await Promise.all([
      many(pool, `select j.id, j.number, j.status, j.fault, j.landmark, j.wave, j.wave_ends_at, j.created_at, j.accepted_at, j.eta_minutes, j.injury,
          j.hazardous, j.night, j.risk_flags, st_y(j.location::geometry) as lat, st_x(j.location::geometry) as lng, v.registration, m.name as mechanic_name,
          coalesce(d.phone, j.caller_phone) as phone,
          exists (select 1 from job_events e where e.job_id = j.id and e.type = 'late' and e.created_at > j.accepted_at) as late
        from jobs j join vehicles v on v.id = j.vehicle_id left join users m on m.id = j.mechanic_id left join users d on d.id = j.driver_id
        where j.status not in ('paid', 'closed', 'cancelled', 'tow_required', 'completed')
        order by j.injury desc, (j.status = 'no_supply') desc, (j.status = 'matching') desc, j.created_at`),
      many(pool, `select m.user_id as id, u.name, st_y(coalesce(last_location, base)::geometry) as lat, st_x(coalesce(last_location, base)::geometry) as lng,
          exists (select 1 from jobs j where j.mechanic_id = m.user_id and j.status in ('accepted', 'en_route', 'arrived', 'estimate_sent', 'estimate_approved', 'repairing', 'work_done')) as busy
        from mechanic_profiles m join users u on u.id = m.user_id where online and coalesce(last_location, base) is not null`),
    ]);
    return { jobs: open, mechanics };
  });

  app.get('/admin/jobs', async (request) => {
    await currentStaff(request);
    const { q, status } = search.parse(request.query);
    return many(pool, `${jobList} where ($1 = '' or j.status::text = $1)
      and ($2 = '%%' or v.registration ilike $2 or j.number::text ilike $2 or m.name ilike $2 or d.name ilike $2 or d.phone ilike $2)
      order by j.created_at desc limit 200`, [status, like(q)]);
  });

  /** A job for someone who phoned in. Creates the driver and truck when they are new. */
  app.post('/admin/jobs', async (request) => {
    const staff = await currentStaff(request, 'dispatcher');
    const body = s.newJob.omit({ vehicleId: true }).extend({ callerPhone: s.phone, callerName: s.text(80), vehicle: s.newVehicle }).parse(request.body);
    return tx(async (db) => {
      const caller = (await one(db, `insert into users (phone, name, roles) values ($1, $2, '{driver}')
        on conflict (phone) do update set name = coalesce(users.name, excluded.name) returning id`, [body.callerPhone, body.callerName]))!;
      const v = body.vehicle;
      const vehicle = (await one(db, `insert into vehicles (registration, make, model, class, bs_stage, driver_id, created_by) values ($1, $2, $3, $4, $5, $6, $6)
        on conflict (registration) do update set archived_at = null returning id`, [v.registration, v.make, v.model ?? null, v.class, v.bsStage ?? null, caller.id]))!;
      const job = await jobs.createJob(db, staff, { ...body, vehicleId: vehicle.id });
      // The person on the phone is the driver of this job, whoever normally drives the truck.
      await db.query('update jobs set driver_id = $2 where id = $1', [job.id, caller.id]);
      return { id: job.id };
    });
  });

  app.get('/admin/jobs/:id/mechanics', async (request) => {
    await currentStaff(request, 'dispatcher');
    const { id } = s.params.parse(request.params);
    const job = await one(pool, `select *, st_y(location::geometry) as lat, st_x(location::geometry) as lng from jobs where id = $1`, [id]);
    if (!job) throw notFound();
    const attempts = await many(pool, 'select mechanic_id, response, reject_reason from dispatch_attempts where job_id = $1', [id]);
    return (await rank(job, await candidates(pool, job, 100, true)))
      .map((m) => ({ ...m, attempt: attempts.find((a) => a.mechanic_id === m.id) ?? null }));
  });

  app.post('/admin/jobs/:id/assign', async (request) => {
    const staff = await currentStaff(request, 'dispatcher');
    const { id } = s.params.parse(request.params);
    const { mechanicId } = z.object({ mechanicId: s.id }).parse(request.body);
    const job = await one(pool, `select *, st_y(location::geometry) as lat, st_x(location::geometry) as lng from jobs where id = $1`, [id]);
    if (!job) throw notFound();
    const chosen = (await candidates(pool, job, 100, true)).find((m) => m.id === mechanicId);
    if (!chosen) throw conflict('mechanic_unavailable');
    const [ranked] = await rank(job, [chosen]);
    await tx(async (db) => {
      await assign(db, id, mechanicId, ranked!.distanceM, ranked!.minutes, ['matching', 'no_supply'], staff.id);
      await audit(db, staff.id, 'assign', 'job', id, { mechanicId });
    });
    return { ok: true };
  });

  app.post('/admin/jobs/:id/reassign', async (request) => {
    const staff = await currentStaff(request, 'dispatcher');
    const { id } = s.params.parse(request.params);
    const { reason } = z.object({ reason: s.text(200) }).parse(request.body);
    await tx(async (db) => {
      const before = await one(db, 'select mechanic_id, number from jobs where id = $1 for update', [id]);
      await restart(db, id, ['accepted', 'en_route'], staff.id, reason);
      await db.query(`update dispatch_attempts set response = 'rejected', reject_reason = $3 where job_id = $1 and mechanic_id = $2`, [id, before!.mechanic_id, reason]);
      await notify(db, before!.mechanic_id, 'job_cancelled', { jobId: id, number: before!.number }, { channels: ['push', 'sms'] });
      await audit(db, staff.id, 'reassign', 'job', id, { reason });
    });
    return { ok: true };
  });

  // Mechanics and documents
  app.get('/admin/mechanics', async (request) => {
    await currentStaff(request, 'dispatcher', 'verifier', 'sales', 'finance');
    const { q, status } = search.parse(request.query);
    return many(pool,
      `select m.user_id as id, u.name, u.phone, u.email, u.phone_verified_at is not null as phone_checked, u.firebase_uid is not null as google, m.garage_name, m.id_check, m.skill_checked, m.online, m.night_available, m.suspended_at, m.rating_avg,
         m.jobs_completed, m.skills::text[] as skills, m.radius_km, st_y(m.base::geometry) as lat, st_x(m.base::geometry) as lng,
         (select coalesce(sum(amount_paise), 0) from commission_ledger l where l.mechanic_id = m.user_id) as due_paise,
         (select round(avg((response = 'accepted')::int) * 100) from dispatch_attempts a where a.mechanic_id = m.user_id and response in ('accepted', 'rejected', 'expired')) as accept_percent,
         (select count(*) from dispatch_attempts a where a.mechanic_id = m.user_id and a.response = 'rejected' and a.reject_reason is not null
            and exists (select 1 from job_events e where e.job_id = a.job_id and e.type = 'accepted' and e.actor_id = m.user_id)) as dropped,
         (select count(*) from disputes d join jobs j on j.id = d.job_id where j.mechanic_id = m.user_id) as disputes
       from mechanic_profiles m join users u on u.id = m.user_id and u.deleted_at is null
       where ($1 = '%%' or u.name ilike $1 or u.phone ilike $1 or m.garage_name ilike $1)
         and ($2 = '' or ($2 = 'suspended' and suspended_at is not null) or ($2 = 'online' and online) or id_check::text = $2)
       order by u.created_at desc limit 200`, [like(q), status]);
  });

  app.get('/admin/documents', async (request) => {
    await currentStaff(request, 'verifier');
    return many(pool, `select k.*, u.name, u.phone, m.garage_name, md.content_type from kyc_documents k join users u on u.id = k.mechanic_id
      join mechanic_profiles m on m.user_id = k.mechanic_id join media md on md.id = k.media_id where k.status = 'pending' order by k.created_at limit 100`);
  });

  app.post('/admin/documents/:id', async (request) => {
    const staff = await currentStaff(request, 'verifier');
    const { id } = s.params.parse(request.params);
    const b = z.object({ approve: z.boolean(), reason: s.text(300).optional() }).parse(request.body);
    if (!b.approve && !b.reason) throw invalid('reason_required');
    await tx(async (db) => {
      const doc = await one(db, `update kyc_documents set status = $2, refusal_reason = $3, reviewed_by = $4, reviewed_at = now()
        where id = $1 and status = 'pending' returning mechanic_id, kind`, [id, b.approve ? 'approved' : 'refused', b.reason ?? null, staff.id]);
      if (!doc) throw conflict('already_reviewed');
      // Going online needs one approved photo ID and an approved address proof.
      const state = (await one(db, `select bool_or(status = 'approved' and kind in ('pan', 'driving_licence', 'voter_id')) as photo_id,
          bool_or(status = 'approved' and kind = 'address_proof') as address, bool_or(status = 'pending') as pending
        from kyc_documents where mechanic_id = $1`, [doc.mechanic_id]))!;
      const complete = state.photo_id && state.address;
      await db.query('update mechanic_profiles set id_check = $2, online = online and $3 where user_id = $1',
        [doc.mechanic_id, complete ? 'approved' : state.pending ? 'pending' : b.approve ? 'pending' : 'refused', complete]);
      if (complete || !b.approve) await notify(db, doc.mechanic_id, 'kyc_result', { approved: b.approve ? 1 : 0 }, { channels: ['push', 'sms'] });
      await audit(db, staff.id, b.approve ? 'approve_document' : 'refuse_document', 'mechanic', doc.mechanic_id, { kind: doc.kind, reason: b.reason });
    });
    return { ok: true };
  });

  app.patch('/admin/mechanics/:id', async (request) => {
    const staff = await currentStaff(request, 'verifier');
    const { id } = s.params.parse(request.params);
    const b = z.object({ skillChecked: z.boolean().optional(), suspended: z.boolean().optional(), reason: s.text(300) }).parse(request.body);
    await tx(async (db) => {
      const result = await db.query(
        `update mechanic_profiles set skill_checked = coalesce($2, skill_checked),
           suspended_at = case when $3::boolean is null then suspended_at when $3 then coalesce(suspended_at, now()) end,
           online = online and not coalesce($3, false) where user_id = $1`, [id, b.skillChecked ?? null, b.suspended ?? null]);
      if (result.rowCount === 0) throw notFound();
      await audit(db, staff.id, 'update_mechanic', 'mechanic', id, b);
    });
    return { ok: true };
  });

  app.get('/admin/customers', async (request) => {
    await currentStaff(request);
    const { q } = search.parse(request.query);
    const [fleets, drivers] = await Promise.all([
      many(pool, `select f.id, f.name, u.name as owner, u.phone, f.approval_limit_paise,
          (select count(*) from vehicles v where v.fleet_id = f.id and v.archived_at is null) as vehicles,
          (select count(*) from jobs j where j.fleet_id = f.id) as jobs,
          (select coalesce(sum(i.total_paise), 0) from invoices i join jobs j on j.id = i.job_id where j.fleet_id = f.id) as spend_paise
        from fleets f join users u on u.id = f.owner_id where $1 = '%%' or f.name ilike $1 or u.phone ilike $1 or u.name ilike $1 order by f.created_at desc limit 200`, [like(q)]),
      many(pool, `select u.id, u.name, u.phone, u.email, u.phone_verified_at is not null as phone_checked, u.firebase_uid is not null as google, u.created_at, u.blocked_at, (select string_agg(registration, ', ') from vehicles v where v.driver_id = u.id) as vehicles,
          (select count(*) from jobs j where j.driver_id = u.id) as jobs
        from users u where 'driver' = any(u.roles) and u.deleted_at is null and ($1 = '%%' or u.name ilike $1 or u.phone ilike $1) order by u.created_at desc limit 200`, [like(q)]),
    ]);
    return { fleets, drivers };
  });

  app.post('/admin/users/:id/block', async (request) => {
    const staff = await currentStaff(request, 'admin');
    const { id } = s.params.parse(request.params);
    const b = z.object({ blocked: z.boolean(), reason: s.text(300) }).parse(request.body);
    if (id === staff.id) throw invalid('own_account');
    await tx(async (db) => {
      await db.query('update users set blocked_at = case when $2 then now() end where id = $1', [id, b.blocked]);
      await audit(db, staff.id, b.blocked ? 'block' : 'unblock', 'user', id, { reason: b.reason });
    });
    return { ok: true };
  });

  // Google sign-in has no code on the phone, so support helps when a number is already in use.
  app.post('/admin/users/:id/join-code', async (request) => {
    const staff = await currentStaff(request, 'dispatcher');
    const { id } = s.params.parse(request.params);
    return tx(async (db) => {
      const u = await one(db, `select (firebase_uid is not null or phone_verified_at is not null) as joined, exists(select 1 from staff where user_id = users.id) as staff
        from users where id = $1 and phone is not null and deleted_at is null for update`, [id]);
      if (!u) throw notFound();
      // This hands an account that is in use to another Google account, so only an administrator may do it.
      if ((u.joined || u.staff) && staff.staffRole !== 'admin') throw forbidden();
      const code = await joinCode(db, id);
      await audit(db, staff.id, 'join_code', 'user', id);
      return { code };
    });
  });
  app.post('/admin/users/:id/free-phone', async (request) => {
    const staff = await currentStaff(request, 'admin');
    const { id } = s.params.parse(request.params);
    const { reason } = z.object({ reason: s.text(300) }).parse(request.body);
    await tx(async (db) => {
      if (await one(db, `select 1 from jobs where (driver_id = $1 or mechanic_id = $1) and status not in ('paid', 'closed', 'cancelled', 'tow_required') limit 1`, [id])) throw invalid('open_job');
      const done = await db.query('update users set phone = null, phone_verified_at = null where id = $1 and firebase_uid is not null and deleted_at is null', [id]);
      if (done.rowCount === 0) throw notFound();
      await db.query('update mechanic_profiles set online = false where user_id = $1', [id]);
      await audit(db, staff.id, 'free_phone', 'user', id, { reason });
    });
    return { ok: true };
  });

  // Leads
  app.get('/admin/leads', async (request) => {
    await currentStaff(request, 'sales');
    return many(pool, `select l.*, u.name as assigned_name,
        (select min(due_at) from lead_activities a where a.lead_id = l.id and a.done_at is null and a.due_at is not null) as next_due
      from leads l left join users u on u.id = l.assigned_to order by l.updated_at desc limit 500`);
  });
  app.post('/admin/leads', async (request) => {
    const staff = await currentStaff(request, 'sales');
    const b = z.object({ kind: z.enum(['mechanic', 'fleet']), name: s.text(100), phone: s.phone, city: s.text(100).optional() }).parse(request.body);
    return one(pool, `insert into leads (kind, name, phone, city, source, assigned_to) values ($1, $2, $3, $4, 'staff', $5) returning id`,
      [b.kind, b.name, b.phone, b.city ?? null, staff.id]);
  });
  app.patch('/admin/leads/:id', async (request) => {
    const staff = await currentStaff(request, 'sales');
    const { id } = s.params.parse(request.params);
    const b = z.object({ stage: z.enum(['new', 'contacted', 'interested', 'onboarding', 'won', 'lost']) }).parse(request.body);
    await tx(async (db) => {
      const lead = await db.query('update leads set stage = $2, updated_at = now() where id = $1', [id, b.stage]);
      if (lead.rowCount === 0) throw notFound();
      await db.query(`insert into lead_activities (lead_id, kind, body, created_by) values ($1, 'stage', $2, $3)`, [id, b.stage, staff.id]);
    });
    return { ok: true };
  });
  app.get('/admin/leads/:id/activities', async (request) => {
    await currentStaff(request, 'sales');
    return many(pool, `select a.*, u.name as author from lead_activities a left join users u on u.id = a.created_by where lead_id = $1 order by a.id desc`, [s.params.parse(request.params).id]);
  });
  app.post('/admin/leads/:id/activities', async (request) => {
    const staff = await currentStaff(request, 'sales');
    const { id } = s.params.parse(request.params);
    const b = z.object({ kind: z.enum(['note', 'call', 'task']), body: s.text(2000), dueAt: z.iso.datetime({ offset: true }).optional() }).parse(request.body);
    await tx(async (db) => {
      await db.query('insert into lead_activities (lead_id, kind, body, due_at, created_by) values ($1, $2, $3, $4, $5)', [id, b.kind, b.body, b.dueAt ?? null, staff.id]);
      await db.query('update leads set updated_at = now() where id = $1', [id]);
    });
    return { ok: true };
  });
  app.post('/admin/activities/:id/done', async (request) => {
    await currentStaff(request, 'sales');
    const { id } = z.object({ id: z.coerce.number().int() }).parse(request.params);
    await pool.query('update lead_activities set done_at = now() where id = $1 and done_at is null', [id]);
    return { ok: true };
  });

  // Money
  app.get('/admin/rates', async (request) => {
    await currentStaff(request);
    return many(pool, 'select * from rate_cards order by fault, class');
  });
  app.put('/admin/rates', async (request) => {
    const staff = await currentStaff(request, 'finance');
    const b = z.object({ fault: s.fault, class: s.vehicleClass, labourMinPaise: s.paise, labourMaxPaise: s.paise })
      .refine((v) => v.labourMaxPaise >= v.labourMinPaise).parse(request.body);
    await tx(async (db) => {
      await db.query(`insert into rate_cards values ($1, $2, $3, $4) on conflict (fault, class) do update
        set labour_min_paise = excluded.labour_min_paise, labour_max_paise = excluded.labour_max_paise`, [b.fault, b.class, b.labourMinPaise, b.labourMaxPaise]);
      await audit(db, staff.id, 'update_rate', 'rate_card', `${b.fault}/${b.class}`, b);
    });
    return { ok: true };
  });
  app.get('/admin/money', async (request) => {
    await currentStaff(request, 'finance');
    const [dues, payments] = await Promise.all([
      many(pool, `select l.mechanic_id, u.name, u.phone, sum(l.amount_paise) as due_paise, max(l.created_at) as last_entry, m.upi_id, m.gateway_vendor_id
        from commission_ledger l join users u on u.id = l.mechanic_id join mechanic_profiles m on m.user_id = l.mechanic_id group by l.mechanic_id, u.name, u.phone, m.upi_id, m.gateway_vendor_id order by due_paise desc`),
      many(pool, `select p.*, j.number, m.name as mechanic_name from payments p join jobs j on j.id = p.job_id left join users m on m.id = j.mechanic_id order by p.created_at desc limit 200`),
    ]);
    return { dues, payments };
  });
  app.post('/admin/money/:id', async (request) => {
    const staff = await currentStaff(request, 'finance');
    const { id } = s.params.parse(request.params);
    const b = z.object({ kind: z.enum(['settlement', 'payout', 'adjustment']), amountPaise: z.number().int().refine((v) => v !== 0), note: s.text(300) }).parse(request.body);
    // A settlement is money received from the mechanic, so it always lowers what is due.
    // A payout is money sent to the mechanic, so it lowers what the company owes.
    const amount = b.kind === 'settlement' ? -Math.abs(b.amountPaise) : b.kind === 'payout' ? Math.abs(b.amountPaise) : b.amountPaise;
    await tx(async (db) => {
      await db.query('insert into commission_ledger (mechanic_id, kind, amount_paise, note, created_by) values ($1, $2, $3, $4, $5)', [id, b.kind, amount, b.note, staff.id]);
      await audit(db, staff.id, b.kind, 'mechanic', id, { amountPaise: amount, note: b.note });
    });
    return { ok: true };
  });

  // Quality
  app.get('/admin/disputes', async (request) => {
    await currentStaff(request, 'dispatcher', 'finance');
    return many(pool, `select d.*, j.number, v.registration, u.name as raised_by_name, m.name as mechanic_name, i.total_paise
      from disputes d join jobs j on j.id = d.job_id join vehicles v on v.id = j.vehicle_id join users u on u.id = d.raised_by
      left join users m on m.id = j.mechanic_id left join invoices i on i.job_id = j.id order by d.status, d.created_at desc limit 200`);
  });
  app.post('/admin/disputes/:id', async (request) => {
    const staff = await currentStaff(request, 'dispatcher', 'finance');
    const { id } = s.params.parse(request.params);
    const b = z.object({ resolution: s.text(2000), adjustmentPaise: s.paise.default(0) }).parse(request.body);
    await tx(async (db) => {
      const d = await one(db, `update disputes set status = 'resolved', resolution = $2, adjustment_paise = $3, resolved_by = $4, resolved_at = now()
        where id = $1 and status = 'open' returning job_id`, [id, b.resolution, b.adjustmentPaise, staff.id]);
      if (!d) throw conflict('already_resolved');
      await audit(db, staff.id, 'resolve_dispute', 'job', d.job_id, b);
    });
    return { ok: true };
  });
  // People and messages reported from the chat of either app.
  app.get('/admin/user-reports', async (request) => {
    await currentStaff(request, 'dispatcher');
    return many(pool, `select r.id, r.job_id, r.reported_id, r.reason, r.note, r.status, r.resolution, r.created_at, r.message_id, j.number,
        a.name as reporter, a.phone as reporter_phone, b.name as reported, b.phone as reported_phone, b.blocked_at, b.deleted_at, r.reported_id = j.mechanic_id as reported_is_mechanic,
        m.body, m.media_id, m.removed_at, md.content_type, s.name as resolved_by_name,
        (select count(distinct x.reporter_id) from user_reports x where x.reported_id = r.reported_id) as reporters,
        (select count(*) from user_blocks x where x.blocked_id = r.reported_id) as blocked_by
      from user_reports r join jobs j on j.id = r.job_id join users a on a.id = r.reporter_id join users b on b.id = r.reported_id
      left join messages m on m.id = r.message_id left join media md on md.id = m.media_id left join users s on s.id = r.resolved_by
      order by r.status, r.created_at desc limit 200`);
  });
  app.post('/admin/user-reports/:id', async (request) => {
    const staff = await currentStaff(request, 'dispatcher');
    const { id } = s.params.parse(request.params);
    const b = z.object({ resolution: s.text(1000), removeMessage: z.boolean().default(false), blockUser: z.boolean().default(false) }).parse(request.body);
    if (b.blockUser && staff.staffRole !== 'admin') throw forbidden();
    await tx(async (db) => {
      const r = await one(db, `update user_reports set status = 'resolved', resolution = $2, resolved_by = $3, resolved_at = now()
        where id = $1 and status = 'open' returning reported_id, message_id`, [id, b.resolution, staff.id]);
      if (!r) throw conflict('already_resolved');
      if (b.removeMessage && r.message_id) await db.query('update messages set removed_at = coalesce(removed_at, now()) where id = $1', [r.message_id]);
      if (b.blockUser) {
        if (r.reported_id === staff.id) throw invalid('own_account');
        // A closed account cannot finish a repair, and the other side would be left at the roadside.
        if (await one(db, `select 1 from jobs where (driver_id = $1 or mechanic_id = $1) and status not in ('paid', 'closed', 'cancelled', 'tow_required') limit 1`, [r.reported_id])) throw conflict('open_job');
        await db.query('update users set blocked_at = coalesce(blocked_at, now()) where id = $1', [r.reported_id]);
        await audit(db, staff.id, 'block', 'user', r.reported_id, { reason: b.resolution });
      }
      await audit(db, staff.id, 'resolve_report', 'user', r.reported_id, b);
    });
    return { ok: true };
  });
  app.get('/admin/audits', async (request) => {
    await currentStaff(request, 'verifier');
    return many(pool, `select j.id, j.number, j.fault, j.completed_at, v.registration, m.name as mechanic_name, a.result, a.note,
        (select coalesce(json_agg(json_build_object('id', md.id, 'kind', md.kind) order by md.created_at), '[]') from media md where md.job_id = j.id and md.content_type like 'image/%') as photos
      from jobs j join vehicles v on v.id = j.vehicle_id left join users m on m.id = j.mechanic_id left join audits a on a.job_id = j.id
      where j.completed_at is not null order by (a.job_id is null) desc, j.completed_at desc limit 60`);
  });
  app.post('/admin/audits/:id', async (request) => {
    const staff = await currentStaff(request, 'verifier');
    const { id } = s.params.parse(request.params);
    const b = z.object({ result: z.enum(['ok', 'issue']), note: s.text(1000).optional() }).parse(request.body);
    await pool.query(`insert into audits (job_id, result, note, audited_by) values ($1, $2, $3, $4)
      on conflict (job_id) do update set result = excluded.result, note = excluded.note, audited_by = excluded.audited_by`, [id, b.result, b.note ?? null, staff.id]);
    return { ok: true };
  });

  app.get('/admin/coverage', async (request) => {
    await currentStaff(request);
    const [segments, hours] = await Promise.all([
      many(pool, `select c.id, c.slug, c.highway, c.name_en, c.name_hi, c.live, round(st_length(c.path) / 1000) as km, st_asgeojson(c.path)::json -> 'coordinates' as path,
          (select count(*) from mechanic_profiles m where m.id_check = 'approved' and m.suspended_at is null and st_dwithin(m.base, c.path, 25000)) as mechanics,
          (select count(*) from mechanic_profiles m where m.id_check = 'approved' and m.suspended_at is null and m.night_available and st_dwithin(m.base, c.path, 25000)) as night_mechanics,
          (select count(*) from jobs j where j.segment_id = c.id and j.created_at > now() - interval '30 days') as jobs,
          (select round(percentile_cont(0.5) within group (order by extract(epoch from arrived_at - created_at) / 60)) from jobs j where j.segment_id = c.id and arrived_at is not null) as minutes
        from corridor_segments c order by c.name_en`),
      many(pool, `select h as hour, count(j.id) as jobs from generate_series(0, 23) h
        left join jobs j on extract(hour from j.created_at at time zone 'Asia/Kolkata') = h and j.created_at > now() - interval '30 days' group by h order by h`),
    ]);
    return { segments, hours };
  });
  app.patch('/admin/coverage/:id', async (request) => {
    const staff = await currentStaff(request, 'admin');
    const { id } = s.params.parse(request.params);
    const { live } = z.object({ live: z.boolean() }).parse(request.body);
    await tx(async (db) => {
      await db.query('update corridor_segments set live = $2 where id = $1', [id, live]);
      await audit(db, staff.id, live ? 'open_corridor' : 'close_corridor', 'corridor', id);
    });
    return { ok: true };
  });

  // Settings, staff and history
  app.get('/admin/settings', async (request) => {
    await currentStaff(request, 'admin');
    const [settings, staff, log] = await Promise.all([
      one(pool, 'select * from settings'),
      many(pool, 'select u.id, u.name, u.phone, st.email, st.password_hash is not null as has_password, st.role, st.active from staff st join users u on u.id = st.user_id order by u.name'),
      many(pool, 'select a.*, u.name as actor from audit_log a left join users u on u.id = a.actor_id order by a.id desc limit 100'),
    ]);
    return { settings, staff, log };
  });
  app.patch('/admin/settings', async (request) => {
    const staff = await currentStaff(request, 'admin');
    const b = z.object({
      wave_radii_km: z.array(z.number().int().min(1).max(100)).min(1).max(5).refine((r) => r.every((v, i) => i === 0 || v > r[i - 1]!)),
      wave_seconds: z.number().int().min(10).max(300), commission_bps: z.number().int().min(0).max(5000),
      night_fee_paise: s.paise, visit_base_paise: s.paise, visit_per_km_paise: s.paise,
      night_start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), night_end: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
      reapproval_bps: z.number().int().min(0).max(10_000), location_retention_days: z.number().int().min(1).max(365), helpline: z.string().max(20),
      online_payments: z.boolean(), mechanic_payout: z.enum(['manual', 'split']),
    }).partial().parse(request.body);
    const entries = Object.entries(b);
    if (entries.length === 0) return { ok: true };
    await tx(async (db) => {
      // Column names come from the fixed schema above, never from the request.
      await db.query(`update settings set ${entries.map(([key], i) => `${key} = $${i + 1}`).join(', ')}`, entries.map(([, v]) => v));
      await audit(db, staff.id, 'update_settings', 'settings', null, b);
    });
    return { ok: true };
  });
  app.put('/admin/staff', async (request) => {
    const admin = await currentStaff(request, 'admin');
    const b = z.object({
      id: s.id.optional(), email: s.email, name: s.text(80), phone: s.phone.optional(),
      role: z.enum(['admin', 'dispatcher', 'verifier', 'finance', 'sales']), active: z.boolean(),
    }).parse(request.body);
    if (b.id === admin.id && (!b.active || b.role !== 'admin')) throw invalid('own_account');
    try {
      return await tx(async (db) => {
        let id = b.id;
        if (id) {
          if (!await one(db, 'select 1 from staff where user_id = $1 for update', [id])) throw notFound();
          // A driver or mechanic who is also staff keeps their number, because they sign in to the app with it.
          await db.query(`update users set name = $2, phone = case when $3::text is null and not roles <@ '{staff}' then phone else $3 end where id = $1`,
            [id, b.name, b.phone ?? null]);
        } else {
          if (b.phone && await one(db, 'select 1 from staff join users u on u.id = user_id where u.phone = $1', [b.phone])) throw conflict('phone_taken');
          id = (await one(db, `insert into users (phone, name, language, roles) values ($1, $2, 'en', '{staff}') on conflict (phone) do update
            set name = excluded.name, roles = array(select distinct r from unnest(users.roles || excluded.roles) r) returning id`, [b.phone ?? null, b.name]))!.id as string;
        }
        await db.query(`insert into staff (user_id, email, role, active) values ($1, $2, $3, $4) on conflict (user_id) do update
          set email = excluded.email, role = excluded.role, active = excluded.active`, [id, b.email, b.role, b.active]);
        if (!b.active) await db.query(`delete from sessions where user_id = $1 and app = 'admin'`, [id]);
        await audit(db, admin.id, 'update_staff', 'user', id, { email: b.email, role: b.role, active: b.active });
        return { id, passwordLink: !b.id && b.active ? await passwordLink(db, id) : null };
      });
    } catch (error: any) {
      if (error.code === '23505') throw conflict(String(error.constraint).includes('email') ? 'email_taken' : 'phone_taken');
      throw error;
    }
  });
  app.post('/admin/staff/:id/password-link', async (request) => {
    const admin = await currentStaff(request, 'admin');
    const { id } = s.params.parse(request.params);
    return tx(async (db) => {
      const link = await passwordLink(db, id);
      await audit(db, admin.id, 'password_link', 'user', id);
      return { passwordLink: link };
    });
  });
}
