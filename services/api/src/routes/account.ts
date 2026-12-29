import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { currentUser, deleteAccount, requestOtp, setPhone, signInGoogle, signOut, verifyOtp } from '../auth.ts';
import { config } from '../config.ts';
import { connectors, newStorageKey } from '../connectors/index.ts';
import { many, one, pool, tx } from '../db.ts';
import { conflict, invalid, notFound } from '../errors.ts';
import { loadJob } from '../jobs.ts';
import { quote } from '../pricing.ts';
import * as s from '../schemas.ts';
import { mayUseTruck } from './trucks.ts';
import { setPassword, signInStaff } from '../staff.ts';

const MEDIA_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'audio/mp4', 'audio/aac', 'audio/mpeg', 'audio/ogg', 'application/pdf'];
const JOB_MEDIA = ['fault_photo', 'voice_note', 'diagnosis', 'before', 'after', 'old_part', 'part', 'part_bill', 'evidence'] as const;

export async function accountRoutes(app: FastifyInstance) {
  app.post('/auth/otp', { config: { rateLimit: { max: 100, timeWindow: '10 minutes' } } }, async (request) => {
    await requestOtp(z.object({ phone: s.phone }).parse(request.body).phone);
    return { ok: true };
  });

  app.post('/auth/verify', { config: { rateLimit: { max: 200, timeWindow: '10 minutes' } } }, async (request) => {
    const body = z.object({ phone: s.phone, code: z.string().regex(/^\d{6}$/), app: z.enum(['driver', 'mechanic']) }).parse(request.body);
    return { token: await verifyOtp(body.phone, body.code, body.app) };
  });

  app.post('/auth/google', { config: { rateLimit: { max: 200, timeWindow: '10 minutes' } } }, async (request) => {
    const body = z.object({ token: z.string().max(5000), app: z.enum(['driver', 'mechanic']) }).parse(request.body);
    return { token: await signInGoogle(body.token, body.app) };
  });
  app.post('/me/phone', { config: { rateLimit: { max: 20, timeWindow: '10 minutes' } } }, async (request) => {
    const user = await currentUser(request, undefined, true);
    if (user.app === 'admin') throw invalid('staff_account');
    const body = z.object({ phone: s.phone, code: z.string().regex(/^\d{6}$/).optional() }).parse(request.body);
    await setPhone(user, body.phone, body.code);
    return { ok: true };
  });

  // CRM staff
  app.post('/auth/staff', { config: { rateLimit: { max: 50, timeWindow: '10 minutes' } } }, async (request) => {
    const body = z.object({ email: s.email, password: z.string().min(1).max(200) }).parse(request.body);
    return { token: await signInStaff(body.email, body.password) };
  });
  app.post('/auth/staff/password', { config: { rateLimit: { max: 50, timeWindow: '10 minutes' } } }, async (request) => {
    const body = z.object({ token: z.string().max(500), password: z.string().min(12).max(200) }).parse(request.body);
    await setPassword(body.token, body.password);
    return { ok: true };
  });

  app.post('/auth/logout', async (request) => { await signOut(request); return { ok: true }; });

  app.get('/config', async () => {
    const row = (await one(pool, 'select helpline, wave_seconds, wave_radii_km from settings'))!;
    return { helpline: row.helpline, waveSeconds: row.wave_seconds, radiiKm: row.wave_radii_km,
      login: { google: Boolean(config.firebaseProjectId), sms: config.smsLogin, test: config.testLogin } };
  });

  app.get('/me', async (request) => {
    const user = await currentUser(request, undefined, true);
    // Version 1 did not include the terms of use, so those people are asked once more.
    const consent = await one(pool,
      `select granted and version <> '1' as granted from consents where user_id = $1 and purpose = 'service' order by id desc limit 1`, [user.id]);
    const fleet = await one(pool, 'select id, name, approval_limit_paise from fleets where owner_id = $1', [user.id]);
    const email = (await one(pool, 'select email from users where id = $1', [user.id]))!.email;
    return { ...user, email, consented: consent?.granted ?? false, fleet: fleet ?? null };
  });

  app.patch('/me', async (request) => {
    const user = await currentUser(request, undefined, true);
    const body = z.object({
      name: s.text(80).optional(), language: z.enum(['hi', 'en']).optional(),
      roles: z.array(z.enum(['driver', 'owner'])).max(2).optional(), pushToken: z.string().max(4096).nullable().optional(),
    }).parse(request.body);
    await pool.query(
      `update users set name = coalesce($2, name), language = coalesce($3, language),
         roles = case when $4::user_role[] is null then roles
           else (select coalesce(array_agg(distinct r), '{}') from unnest($4::user_role[] ||
             array(select x from unnest(roles) x where x in ('mechanic', 'staff'))) r) end,
         push_token = case when $6 then $5 else push_token end where id = $1`,
      [user.id, body.name ?? null, body.language ?? null, body.roles ?? null, body.pushToken ?? null, body.pushToken !== undefined]);
    return { ok: true };
  });

  app.post('/me/consent', async (request) => {
    const user = await currentUser(request, undefined, true);
    const body = z.object({ version: s.text(20), granted: z.boolean() }).parse(request.body);
    await pool.query(`insert into consents (user_id, purpose, version, granted) values ($1, 'service', $2, $3)`, [user.id, body.version, body.granted]);
    return { ok: true };
  });

  app.delete('/me', async (request) => {
    const user = await currentUser(request, undefined, true);
    if (user.app === 'admin') throw invalid('staff_account');
    const uid = (await one(pool, 'select firebase_uid from users where id = $1', [user.id]))!.firebase_uid;
    await tx((db) => deleteAccount(db, user.id));
    // Our own record is already gone. If Google cannot be reached, the log says which sign-in to remove by hand.
    if (uid) await connectors.accounts?.remove(uid).catch((error) => console.error('firebase account not removed', uid, error));
    return { ok: true };
  });

  app.get('/quote', async (request) => {
    await currentUser(request);
    const query = z.object({ fault: s.fault, class: s.vehicleClass }).parse(request.query);
    return quote(pool, query.fault, query.class);
  });

  // Vehicles: a driver sees the trucks they drive or added; an owner sees the fleet.
  app.get('/vehicles', async (request) => {
    const user = await currentUser(request, 'driver');
    return many(pool,
      `select v.*, d.name as driver_name, d.phone as driver_phone,
         (select count(*) from vehicle_papers p where p.vehicle_id = v.id and p.expires_on < (now() at time zone 'Asia/Kolkata')::date + 30) as papers_due,
         (select j.id from jobs j where j.vehicle_id = v.id and j.status not in ('paid', 'closed', 'cancelled', 'tow_required')
          limit 1) as open_job_id
       from vehicles v left join fleets f on f.id = v.fleet_id left join users d on d.id = v.driver_id
       where v.archived_at is null and (v.driver_id = $1 or v.created_by = $1 or f.owner_id = $1) order by v.registration`, [user.id]);
  });

  app.post('/vehicles', async (request) => {
    const user = await currentUser(request, 'driver');
    const body = s.newVehicle.extend({ asOwner: z.boolean().default(false) }).parse(request.body);
    const fleet = body.asOwner ? await one(pool, 'select id from fleets where owner_id = $1', [user.id]) : undefined;
    if (body.asOwner && !fleet) throw conflict('no_fleet');
    return one(pool,
      `insert into vehicles (registration, make, model, class, bs_stage, fleet_id, driver_id, created_by)
       values ($1, $2, $3, $4, $5, $6, $7, $8) returning *`,
      [body.registration, body.make, body.model ?? null, body.class, body.bsStage ?? null, fleet?.id ?? null, body.asOwner ? null : user.id, user.id])
      .catch((error) => { throw error.code === '23505' ? conflict('vehicle_exists') : error; });
  });

  app.patch('/vehicles/:id', async (request) => {
    const user = await currentUser(request, 'driver');
    const { id } = s.params.parse(request.params);
    const body = s.newVehicle.omit({ registration: true }).partial().extend({ driverId: s.id.nullable().optional(), archived: z.boolean().optional() }).parse(request.body);
    const vehicle = await one(pool,
      `select v.*, f.owner_id from vehicles v left join fleets f on f.id = v.fleet_id where v.id = $1 and v.archived_at is null`, [id]);
    if (!vehicle || (vehicle.fleet_id ? vehicle.owner_id !== user.id : vehicle.created_by !== user.id)) throw notFound();
    if (body.driverId) {
      const member = await one(pool, 'select 1 from fleet_drivers where fleet_id = $1 and driver_id = $2', [vehicle.fleet_id, body.driverId]);
      if (!member) throw invalid('not_in_fleet');
    }
    return one(pool,
      `update vehicles set make = coalesce($2, make), model = coalesce($3, model), class = coalesce($4, class),
         bs_stage = coalesce($5, bs_stage), driver_id = case when $7 then $6::uuid else driver_id end,
         archived_at = case when $8 then now() end where id = $1 returning *`,
      [id, body.make ?? null, body.model ?? null, body.class ?? null, body.bsStage ?? null, body.driverId ?? null, body.driverId !== undefined, body.archived ?? false]);
  });

  // Files are sent as the raw request body.
  app.addContentTypeParser(MEDIA_TYPES, { parseAs: 'buffer', bodyLimit: 8 * 1024 * 1024 }, (_request, body, done) => done(null, body));

  app.post('/media', async (request) => {
    const user = await currentUser(request);
    const query = z.object({ kind: z.enum([...JOB_MEDIA, 'kyc', 'profile', 'vehicle_paper']), jobId: s.id.optional() }).parse(request.query);
    if (!Buffer.isBuffer(request.body) || request.body.length === 0) throw invalid('empty_file');
    const needsJob = (JOB_MEDIA as readonly string[]).includes(query.kind);
    if (needsJob !== Boolean(query.jobId)) throw invalid('job_required');
    if (query.jobId) await loadJob(pool, query.jobId, user);
    const key = newStorageKey();
    const type = request.headers['content-type']!.split(';')[0]!;
    await connectors.storage.put(key, request.body, type);
    return one(pool,
      `insert into media (owner_id, job_id, kind, content_type, storage_key, size_bytes) values ($1, $2, $3, $4, $5, $6) returning id, kind`,
      [user.id, query.jobId ?? null, query.kind, type, key, request.body.length]);
  });

  app.get('/media/:id', async (request, reply) => {
    const user = await currentUser(request);
    const { id } = s.params.parse(request.params);
    const media = await one(pool, 'select * from media where id = $1', [id]);
    if (!media) throw notFound();
    if (media.job_id) {
      const { viewer } = await loadJob(pool, media.job_id, user);
      if (viewer !== 'staff' && await one(pool, 'select 1 from messages where media_id = $1 and removed_at is not null', [id])) throw notFound();
    }
    else if (media.kind === 'kyc') {
      const verifier = user.staffRole === 'admin' || user.staffRole === 'verifier';
      if (media.owner_id !== user.id && !verifier) throw notFound();
    } else if (media.kind === 'vehicle_paper') {
      const truck = await one(pool, 'select vehicle_id from vehicle_papers where media_id = $1', [id]);
      if (media.owner_id !== user.id && !(truck && await mayUseTruck(truck.vehicle_id, user.id))) throw notFound();
    } // Profile photos are visible to any signed-in user: the driver must recognise the mechanic.
    reply.header('content-type', media.content_type).header('cache-control', 'private, max-age=86400').header('x-content-type-options', 'nosniff');
    return connectors.storage.get(media.storage_key);
  });
}
