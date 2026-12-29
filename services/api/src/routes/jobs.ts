import type { FastifyInstance, FastifyRequest, RouteShorthandOptions } from 'fastify';
import { z } from 'zod';
import { currentStaff, currentUser, type User } from '../auth.ts';
import { connectors } from '../connectors/index.ts';
import { many, one, pool, tx, type Db, type Row } from '../db.ts';
import { restart } from '../dispatch.ts';
import { conflict, forbidden, invalid } from '../errors.ts';
import { addEvent } from '../events.ts';
import { notifyDispatchers } from '../notify.ts';
import { makeJobBill, sendBill } from '../bills.ts';
import * as jobs from '../jobs.ts';
import * as safety from '../safety.ts';
import * as s from '../schemas.ts';

export const jobList = `select j.id, j.number, j.status, j.fault, j.landmark, j.created_at, j.completed_at, j.eta_minutes, j.eway_expires_at,
    j.range_min_paise, j.range_max_paise, v.registration, m.name as mechanic_name, d.name as driver_name,
    (select total_paise from invoices i where i.job_id = j.id) as total_paise
  from jobs j join vehicles v on v.id = j.vehicle_id left join users m on m.id = j.mechanic_id left join users d on d.id = j.driver_id
  left join fleets f on f.id = j.fleet_id`;

export async function jobRoutes(app: FastifyInstance) {
  app.post('/jobs', async (request) => {
    const user = await currentUser(request, 'driver');
    const body = s.newJob.parse(request.body);
    const job = await tx((db) => jobs.createJob(db, user, body));
    return { id: job.id };
  });

  app.get('/jobs', async (request) => {
    const user = await currentUser(request);
    if (user.app === 'mechanic') {
      return many(pool, `${jobList} where j.mechanic_id = $1 order by j.created_at desc limit 100`, [user.id]);
    }
    return many(pool, `${jobList} where j.driver_id = $1 or j.created_by = $1 or f.owner_id = $1 order by j.created_at desc limit 200`, [user.id]);
  });

  app.get('/jobs/:id', async (request) => {
    const user = await currentUser(request);
    const { job, viewer } = await jobs.loadJob(pool, s.params.parse(request.params).id, user);
    return jobs.jobView(pool, job, viewer);
  });

  /** Runs one change with the job locked, then returns the fresh job. */
  function action<T extends z.ZodType>(name: string, schema: T,
    run: (db: Db, ctx: { job: Row; viewer: jobs.Viewer; user: User }, body: z.output<T>) => Promise<unknown>, options: RouteShorthandOptions = {}) {
    app.post(`/jobs/:id/${name}`, options, async (request: FastifyRequest) => {
      const user = await currentUser(request);
      const { id } = s.params.parse(request.params);
      const body = schema.parse(request.body ?? {});
      await tx(async (db) => run(db, { ...await jobs.loadJob(db, id, user, true), user }, body));
      const { job, viewer } = await jobs.loadJob(pool, id, user).catch(() => ({ job: undefined, viewer: undefined }));
      // A mechanic who has just dropped the job can no longer see it.
      return job ? jobs.jobView(pool, job, viewer!) : { id, released: true };
    });
  }
  const none = z.object({});

  action('cancel', z.object({ reason: s.text(200) }), (db, c, b) => jobs.cancel(db, c.job, c.viewer, c.user, b.reason));
  action('travel', none, (db, c) => jobs.startTravel(db, c.job, c.viewer, c.user));
  // The code is four digits, so guesses are limited per mechanic and job.
  action('arrive', z.object({ code: z.string().regex(/^\d{4}$/) }), (db, c, b) => jobs.arrive(db, c.job, c.viewer, c.user, b.code),
    { config: { rateLimit: { max: 5, timeWindow: '10 minutes', keyGenerator: (r: FastifyRequest) => `${r.url}|${r.headers.authorization}` } } });
  action('estimate', z.object({
    labourPaise: s.paise, note: s.text(1000).optional(),
    parts: z.array(z.object({ name: s.text(80), quantity: z.number().int().min(1).max(99), unitPaise: s.paise, photoId: s.id.optional(), billId: s.id.optional() })).max(30).default([]),
  }), (db, c, b) => jobs.sendEstimate(db, c.job, c.viewer, c.user, b));
  action('estimate/approve', none, (db, c) => jobs.decideEstimate(db, c.job, true, { viewer: c.viewer, userId: c.user.id }));
  action('estimate/reject', none, (db, c) => jobs.decideEstimate(db, c.job, false, { viewer: c.viewer, userId: c.user.id }));
  action('part-proof', z.object({ partId: s.id, photoId: s.id.optional(), billId: s.id.optional() }),
    (db, c, b) => jobs.attachPartProof(db, c.job, c.viewer, c.user, b.partId, b.photoId, b.billId));
  action('repair', none, (db, c) => jobs.startRepair(db, c.job, c.viewer, c.user));
  action('finish', none, (db, c) => jobs.finishWork(db, c.job, c.viewer, c.user));
  action('bill', s.bill, (db, c, b) => makeJobBill(db, c.job, c.viewer, c.user, b));
  action('send-bill', z.object({ phone: s.phone.optional(), purpose: z.enum(['pay', 'refund', 'record']), note: s.text(300).optional() }),
    (db, c, b) => sendBill(db, c.job, c.viewer, c.user, b));
  action('confirm', none, (db, c) => jobs.confirmWork(db, c.job, c.viewer, c.user));
  action('pay', z.object({ method: z.enum(['upi', 'cash']), reference: s.text(60).optional() }),
    (db, c, b) => jobs.recordPayment(db, c.job, c.viewer, c.user, b.method, b.reference));
  action('rate', z.object({ score: z.number().int().min(1).max(5), details: z.record(s.text(30), z.number().int().min(1).max(5)).default({}), comment: s.text(1000).optional(), voiceId: s.id.optional() }),
    (db, c, b) => jobs.rate(db, c.job, c.viewer, c.user, b.score, b.details, b.comment, b.voiceId));
  action('dispute', z.object({ kind: z.enum(['same_fault', 'wrong_bill', 'behaviour', 'payment', 'other']), description: s.text(2000) }),
    (db, c, b) => jobs.dispute(db, c.job, c.viewer, c.user, b.kind, b.description));
  action('tow', none, (db, c) => jobs.chooseTow(db, c.job, c.viewer, c.user));
  action('search-again', none, (db, c) => {
    if (c.viewer === 'mechanic') throw forbidden();
    return restart(db, c.job.id, ['no_supply'], c.user.id, 'customer waits');
  });
  action('location', z.object({ ...s.point, landmark: s.text(200).optional() }), async (db, c, b) => {
    if (c.viewer === 'mechanic') throw forbidden();
    if (!['matching', 'no_supply', 'accepted', 'en_route'].includes(c.job.status)) throw conflict('wrong_status');
    await db.query('update jobs set location = st_point($3, $2, 4326)::geography, landmark = coalesce($4, landmark) where id = $1',
      [c.job.id, b.lat, b.lng, b.landmark ?? null]);
    await addEvent(db, c.job.id, 'location_changed', c.user.id, { lat: b.lat, lng: b.lng });
  });
  action('eway', z.object({ expiresAt: z.iso.datetime({ offset: true }).nullable() }), async (db, c, b) => {
    if (c.viewer === 'mechanic') throw forbidden();
    await db.query('update jobs set eway_expires_at = $2 where id = $1', [c.job.id, b.expiresAt]);
    await db.query(`delete from job_events where job_id = $1 and type in ('eway_2h', 'eway_6h')`, [c.job.id]);
  });
  // Night safety check-in from either side.
  action('check-in', z.object({ safe: z.boolean() }), async (db, c, b) => {
    await addEvent(db, c.job.id, b.safe ? 'check_in' : 'emergency', c.user.id);
    if (!b.safe) await notifyDispatchers(db, c.job.number, `emergency reported by ${c.viewer}`);
  });

  // Both apps read the chat here, without what a block or our team has hidden. The CRM reads every message below.
  app.get('/jobs/:id/chat', async (request) => {
    const user = await currentUser(request);
    const { job } = await jobs.loadJob(pool, s.params.parse(request.params).id, user);
    return safety.chat(pool, job, user);
  });
  app.post('/jobs/:id/block', async (request) => {
    const user = await currentUser(request);
    const { userId } = z.object({ userId: s.id }).parse(request.body);
    const { id } = s.params.parse(request.params);
    await tx(async (db) => safety.block(db, (await jobs.loadJob(db, id, user)).job, user, userId));
    return { ok: true };
  });
  app.post('/jobs/:id/report', { config: { rateLimit: { max: 10, timeWindow: '10 minutes' } } }, async (request) => {
    const user = await currentUser(request);
    const body = z.object({ userId: s.id, messageId: z.number().int().positive().optional(), reason: z.enum(safety.REASONS), note: s.text(1000).optional() }).parse(request.body);
    const { id } = s.params.parse(request.params);
    await tx(async (db) => safety.report(db, (await jobs.loadJob(db, id, user)).job, user, body));
    return { ok: true };
  });
  app.get('/me/blocks', async (request) => {
    const user = await currentUser(request);
    return many(pool, `select u.id, u.name, b.created_at from user_blocks b join users u on u.id = b.blocked_id where b.blocker_id = $1 order by b.created_at desc`, [user.id]);
  });
  app.delete('/me/blocks/:id', async (request) => {
    const user = await currentUser(request);
    await pool.query('delete from user_blocks where blocker_id = $1 and blocked_id = $2', [user.id, s.params.parse(request.params).id]);
    return { ok: true };
  });

  app.get('/jobs/:id/messages', async (request) => {
    const user = await currentStaff(request);
    const { id } = s.params.parse(request.params);
    await jobs.loadJob(pool, id, user);
    return many(pool,
      `select m.id, m.removed_at, m.body, m.media_id, m.created_at, m.sender_id, u.name as sender, md.content_type
       from messages m join users u on u.id = m.sender_id left join media md on md.id = m.media_id where m.job_id = $1 order by m.id`, [id]);
  });
  app.post('/jobs/:id/messages', async (request) => {
    const user = await currentUser(request);
    const { id } = s.params.parse(request.params);
    const body = z.object({ body: s.text(1000).optional(), mediaId: s.id.optional() }).parse(request.body);
    if (!body.body && !body.mediaId) throw invalid('empty_message');
    const { job } = await jobs.loadJob(pool, id, user);
    await safety.checkCanWrite(pool, job, user);
    await jobs.checkFiles(pool, id, user.id, [body.mediaId]);
    return one(pool, 'insert into messages (job_id, sender_id, body, media_id) values ($1, $2, $3, $4) returning id',
      [id, user.id, body.body ?? null, body.mediaId ?? null]);
  });

  app.post('/jobs/:id/call', async (request) => {
    const user = await currentUser(request);
    const { job, viewer } = await jobs.loadJob(pool, s.params.parse(request.params).id, user);
    if (jobs.FINISHED.includes(job.status)) throw conflict('nobody_to_call');
    const otherId = viewer === 'mechanic' ? job.driver_id ?? job.created_by : job.mechanic_id;
    const other = otherId && await one(pool, 'select phone from users where id = $1', [otherId]);
    if (!other) throw conflict('nobody_to_call');
    const masked = user.phone && await connectors.voice.connect(user.phone, other.phone);
    return masked ? { masked: true } : { masked: false, phone: other.phone };
  });
}
