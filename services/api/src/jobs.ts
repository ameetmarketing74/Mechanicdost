import { randomBytes, randomInt } from 'node:crypto';
import { signLink, type User } from './auth.ts';
import { billOfJob, saveJobBill } from './bills.ts';
import { many, one, type Db, type Row } from './db.ts';
import { customers, restart } from './dispatch.ts';
import { conflict, forbidden, invalid, notFound } from './errors.ts';
import { addEvent } from './events.ts';
import { notify, notifyDispatchers, rupees, websiteLink } from './notify.ts';
import { quote, settings, visitFee } from './pricing.ts';

export type Viewer = 'driver' | 'owner' | 'mechanic' | 'staff';
const JOB = `j.*, st_y(j.location::geometry) as lat, st_x(j.location::geometry) as lng`;

/** Loads a job and works out what this person is to it. Strangers get "not found". */
export async function loadJob(db: Db, id: string, user: User, lock = false): Promise<{ job: Row; viewer: Viewer }> {
  const job = await one(db,
    `select ${JOB}, (select owner_id from fleets f where f.id = j.fleet_id) as owner_id from jobs j
     where j.id = $1 ${lock ? 'for update of j' : ''}`, [id]);
  if (!job) throw notFound();
  if (user.app === 'admin' && user.staffRole) return { job, viewer: 'staff' };
  if (user.app === 'mechanic') {
    if (job.mechanic_id === user.id) return { job, viewer: 'mechanic' };
    throw notFound();
  }
  if (job.owner_id === user.id) return { job, viewer: 'owner' };
  if (job.driver_id === user.id || job.created_by === user.id) return { job, viewer: 'driver' };
  throw notFound();
}

export const FINISHED = ['paid', 'closed', 'cancelled', 'tow_required'];

/** Files named in a request must have been uploaded to this job by the same person. */
export async function checkFiles(db: Db, jobId: string, userId: string, ids: (string | undefined)[]) {
  const wanted = [...new Set(ids.filter(Boolean))];
  if (wanted.length === 0) return;
  const found = await one(db, 'select count(*) as n from media where id = any($1::uuid[]) and job_id = $2 and owner_id = $3', [wanted, jobId, userId]);
  if (found!.n !== wanted.length) throw invalid('wrong_file');
}

function only(viewer: Viewer, ...allowed: Viewer[]) {
  if (!allowed.includes(viewer)) throw forbidden();
}

async function move(db: Db, job: Row, from: string[], to: string, extra = '') {
  const result = await db.query(`update jobs set status = $2 ${extra} where id = $1 and status = any($3::job_status[])`, [job.id, to, from]);
  if (result.rowCount === 0) throw conflict('wrong_status');
}

export interface NewJob {
  clientKey: string; vehicleId: string; fault: string; lat: number; lng: number; accuracyM?: number;
  landmark?: string; note?: string; injury: boolean; safeSpot?: boolean; loaded?: boolean; hazardous: boolean;
  ewayExpiresAt?: string; mockLocation?: boolean; callerPhone?: string; reworkOf?: string;
}

export async function createJob(db: Db, user: User, input: NewJob): Promise<Row> {
  // The phone retries on a weak network; the same request must give the same job.
  const existing = await one(db, 'select id, created_by from jobs where client_key = $1', [input.clientKey]);
  if (existing) {
    if (existing.created_by !== user.id) throw conflict('duplicate_key');
    return existing;
  }
  const vehicle = await one(db,
    `select v.*, f.owner_id from vehicles v left join fleets f on f.id = v.fleet_id where v.id = $1 and v.archived_at is null`, [input.vehicleId]);
  if (!vehicle) throw notFound();
  const allowed = user.staffRole || [vehicle.driver_id, vehicle.owner_id, vehicle.created_by].includes(user.id);
  if (!allowed) throw notFound();

  if (input.reworkOf && !await one(db, 'select 1 from jobs where id = $1 and vehicle_id = $2', [input.reworkOf, vehicle.id])) throw notFound();

  const warranty = Boolean(input.reworkOf) && Boolean(await one(db,
    `select 1 from jobs j join invoices i on i.job_id = j.id where j.id = $1 and j.fault = $2 and j.status in ('paid', 'closed')
       and now() < j.completed_at + make_interval(days => i.warranty_days)`, [input.reworkOf, input.fault]));

  const price = await quote(db, input.fault, vehicle.class);
  const driverId = vehicle.driver_id ?? (user.staffRole || vehicle.owner_id === user.id ? null : user.id);
  const cancels = await one(db,
    `select count(*) as n from jobs where created_by = $1 and status = 'cancelled' and cancelled_by = $1
       and created_at > now() - interval '30 days'`, [user.id]);
  const flags = [
    cancels!.n >= 3 && 'repeat_cancel',
    (input.accuracyM ?? 0) > 1000 && 'weak_location',
    input.mockLocation && 'mock_location',
  ].filter(Boolean);

  const job = await one(db,
    `insert into jobs (client_key, driver_id, vehicle_id, fleet_id, created_by, caller_phone, fault, note, location, accuracy_m,
       landmark, segment_id, injury, safe_spot, loaded, hazardous, range_min_paise, range_max_paise, night, eway_expires_at,
       arrival_code, share_token, risk_flags, rework_of, warranty)
     values ($1, $2, $3, $4, $5, $6, $7, $8, st_point($10, $9, 4326)::geography, $11, $12,
       (select id from corridor_segments where st_dwithin(path, st_point($10, $9, 4326)::geography, 3000)
        order by st_distance(path, st_point($10, $9, 4326)::geography) limit 1),
       $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25) returning *`,
    [input.clientKey, driverId, vehicle.id, vehicle.fleet_id, user.id, input.callerPhone ?? null, input.fault, input.note ?? null,
      input.lat, input.lng, input.accuracyM ?? null, input.landmark ?? null, input.injury, input.safeSpot ?? null,
      input.loaded ?? null, input.hazardous, price.min, price.max, price.night, input.ewayExpiresAt ?? null,
      String(randomInt(1000, 10_000)), randomBytes(12).toString('base64url'), flags, input.reworkOf ?? null, warranty])
    .catch((error) => {
      if (error.constraint === 'one_open_job_per_vehicle') throw conflict('vehicle_has_open_job');
      throw error;
    });
  await addEvent(db, job!.id, 'created', user.id, { flags });
  if (vehicle.owner_id && vehicle.owner_id !== user.id) {
    await notify(db, vehicle.owner_id, 'sos_raised', { jobId: job!.id, registration: vehicle.registration }, { channels: ['push', 'sms'] });
  }
  if (input.injury) await notifyDispatchers(db, job!.number, 'injury reported');
  return job!;
}

/** Everything a client needs to draw the job, limited to what this viewer may see. */
export async function jobView(db: Db, job: Row, viewer: Viewer) {
  const [vehicle, driver, mechanic, estimates, media, events, payments, ratings, dispute, invoice, position, s, rate, share, free] = await Promise.all([
    one(db, 'select id, registration, make, model, class, bs_stage from vehicles where id = $1', [job.vehicle_id]),
    one(db, 'select id, name, phone from users where id = $1', [job.driver_id ?? job.created_by]),
    job.mechanic_id && one(db,
      `select u.id, u.name, u.phone, m.garage_name, m.photo_id, m.vehicle_number, m.rating_avg, m.rating_count, m.jobs_completed,
         m.id_check = 'approved' as id_checked, m.skill_checked, m.upi_id
       from users u join mechanic_profiles m on m.user_id = u.id where u.id = $1`, [job.mechanic_id]),
    many(db,
      `select e.*, coalesce((select json_agg(p order by p.name) from estimate_parts p where p.estimate_id = e.id), '[]') as parts
       from estimates e where e.job_id = $1 order by version desc`, [job.id]),
    many(db, `select id, kind, content_type, created_at from media where job_id = $1
      and not (kind = 'voice_note' and exists (select 1 from messages m where m.media_id = media.id)) order by created_at`, [job.id]),
    many(db, `select e.type, e.data, e.created_at, u.name as actor from job_events e left join users u on u.id = e.actor_id
      where e.job_id = $1 order by e.id`, [job.id]),
    many(db, 'select * from payments where job_id = $1 order by created_at', [job.id]),
    many(db, 'select from_user, score, comment, details from ratings where job_id = $1', [job.id]),
    one(db, 'select * from disputes where job_id = $1 order by created_at desc limit 1', [job.id]),
    billOfJob(db, job.id),
    one(db, `select st_y(location::geometry) as lat, st_x(location::geometry) as lng, created_at as at
      from location_pings where job_id = $1 order by created_at desc limit 1`, [job.id]),
    settings(db),
    viewer === 'mechanic' && one(db, 'select r.labour_min_paise, r.labour_max_paise from rate_cards r join vehicles v on v.class = r.class where v.id = $1 and r.fault = $2', [job.vehicle_id, job.fault]),
    viewer === 'driver' && one(db, `select s.purpose, s.to_phone, s.created_at, s.seen_at, s.settled_at from bill_shares s join invoices i on i.id = s.invoice_id
      where i.job_id = $1 order by s.created_at desc limit 1`, [job.id]),
    freeRepair(db, job),
  ]);
  // Phone numbers are for reaching each other during the job, not a contact list to keep.
  if (viewer !== 'staff' && FINISHED.includes(job.status)) {
    if (driver) delete driver.phone;
    if (mechanic) delete mechanic.phone;
  }
  const customer = viewer === 'driver' || viewer === 'owner' || viewer === 'staff';
  const { client_key, arrival_code, location, share_token, risk_flags, caller_phone, ...rest } = job;
  return {
    ...rest,
    viewer,
    radius_km: job.wave > 0 ? s.wave_radii_km[Math.min(job.wave, s.wave_radii_km.length) - 1] : s.wave_radii_km[0],
    wave_count: s.wave_radii_km.length,
    ...(customer && { arrival_code, share_token }),
    ...(viewer === 'staff' && { risk_flags, caller_phone }),
    cancel_fee_paise: free ? 0 : cancelFee(job, s),
    free_repair: free,
    visit_fee_paise: free ? 0 : visitFee(s, job.distance_m ?? 0),
    night_fee_paise: job.night && !free ? s.night_fee_paise : 0,
    bill_share: share || null,
    ...rate,
    vehicle, driver, mechanic: mechanic || null,
    estimate: estimates[0] ?? null,
    estimates,
    can_approve: estimates[0]?.status === 'sent' && (viewer === 'owner' || (viewer === 'driver' && !estimates[0].needs_owner)),
    media, payments, ratings, dispute: dispute ?? null, invoice: invoice ?? null,
    mechanic_position: position ?? null,
    events,
  };
}

/** Under warranty, and the mechanic who did the first repair has come back. Another mechanic charges as usual. */
async function freeRepair(db: Db, job: Row): Promise<boolean> {
  return job.warranty && job.mechanic_id !== null
    && Boolean(await one(db, 'select 1 from jobs where id = $1 and mechanic_id = $2', [job.rework_of, job.mechanic_id]));
}

const TRAVELLED = ['en_route', 'arrived', 'estimate_sent'];
const cancelFee = (job: Row, s: Row) => (TRAVELLED.includes(job.status) ? visitFee(s, job.distance_m ?? 0) : 0);

export async function cancel(db: Db, job: Row, viewer: Viewer, user: User, reason: string) {
  if (viewer === 'mechanic') {
    await restart(db, job.id, ['accepted', 'en_route', 'arrived', 'estimate_sent'], user.id, `mechanic: ${reason}`);
    await db.query(`update dispatch_attempts set response = 'rejected', reject_reason = $3 where job_id = $1 and mechanic_id = $2`,
      [job.id, user.id, reason]);
    await db.query(`update estimates set status = 'replaced' where job_id = $1 and status in ('sent', 'approved')`, [job.id]);
    for (const person of await customers(db, job)) await notify(db, person, 'finding_again', { jobId: job.id }, { channels: ['push', 'sms'] });
    return;
  }
  const fee = await freeRepair(db, job) ? 0 : cancelFee(job, await settings(db));
  await move(db, job, ['matching', 'no_supply', 'accepted', 'en_route', 'arrived', 'estimate_sent'], 'cancelled',
    ', wave_ends_at = null, closed_at = now()');
  await db.query('update jobs set cancel_reason = $2, cancelled_by = $3 where id = $1', [job.id, reason, user.id]);
  await db.query(`update dispatch_attempts set response = 'lost', responded_at = now() where job_id = $1 and response = 'pending'`, [job.id]);
  await db.query(`update estimates set status = 'replaced' where job_id = $1 and status = 'sent'`, [job.id]);
  // Staff cancel for operational reasons, so no fee is charged to the customer.
  if (fee > 0 && viewer !== 'staff') {
    await db.query(`insert into payments (job_id, kind, method, amount_paise) values ($1, 'visit_fee', 'upi', $2)`, [job.id, fee]);
  }
  await addEvent(db, job.id, 'cancelled', user.id, { reason, feePaise: viewer === 'staff' ? 0 : fee });
  await notify(db, job.mechanic_id, 'job_cancelled', { jobId: job.id, number: job.number }, { channels: ['push', 'sms'] });
}

export async function startTravel(db: Db, job: Row, viewer: Viewer, user: User) {
  only(viewer, 'mechanic');
  await move(db, job, ['accepted'], 'en_route');
  await addEvent(db, job.id, 'en_route', user.id);
}

export async function arrive(db: Db, job: Row, viewer: Viewer, user: User, code: string) {
  only(viewer, 'mechanic');
  if (code !== job.arrival_code) throw invalid('wrong_arrival_code');
  await move(db, job, ['accepted', 'en_route'], 'arrived', ', arrived_at = now()');
  await addEvent(db, job.id, 'arrived', user.id);
  for (const person of await customers(db, job)) await notify(db, person, 'mechanic_arrived', { jobId: job.id });
}

export interface NewEstimate {
  labourPaise: number; note?: string;
  parts: { name: string; quantity: number; unitPaise: number; photoId?: string; billId?: string }[];
}

/** Visit and night fees come from the rate card, never from the mechanic's phone. */
export async function sendEstimate(db: Db, job: Row, viewer: Viewer, user: User, input: NewEstimate) {
  only(viewer, 'mechanic');
  if (!['arrived', 'estimate_sent', 'estimate_approved', 'repairing'].includes(job.status)) throw conflict('wrong_status');
  await checkFiles(db, job.id, user.id, input.parts.flatMap((p) => [p.photoId, p.billId]));
  const s = await settings(db);
  const free = await freeRepair(db, job);
  if (free && input.labourPaise > 0) throw invalid('warranty_labour');
  const visit = free ? 0 : visitFee(s, job.distance_m ?? 0);
  const night = job.night && !free ? s.night_fee_paise : 0;
  const parts = input.parts.reduce((sum, p) => sum + p.quantity * p.unitPaise, 0);
  const total = input.labourPaise + visit + night + parts;

  const fleet = job.fleet_id && await one(db, 'select owner_id, approval_limit_paise from fleets where id = $1', [job.fleet_id]);
  // Compared with the last amount a person approved, so small rises cannot add up unnoticed.
  const agreed = await one(db,
    `select total_paise from estimates where job_id = $1 and decided_by is not null and decided_at is not null
       and status <> 'rejected' order by version desc limit 1`, [job.id]);
  const withinAgreed = agreed && ['estimate_approved', 'repairing'].includes(job.status)
    && total <= agreed.total_paise * (1 + s.reapproval_bps / 10_000);
  const needsOwner = Boolean(fleet) && total > fleet.approval_limit_paise;

  const last = await one(db, 'select max(version) as v from estimates where job_id = $1', [job.id]);
  await db.query(`update estimates set status = 'replaced' where job_id = $1 and status in ('sent', 'approved')`, [job.id]);
  const estimate = await one(db,
    `insert into estimates (job_id, version, labour_paise, visit_paise, night_paise, parts_paise, note, needs_owner, status)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning *`,
    [job.id, (last?.v ?? 0) + 1, input.labourPaise, visit, night, parts, input.note ?? null, needsOwner, withinAgreed ? 'approved' : 'sent']);
  for (const p of input.parts) {
    await db.query('insert into estimate_parts (estimate_id, name, quantity, unit_paise, photo_id, bill_id) values ($1, $2, $3, $4, $5, $6)',
      [estimate!.id, p.name, p.quantity, p.unitPaise, p.photoId ?? null, p.billId ?? null]);
  }
  await addEvent(db, job.id, 'estimate_sent', user.id, { totalPaise: total, version: estimate!.version, autoApproved: Boolean(withinAgreed) });
  if (withinAgreed) return;
  await move(db, job, ['arrived', 'estimate_sent', 'estimate_approved', 'repairing'], 'estimate_sent');
  const link = websiteLink(`/e/${signLink('estimate', estimate!.id, 48)}`);
  if (!needsOwner) await notify(db, job.driver_id ?? job.created_by, 'estimate_ready', { jobId: job.id, total: rupees(total), link });
  if (fleet) await notify(db, fleet.owner_id, 'estimate_ready', { jobId: job.id, total: rupees(total), link }, { channels: ['push', 'sms'] });
}

export async function decideEstimate(db: Db, job: Row, approve: boolean, by: { viewer: Viewer; userId: string }) {
  const estimate = await one(db, `select * from estimates where job_id = $1 and status = 'sent' order by version desc limit 1`, [job.id]);
  if (!estimate || job.status !== 'estimate_sent') throw conflict('no_open_estimate');
  only(by.viewer, 'driver', 'owner');
  if (by.viewer === 'driver' && estimate.needs_owner) throw conflict('owner_must_approve');
  await db.query('update estimates set status = $2, decided_by = $3, decided_at = now() where id = $1',
    [estimate.id, approve ? 'approved' : 'rejected', by.userId]);
  await move(db, job, ['estimate_sent'], approve ? 'estimate_approved' : 'arrived');
  await addEvent(db, job.id, approve ? 'estimate_approved' : 'estimate_rejected', by.userId, { totalPaise: estimate.total_paise });
  await notify(db, job.mechanic_id, 'estimate_decided', { jobId: job.id, approved: approve ? 1 : 0 });
}

export async function startRepair(db: Db, job: Row, viewer: Viewer, user: User) {
  only(viewer, 'mechanic');
  await move(db, job, ['estimate_approved'], 'repairing');
  await addEvent(db, job.id, 'repairing', user.id);
}

export async function finishWork(db: Db, job: Row, viewer: Viewer, user: User) {
  only(viewer, 'mechanic');
  const missing = await one(db,
    `select not exists (select 1 from media where job_id = $1 and kind = 'after') as photo,
       exists (select 1 from estimate_parts p join estimates e on e.id = p.estimate_id
         where e.job_id = $1 and e.status = 'approved' and (p.photo_id is null or p.bill_id is null)) as bill`, [job.id]);
  if (missing!.photo) throw invalid('after_photo_required');
  if (missing!.bill) throw invalid('part_bill_required');
  await move(db, job, ['repairing'], 'work_done');
  await addEvent(db, job.id, 'work_done', user.id);
  await notify(db, job.driver_id ?? job.created_by, 'work_done', { jobId: job.id }, { channels: ['push', 'sms'] });
}

/** Adds the photos of parts to the approved estimate after the part has been bought. */
export async function attachPartProof(db: Db, job: Row, viewer: Viewer, user: User, partId: string, photoId?: string, billId?: string) {
  only(viewer, 'mechanic');
  await checkFiles(db, job.id, user.id, [photoId, billId]);
  const result = await db.query(
    `update estimate_parts p set photo_id = coalesce($3, photo_id), bill_id = coalesce($4, bill_id)
     from estimates e where p.id = $2 and e.id = p.estimate_id and e.job_id = $1`, [job.id, partId, photoId ?? null, billId ?? null]);
  if (result.rowCount === 0) throw notFound();
}

export async function confirmWork(db: Db, job: Row, viewer: Viewer, user: User) {
  only(viewer, 'driver', 'owner');
  // The mechanic normally makes the bill first. If not, it is made from the approved estimate.
  const bill = await one(db, 'select total_paise from invoices where job_id = $1', [job.id])
    ?? await saveJobBill(db, job, { discountPaise: 0, warrantyDays: 0, gstBps: 0 });
  // A free warranty repair has nothing to pay.
  await move(db, job, ['work_done'], bill.total_paise > 0 ? 'completed' : 'paid', ', completed_at = now()');
  await db.query('update mechanic_profiles set jobs_completed = jobs_completed + 1 where user_id = $1', [job.mechanic_id]);
  await addEvent(db, job.id, 'completed', user.id);
}

/** Customer says they paid the mechanic directly; the mechanic confirms receipt. */
export async function recordPayment(db: Db, job: Row, viewer: Viewer, user: User, method: 'upi' | 'cash', reference?: string) {
  const mechanic = viewer === 'mechanic';
  if (viewer === 'staff') throw forbidden();
  if (job.status === 'cancelled') return confirmVisitFee(db, job, mechanic, user, method, reference);
  if (job.status !== 'completed') throw conflict('wrong_status');
  const invoice = await one(db, 'select total_paise from invoices where job_id = $1', [job.id]);
  await db.query(
    `insert into payments (job_id, method, amount_paise, reference, paid_by, payer_confirmed_at, mechanic_confirmed_at)
     values ($1, $2, $3, $4, $5, $6, $7)
     on conflict (job_id, kind) do update set method = excluded.method, reference = coalesce(excluded.reference, payments.reference),
       paid_by = coalesce(payments.paid_by, excluded.paid_by),
       payer_confirmed_at = coalesce(payments.payer_confirmed_at, excluded.payer_confirmed_at),
       mechanic_confirmed_at = coalesce(payments.mechanic_confirmed_at, excluded.mechanic_confirmed_at)`,
    [job.id, method, invoice!.total_paise, reference ?? null, mechanic ? null : user.id,
      mechanic ? null : new Date(), mechanic ? new Date() : null]);
  await addEvent(db, job.id, mechanic ? 'payment_received' : 'payment_sent', user.id, { method });
  const total = rupees(invoice!.total_paise);
  if (!mechanic) {
    await notify(db, job.mechanic_id, 'payment_recorded', { jobId: job.id, total });
    return;
  }
  // The mechanic's confirmation is what closes the money side and creates the commission due.
  await closeMoney(db, job);
  for (const person of await customers(db, job)) await notify(db, person, 'payment_recorded', { jobId: job.id, total });
}

/** The commission on a job's bill, whichever way it is paid. */
export async function commissionOf(db: Db, job: Row): Promise<number> {
  const s = await settings(db);
  const estimate = await one(db, `select labour_paise + visit_paise + night_paise as service from estimates where job_id = $1 and status = 'approved'`, [job.id]);
  // Commission is on service charges only: parts are passed on at the billed price.
  // A discount comes off the service charges first.
  const discount = (await one(db, 'select discount_paise from invoices where job_id = $1', [job.id]))!.discount_paise;
  return Math.round(Math.max(0, estimate!.service - discount) * s.commission_bps / 10_000);
}

export async function closeMoney(db: Db, job: Row): Promise<number> {
  await move(db, job, ['completed'], 'paid');
  const commission = await commissionOf(db, job);
  if (commission > 0) {
    await db.query(`insert into commission_ledger (mechanic_id, job_id, kind, amount_paise) values ($1, $2, 'commission', $3)`,
      [job.mechanic_id, job.id, commission]);
  }
  return commission;
}

async function confirmVisitFee(db: Db, job: Row, mechanic: boolean, user: User, method: string, reference?: string) {
  const column = mechanic ? 'mechanic_confirmed_at' : 'payer_confirmed_at';
  const result = await db.query(
    `update payments set ${column} = coalesce(${column}, now()), method = $2, reference = coalesce($3, reference)
     where job_id = $1 and kind = 'visit_fee'`, [job.id, method, reference ?? null]);
  if (result.rowCount === 0) throw conflict('nothing_due');
  await addEvent(db, job.id, mechanic ? 'payment_received' : 'payment_sent', user.id, { method, kind: 'visit_fee' });
}

export async function rate(db: Db, job: Row, viewer: Viewer, user: User, score: number, details: object, comment?: string, voiceId?: string) {
  if (!['completed', 'paid', 'closed'].includes(job.status)) throw conflict('wrong_status');
  if (viewer === 'staff') throw forbidden();
  await checkFiles(db, job.id, user.id, [voiceId]);
  const to = viewer === 'mechanic' ? job.driver_id ?? job.created_by : job.mechanic_id;
  await db.query(
    `insert into ratings (job_id, from_user, to_user, score, details, comment, voice_id) values ($1, $2, $3, $4, $5, $6, $7)
     on conflict (job_id, from_user) do update set score = excluded.score, details = excluded.details,
       comment = excluded.comment, voice_id = excluded.voice_id`,
    [job.id, user.id, to, score, JSON.stringify(details), comment ?? null, voiceId ?? null]);
  if (viewer !== 'mechanic') {
    await db.query(
      `update mechanic_profiles set (rating_avg, rating_count) =
         (select round(avg(score), 2), count(*) from ratings where to_user = $1) where user_id = $1`, [to]);
  }
}

export async function dispute(db: Db, job: Row, viewer: Viewer, user: User, kind: string, description: string) {
  if (viewer === 'staff') throw forbidden();
  if (!['work_done', 'completed', 'paid', 'closed', 'cancelled'].includes(job.status)) throw conflict('wrong_status');
  if (await one(db, `select 1 from disputes where job_id = $1 and status = 'open'`, [job.id])) throw conflict('dispute_open');
  await db.query('insert into disputes (job_id, raised_by, kind, description) values ($1, $2, $3, $4)', [job.id, user.id, kind, description]);
  await addEvent(db, job.id, 'dispute_opened', user.id, { kind });
  await notifyDispatchers(db, job.number, `dispute: ${kind}`);
}

export async function chooseTow(db: Db, job: Row, viewer: Viewer, user: User) {
  only(viewer, 'driver', 'owner', 'staff');
  await move(db, job, ['matching', 'no_supply', 'arrived', 'estimate_sent'], 'tow_required', ', wave_ends_at = null, closed_at = now()');
  await addEvent(db, job.id, 'tow_required', user.id);
  await notifyDispatchers(db, job.number, 'tow requested');
}
