import Fastify from 'fastify';
import { createHmac, createSign, generateKeyPairSync } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { housekeeping, tick } from '../src/background.ts';
import { many, one, pool } from '../src/db.ts';
import { notifyDispatchers, sendDue } from '../src/notify.ts';
import { forgetKeys, verifyGoogle } from '../src/connectors/google.ts';
import { cashfree, testGateway } from '../src/connectors/gateway.ts';
import { connectors, supabaseStorage } from '../src/connectors/index.ts';
import { AppError } from '../src/errors.ts';
import { backgroundRoutes } from '../src/routes/background.ts';
import { isNight } from '../src/pricing.ts';
import { toCsv } from '../src/csv.ts';
import { ADMIN, app, Client, driver, endWave, HERE, mechanic, PASSWORD, photo, reset, signIn, signInStaff, sos } from './helpers.ts';

let admin: Client;
beforeEach(async () => { await reset(); admin = await signInStaff(); });
afterAll(async () => { await app.close(); await pool.end(); });

async function accepted(extra: object = {}) {
  const m = await mechanic(admin);
  const { c, vehicle } = await driver();
  const { id } = await c.ok('POST', '/jobs', sos(vehicle.id, extra));
  await tick();
  const [alert] = await m.ok('GET', '/mechanic/alerts');
  await m.ok('POST', `/mechanic/alerts/${alert.id}/accept`);
  return { m, c, vehicle, id };
}
async function arrived() {
  const j = await accepted();
  await j.m.ok('POST', `/jobs/${j.id}/travel`);
  const { arrival_code } = await j.c.ok('GET', `/jobs/${j.id}`);
  await j.m.ok('POST', `/jobs/${j.id}/arrive`, { code: arrival_code });
  return j;
}
async function completed() {
  const j = await arrived();
  await j.m.ok('POST', `/jobs/${j.id}/estimate`, { labourPaise: 50_000, parts: [{ name: 'Tube', quantity: 1, unitPaise: 100_000 }] });
  await j.c.ok('POST', `/jobs/${j.id}/estimate/approve`);
  await j.m.ok('POST', `/jobs/${j.id}/repair`);
  const job = await j.m.ok('GET', `/jobs/${j.id}`);
  await photo(j.m, 'after', j.id);
  await j.m.ok('POST', `/jobs/${j.id}/part-proof`, { partId: job.estimate.parts[0].id, photoId: await photo(j.m, 'part', j.id), billId: await photo(j.m, 'part_bill', j.id) });
  await j.m.ok('POST', `/jobs/${j.id}/finish`);
  await j.c.ok('POST', `/jobs/${j.id}/confirm`);
  return j;
}

describe('login', () => {
  it('rejects wrong codes, stops guessing after five tries and never reuses a code', async () => {
    const c = new Client('+919811111111');
    await c.ok('POST', '/auth/otp', { phone: '98111 11111' });
    for (let i = 0; i < 5; i++) expect((await c.raw('POST', '/auth/verify', { phone: c.phone, code: '000000', app: 'driver' })).status).toBe(401);
    expect((await c.raw('POST', '/auth/verify', { phone: c.phone, code: '123456', app: 'driver' })).status).toBe(401);
    await c.ok('POST', '/auth/otp', { phone: c.phone });
    await c.ok('POST', '/auth/verify', { phone: c.phone, code: '123456', app: 'driver' });
    expect((await c.raw('POST', '/auth/verify', { phone: c.phone, code: '123456', app: 'driver' })).status).toBe(401);
  });
  it('keeps drivers out of the CRM and sales staff out of money', async () => {
    const c = await signIn('driver');
    expect((await c.raw('POST', '/auth/verify', { phone: c.phone, code: '123456', app: 'admin' })).status).toBe(400);
    expect((await c.raw('GET', '/admin/leads')).status).toBe(403);
    // Someone who is both staff and a driver gets staff access only through the CRM sign-in.
    const { passwordLink } = await admin.ok('PUT', '/admin/staff', { email: 'Sales@Example.com', phone: c.phone, name: 'Sales', role: 'sales', active: true });
    expect((await c.ok('GET', '/me')).staffRole).toBeUndefined();
    await c.ok('POST', '/auth/staff/password', { token: passwordLink.split('#')[1], password: PASSWORD });
    const sales = await signInStaff('sales@example.com');
    await sales.ok('GET', '/admin/leads');
    expect((await sales.raw('GET', '/admin/money')).status).toBe(403);
    expect((await sales.raw('GET', '/admin/documents')).status).toBe(403);
    expect((await sales.raw('POST', `/admin/staff/${admin.id}/password-link`)).status).toBe(403);
  });
  it('lets staff choose a password once per link', async () => {
    const add = (extra: object) => admin.raw('PUT', '/admin/staff', { email: 'neha@example.com', name: 'Neha', role: 'verifier', active: true, ...extra });
    const { id, passwordLink } = (await add({})).body;
    const c = new Client(''), token = passwordLink.split('#')[1];
    const signIn = (password: string) => c.raw('POST', '/auth/staff', { email: 'neha@example.com', password });
    const choose = (t: string, password: string) => c.raw('POST', '/auth/staff/password', { token: t, password });
    expect((await signIn('')).status).toBe(400);
    expect((await signIn('anything at all')).body.error).toBe('wrong_login'); // no password chosen yet
    expect((await choose(token, 'short')).status).toBe(400);
    expect((await choose(`${admin.id}.${token.split('.').slice(1).join('.')}`, PASSWORD)).status).toBe(410); // someone else's account
    expect((await choose(token, PASSWORD)).status).toBe(200);
    expect((await choose(token, 'another long password')).status).toBe(410);
    const neha = await signInStaff('neha@example.com');
    // Resetting signs out everywhere and ends the old password.
    const again = (await admin.ok('POST', `/admin/staff/${id}/password-link`)).passwordLink.split('#')[1];
    expect((await choose(again, 'another long password')).status).toBe(200);
    expect((await neha.raw('GET', '/me')).status).toBe(401);
    expect((await signIn(PASSWORD)).status).toBe(401);
    // The change log never holds a link.
    expect(JSON.stringify(await many(pool, 'select * from audit_log'))).not.toContain('set-password');
    expect((await add({})).body.error).toBe('email_taken');
    await admin.ok('PUT', '/admin/staff', { id, email: 'neha@example.com', name: 'Neha', role: 'verifier', active: false });
    expect((await signIn('another long password')).status).toBe(401);
    expect((await admin.raw('POST', `/admin/staff/${id}/password-link`)).body.error).toBe('no_access');
    expect((await admin.raw('PUT', '/admin/staff', { id: admin.id, email: ADMIN, name: 'Me', role: 'sales', active: true })).body.error).toBe('own_account');
  });
  it('stops password guessing, also when guesses arrive together', async () => {
    const c = new Client(''), guess = (password: string) => c.raw('POST', '/auth/staff', { email: ADMIN, password });
    const results = await Promise.all(Array.from({ length: 14 }, (_, i) => guess(`wrong guess ${i}`)));
    expect(results.filter((r) => r.status === 401)).toHaveLength(10);
    expect((await guess(PASSWORD)).body.error).toBe('too_many_tries');
    await pool.query(`update staff set login_tries_since = now() - interval '16 minutes'`);
    expect((await guess(PASSWORD)).status).toBe(200);
  });
  it('alerts staff who have no mobile number without failing', async () => {
    await notifyDispatchers(pool as any, 1001, 'test');
    await sendDue();
    expect(await many(pool, `select 1 from notifications where status <> 'sent'`)).toHaveLength(0);
  });
});

describe('full job', () => {
  it('runs from SOS to a paid job with the right money', async () => {
    const { m, c, id } = await completed();
    await c.ok('POST', `/jobs/${id}/pay`, { method: 'upi', reference: 'UTR1' });
    await m.ok('POST', `/jobs/${id}/pay`, { method: 'upi' });
    await c.ok('POST', `/jobs/${id}/rate`, { score: 5 });
    const job = await c.ok('GET', `/jobs/${id}`);
    expect(job.status).toBe('paid');
    // Mechanic at the same spot: visit fee is the base only; labour 500 + visit 200 + part 1000.
    expect(job.payments[0].amount_paise).toBe(170_000);
    const money = await m.ok('GET', '/mechanic/earnings');
    expect(money.today_paise).toBe(170_000);
    expect(money.due_paise).toBe(10_500); // 15% of 700, parts excluded
    expect((await m.ok('GET', '/mechanic/profile')).rating_avg).toBe(5);
  });
  it('needs photos and bills before work can be finished', async () => {
    const { m, c, id } = await arrived();
    await m.ok('POST', `/jobs/${id}/estimate`, { labourPaise: 50_000, parts: [{ name: 'Tube', quantity: 1, unitPaise: 100 }] });
    await c.ok('POST', `/jobs/${id}/estimate/approve`);
    await m.ok('POST', `/jobs/${id}/repair`);
    expect((await m.raw('POST', `/jobs/${id}/finish`)).body.error).toBe('after_photo_required');
    await photo(m, 'after', id);
    expect((await m.raw('POST', `/jobs/${id}/finish`)).body.error).toBe('part_bill_required');
  });
  it('refuses a wrong arrival code and hides the right one from the mechanic', async () => {
    const { m, c, id } = await accepted();
    const code = (await c.ok('GET', `/jobs/${id}`)).arrival_code;
    expect(JSON.stringify(await m.ok('GET', `/jobs/${id}`))).not.toContain('arrival_code');
    const wrong = code === '1111' ? '2222' : '1111';
    expect((await m.raw('POST', `/jobs/${id}/arrive`, { code: wrong })).body.error).toBe('wrong_arrival_code');
  });
  it('does not let anyone skip or repeat steps', async () => {
    const { m, c, id } = await accepted();
    expect((await m.raw('POST', `/jobs/${id}/repair`)).status).toBe(409);
    expect((await c.raw('POST', `/jobs/${id}/travel`)).status).toBe(403);
    expect((await c.raw('POST', `/jobs/${id}/confirm`)).status).toBe(409);
  });
});

describe('dispatch', () => {
  it('gives one job to only one of two mechanics who accept together', async () => {
    const [a, b] = [await mechanic(admin), await mechanic(admin)];
    const { c, vehicle } = await driver();
    const { id } = await c.ok('POST', '/jobs', sos(vehicle.id));
    await tick();
    const [x, y] = [(await a.ok('GET', '/mechanic/alerts'))[0], (await b.ok('GET', '/mechanic/alerts'))[0]];
    const results = await Promise.all([a.raw('POST', `/mechanic/alerts/${x.id}/accept`), b.raw('POST', `/mechanic/alerts/${y.id}/accept`)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await one(pool, `select count(*) as n from dispatch_attempts where job_id = $1 and response = 'accepted'`, [id]))!.n).toBe(1);
  });
  it('widens the search, then hands over to the ops desk', async () => {
    const far = await mechanic(admin, { lat: 28.26, lng: 76.62 }); // about 19 km away
    const { c, vehicle } = await driver();
    const { id } = await c.ok('POST', '/jobs', sos(vehicle.id));
    await tick();
    expect(await far.ok('GET', '/mechanic/alerts')).toHaveLength(0);
    await tick();
    expect(await far.ok('GET', '/mechanic/alerts')).toHaveLength(1);
    await endWave(id); await tick(); await tick();
    expect((await c.ok('GET', `/jobs/${id}`)).status).toBe('no_supply');
    expect((await one(pool, `select count(*) as n from notifications where template = 'ops_alert'`))!.n).toBeGreaterThan(0);
    await admin.ok('POST', `/admin/jobs/${id}/assign`, { mechanicId: far.id });
    expect((await far.ok('GET', `/jobs/${id}`)).status).toBe('accepted');
  });
  it('only alerts suitable mechanics', async () => {
    const wrongSkill = await mechanic(admin, HERE, { skills: ['battery'] });
    const offline = await mechanic(admin); await offline.ok('POST', '/mechanic/online', { online: false });
    const { c, vehicle } = await driver();
    await c.ok('POST', '/jobs', sos(vehicle.id));
    await tick();
    expect(await wrongSkill.ok('GET', '/mechanic/alerts')).toHaveLength(0);
    expect(await offline.ok('GET', '/mechanic/alerts')).toHaveLength(0);
  });
  it('finds someone else when the mechanic drops the job, and never asks them again', async () => {
    const { m, c, id } = await accepted();
    const second = await mechanic(admin);
    const { id: attempt } = (await one(pool, 'select id from dispatch_attempts where job_id = $1 and mechanic_id = $2', [id, m.id]))!;
    expect((await m.ok('POST', `/mechanic/alerts/${attempt}/accept`)).jobId).toBe(id); // a repeated accept is harmless
    await m.ok('POST', `/jobs/${id}/cancel`, { reason: 'Bike broke down' });
    await tick();
    expect((await m.raw('POST', `/mechanic/alerts/${attempt}/accept`)).status).toBe(409);
    expect(await m.ok('GET', '/mechanic/alerts')).toHaveLength(0);
    expect(await second.ok('GET', '/mechanic/alerts')).toHaveLength(1);
    expect((await m.raw('GET', `/jobs/${id}`)).status).toBe(404);
    expect((await c.ok('GET', `/jobs/${id}`)).status).toBe('matching');
  });
  it('moves on at once when everybody refuses', async () => {
    const m = await mechanic(admin);
    const { c, vehicle } = await driver();
    const { id } = await c.ok('POST', '/jobs', sos(vehicle.id));
    await tick();
    const [alert] = await m.ok('GET', '/mechanic/alerts');
    await m.ok('POST', `/mechanic/alerts/${alert.id}/reject`, { reason: 'far' });
    await tick();
    expect((await c.ok('GET', `/jobs/${id}`)).wave).toBe(2);
  });
});

describe('driver safety nets', () => {
  it('creates one job when a weak network repeats the request', async () => {
    const { c, vehicle } = await driver();
    const body = sos(vehicle.id);
    const [a, b] = [await c.ok('POST', '/jobs', body), await c.ok('POST', '/jobs', body)];
    expect(a.id).toBe(b.id);
    expect((await c.raw('POST', '/jobs', sos(vehicle.id))).body.error).toBe('vehicle_has_open_job');
  });
  it('shares phone numbers only while the job is open', async () => {
    const { m, c, id } = await completed();
    expect((await m.ok('POST', `/jobs/${id}/call`)).phone).toBe(c.phone);
    await m.ok('POST', `/jobs/${id}/pay`, { method: 'cash' });
    expect((await m.raw('POST', `/jobs/${id}/call`)).body.error).toBe('nobody_to_call');
    expect(JSON.stringify(await m.ok('GET', `/jobs/${id}`))).not.toContain(c.phone);
    expect(JSON.stringify(await c.ok('GET', `/jobs/${id}`))).not.toContain(m.phone);
    expect((await admin.ok('GET', `/jobs/${id}`)).driver.phone).toBe(c.phone);
  });
  it('accepts only files the sender added to this job', async () => {
    const { m, c, id } = await arrived();
    const theirs = await photo(c, 'fault_photo', id);
    expect((await m.raw('POST', `/jobs/${id}/messages`, { mediaId: theirs })).body.error).toBe('wrong_file');
    expect((await m.raw('POST', `/jobs/${id}/estimate`, { labourPaise: 100, parts: [{ name: 'Tube', quantity: 1, unitPaise: 100, photoId: theirs }] })).body.error).toBe('wrong_file');
    await c.ok('POST', `/jobs/${id}/messages`, { mediaId: theirs });
  });
  it('hides jobs, photos and documents from strangers', async () => {
    const { m, c, id } = await accepted();
    const picture = await photo(c, 'fault_photo', id);
    const stranger = (await driver()).c;
    expect((await stranger.raw('GET', `/jobs/${id}`)).status).toBe(404);
    expect((await stranger.raw('GET', `/media/${picture}`)).status).toBe(404);
    expect((await stranger.raw('POST', `/jobs/${id}/cancel`, { reason: 'x' })).status).toBe(404);
    const kyc = (await one(pool, `select id from media where kind = 'kyc' and owner_id = $1 limit 1`, [m.id]))!.id;
    expect((await c.raw('GET', `/media/${kyc}`)).status).toBe(404);
    expect((await m.raw('GET', `/media/${kyc}`)).status).toBe(200);
  });
  it('charges a visit fee only after the mechanic has set off', async () => {
    const first = await accepted();
    await first.c.ok('POST', `/jobs/${first.id}/cancel`, { reason: 'fixed' });
    expect((await first.c.ok('GET', `/jobs/${first.id}`)).payments).toHaveLength(0);
    const { id } = await first.c.ok('POST', '/jobs', sos(first.vehicle.id));
    await tick();
    const [alert] = await first.m.ok('GET', '/mechanic/alerts');
    await first.m.ok('POST', `/mechanic/alerts/${alert.id}/accept`);
    await first.m.ok('POST', `/jobs/${id}/travel`);
    await first.c.ok('POST', `/jobs/${id}/cancel`, { reason: 'fixed' });
    expect((await first.c.ok('GET', `/jobs/${id}`)).payments[0]).toMatchObject({ kind: 'visit_fee', amount_paise: 20_000 });
  });
  it('stops tracking once the mechanic arrives', async () => {
    const { m, c, id } = await accepted();
    expect((await m.ok('POST', '/mechanic/position', HERE)).tracking).toBe(true);
    const code = (await c.ok('GET', `/jobs/${id}`)).arrival_code;
    await m.ok('POST', `/jobs/${id}/arrive`, { code });
    expect((await m.ok('POST', '/mechanic/position', HERE)).tracking).toBe(false);
  });
});

describe('fleet owner', () => {
  async function fleetJob(limit: number) {
    const owner = await signIn('driver');
    await owner.ok('PUT', '/fleet', { name: 'Sharma Roadlines', approvalLimitPaise: limit });
    const d = await signIn('driver');
    await owner.ok('POST', '/fleet/drivers', { phone: d.phone, name: 'Suresh' });
    const vehicle = await owner.ok('POST', '/vehicles', { registration: 'RJ14GA1234', make: 'Tata', class: 'hcv', asOwner: true });
    await owner.ok('PATCH', `/vehicles/${vehicle.id}`, { driverId: d.id });
    const m = await mechanic(admin);
    const { id } = await d.ok('POST', '/jobs', sos(vehicle.id));
    await tick();
    const [alert] = await m.ok('GET', '/mechanic/alerts');
    await m.ok('POST', `/mechanic/alerts/${alert.id}/accept`);
    await m.ok('POST', `/jobs/${id}/arrive`, { code: (await d.ok('GET', `/jobs/${id}`)).arrival_code });
    return { owner, d, m, id };
  }
  it('must approve above the limit, from the app or the link', async () => {
    const { owner, d, m, id } = await fleetJob(50_000);
    await m.ok('POST', `/jobs/${id}/estimate`, { labourPaise: 100_000, parts: [] });
    expect((await d.raw('POST', `/jobs/${id}/estimate/approve`)).body.error).toBe('owner_must_approve');
    const note = await one(pool, `select data from notifications where template = 'estimate_ready' and user_id = $1`, [owner.id]);
    const token = note!.data.link.split('/e/')[1];
    const guest = new Client('');
    expect((await guest.ok('GET', `/public/estimates/${token}`)).total_paise).toBe(120_000);
    expect((await guest.raw('POST', `/public/estimates/${token.slice(0, -2)}xx`, { approve: true })).status).toBe(410);
    await guest.ok('POST', `/public/estimates/${token}`, { approve: true });
    expect((await owner.ok('GET', `/jobs/${id}`)).status).toBe('estimate_approved');
  });
  it('is asked again when small rises add up past 20%', async () => {
    const { d, m, id } = await fleetJob(1_000_000);
    const send = (labourPaise: number) => m.ok('POST', `/jobs/${id}/estimate`, { labourPaise, parts: [] });
    await send(100_000); // 1,200 in total
    await d.ok('POST', `/jobs/${id}/estimate/approve`);
    expect((await send(120_000)).status).toBe('estimate_approved'); // +17%
    expect((await send(130_000)).status).toBe('estimate_sent'); // +25% on what was agreed
  });
});

describe('back office', () => {
  it('turns a website form into a lead and ignores bots', async () => {
    const guest = new Client('');
    await guest.ok('POST', '/public/leads', { kind: 'mechanic', name: 'Iqbal', phone: '9812345678' });
    await guest.ok('POST', '/public/leads', { kind: 'mechanic', name: 'Bot', phone: '9812345679', website: 'spam' });
    const leads = await admin.ok('GET', '/admin/leads');
    expect(leads).toHaveLength(1);
    await admin.ok('PATCH', `/admin/leads/${leads[0].id}`, { stage: 'contacted' });
    expect(await admin.ok('GET', `/admin/leads/${leads[0].id}/activities`)).toHaveLength(1);
  });
  it('creates an SOS for a caller', async () => {
    const { id } = await admin.ok('POST', '/admin/jobs', { ...sos('x'), vehicleId: undefined, callerPhone: '9812300000', callerName: 'Mohan', vehicle: { registration: 'DL1LAB1234', make: 'Eicher', class: 'icv' } });
    const job = await admin.ok('GET', `/jobs/${id}`);
    expect(job.driver.name).toBe('Mohan');
  });
  it('warns once before an e-way bill expires and closes paid jobs after a day', async () => {
    const { c, m, id } = await completed();
    await c.ok('POST', `/jobs/${id}/eway`, { expiresAt: new Date(Date.now() + 5 * 3_600_000).toISOString() });
    await housekeeping(); await housekeeping();
    expect(await many(pool, `select 1 from job_events where type = 'eway_6h'`)).toHaveLength(1);
    await m.ok('POST', `/jobs/${id}/pay`, { method: 'cash' });
    await pool.query(`update jobs set completed_at = now() - interval '25 hours' where id = $1`, [id]);
    await housekeeping();
    expect((await c.ok('GET', `/jobs/${id}`)).status).toBe('closed');
  });
  it('shows emergencies in the CRM, where no push or SMS arrives', async () => {
    const { c, id } = await accepted();
    await c.ok('POST', `/jobs/${id}/check-in`, { safe: false });
    expect(await admin.ok('GET', '/admin/alerts')).toMatchObject([{ reason: 'emergency reported by driver', job_id: id }]);
    expect((await c.raw('GET', '/admin/alerts')).status).toBe(403);
  });
  it('answers every read screen', async () => {
    await completed();
    for (const path of ['dashboard', 'live', 'jobs', 'mechanics', 'documents', 'customers', 'leads', 'rates', 'money', 'disputes', 'audits', 'coverage', 'settings']) {
      await admin.ok('GET', `/admin/${path}`);
    }
  });
  it('removes a deleted account from the user list but keeps the invoice', async () => {
    const { c, m, id } = await completed();
    expect((await c.raw('DELETE', '/me')).body.error).toBe('open_job');
    await m.ok('POST', `/jobs/${id}/pay`, { method: 'cash' });
    await c.ok('DELETE', '/me');
    expect((await c.raw('GET', '/me')).status).toBe(401);
    expect(await many(pool, 'select 1 from invoices')).toHaveLength(1);
    await signIn('driver', c.phone); // the number can be used afresh
  });
});

describe('bills', () => {
  /** A finished repair whose bill the mechanic made: labour 500 + visit 200 + part 1000, less 100. */
  async function billed(extra: object = {}) {
    const j = await arrived();
    await j.m.ok('POST', `/jobs/${j.id}/estimate`, { labourPaise: 50_000, parts: [] });
    await j.c.ok('POST', `/jobs/${j.id}/estimate/approve`);
    await j.m.ok('POST', `/jobs/${j.id}/repair`);
    expect((await j.m.raw('POST', `/jobs/${j.id}/bill`, {})).body.error).toBe('wrong_status');
    await photo(j.m, 'after', j.id);
    await j.m.ok('POST', `/jobs/${j.id}/finish`);
    await j.m.ok('POST', `/jobs/${j.id}/bill`, { discountPaise: 10_000, warrantyDays: 15, ...extra });
    await j.c.ok('POST', `/jobs/${j.id}/confirm`);
    return j;
  }
  it('uses the discounted bill for payment, commission and the public link', async () => {
    await pool.query('update settings set online_payments = false');
    const { m, c, id } = await billed();
    const { invoice } = await c.ok('GET', `/jobs/${id}`);
    expect(invoice).toMatchObject({ total_paise: 60_000, discount_paise: 10_000, warranty_days: 15, paid: false, upi_id: 'mechanic@upi' });
    const open = await new Client('').ok('GET', `/public/bills/${invoice.token}`);
    expect(open.number).toBe(invoice.number);
    expect(JSON.stringify(open)).not.toContain(m.phone);
    expect(JSON.stringify(open)).not.toContain(c.phone);
    expect((await m.raw('POST', `/jobs/${id}/bill`, { discountPaise: 70_001 })).body.error).toBe('discount_too_big');
    expect((await c.raw('POST', `/jobs/${id}/bill`, {})).status).toBe(403);
    await m.ok('POST', `/jobs/${id}/bill`, { discountPaise: 20_000, warrantyDays: 15 });
    await c.ok('POST', `/jobs/${id}/pay`, { method: 'cash' });
    expect((await m.raw('POST', `/jobs/${id}/bill`, {})).body.error).toBe('bill_paid');
    await m.ok('POST', `/jobs/${id}/pay`, { method: 'cash' });
    const after = await c.ok('GET', `/jobs/${id}`);
    expect(after.invoice).toMatchObject({ number: invoice.number, total_paise: 50_000, paid: true, upi_id: null });
    expect(after.payments[0].amount_paise).toBe(50_000);
    expect((await m.ok('GET', '/mechanic/earnings')).due_paise).toBe(7_500); // 15% of 700 less 200
  });
  it('shows GST only for a mechanic with a GST number', async () => {
    const { m, c, id } = await billed();
    expect((await m.raw('POST', `/jobs/${id}/bill`, { gstBps: 1800 })).body.error).toBe('gstin_required');
    await m.ok('PATCH', '/mechanic/profile', { gstin: '06ABCDE1234F1Z5' });
    await m.ok('POST', `/jobs/${id}/bill`, { gstBps: 1800, buyerGstin: '08ABCDE1234F1Z5' });
    expect((await c.ok('GET', `/jobs/${id}`)).invoice).toMatchObject({ total_paise: 70_000, gst_paise: 10_678, igst: true });
  });
  it('lets an owner by phone number pay a bill the driver sent', async () => {
    const { m, c, id } = await billed();
    const owner = await signIn('driver'), stranger = await signIn('driver');
    expect((await c.raw('POST', `/jobs/${id}/send-bill`, { purpose: 'pay' })).body.error).toBe('owner_unknown');
    await c.ok('POST', `/jobs/${id}/send-bill`, { purpose: 'pay', phone: owner.phone, note: 'Please pay' });
    const [share] = await owner.ok('GET', '/bills/inbox');
    expect(share).toMatchObject({ purpose: 'pay', message: 'Please pay', bill: { total_paise: 60_000 } });
    expect(await stranger.ok('GET', '/bills/inbox')).toHaveLength(0);
    expect((await stranger.raw('POST', `/bills/inbox/${share.share_id}`, { paid: 'upi' })).status).toBe(409);
    await owner.ok('POST', `/bills/inbox/${share.share_id}`, {});
    expect((await c.ok('GET', `/jobs/${id}`)).bill_share.seen_at).not.toBeNull();
    await owner.ok('POST', `/bills/inbox/${share.share_id}`, { paid: 'upi' });
    expect((await c.ok('GET', `/jobs/${id}`)).payments[0]).toMatchObject({ method: 'upi', paid_by: owner.id });
    await m.ok('POST', `/jobs/${id}/pay`, { method: 'upi' });
    // Sending it again to get money back needs no new payment.
    await c.ok('POST', `/jobs/${id}/send-bill`, { purpose: 'refund', phone: owner.phone });
    await owner.ok('POST', `/bills/inbox/${share.share_id}`, { paid: 'cash' });
    expect((await c.ok('GET', `/jobs/${id}`)).bill_share.settled_at).not.toBeNull();
  });
  it('repairs the same fault free under warranty, by the same mechanic first', async () => {
    const { m, c, id, vehicle } = await billed();
    await m.ok('POST', `/jobs/${id}/pay`, { method: 'cash' });
    const other = await mechanic(admin);
    const again = (await c.ok('POST', '/jobs', sos(vehicle.id, { reworkOf: id }))).id;
    await tick();
    expect(await other.ok('GET', '/mechanic/alerts')).toHaveLength(0);
    const [alert] = await m.ok('GET', '/mechanic/alerts');
    await m.ok('POST', `/mechanic/alerts/${alert.id}/accept`);
    await m.ok('POST', `/jobs/${again}/travel`);
    await m.ok('POST', `/jobs/${again}/arrive`, { code: (await c.ok('GET', `/jobs/${again}`)).arrival_code });
    expect((await m.raw('POST', `/jobs/${again}/estimate`, { labourPaise: 100 })).body.error).toBe('warranty_labour');
    await m.ok('POST', `/jobs/${again}/estimate`, { labourPaise: 0 });
    await c.ok('POST', `/jobs/${again}/estimate/approve`);
    await m.ok('POST', `/jobs/${again}/repair`);
    await photo(m, 'after', again);
    await m.ok('POST', `/jobs/${again}/finish`);
    await c.ok('POST', `/jobs/${again}/confirm`);
    expect(await c.ok('GET', `/jobs/${again}`)).toMatchObject({ status: 'paid', free_repair: true, invoice: { total_paise: 0 } });
    // Another fault on the same truck is a normal job.
    const brake = (await c.ok('POST', '/jobs', sos(vehicle.id, { reworkOf: id, fault: 'brake' }))).id;
    expect((await one(pool, 'select warranty from jobs where id = $1', [brake]))!.warranty).toBe(false);
  });
  it('keeps a mechanic\'s own bills and expenses apart from app jobs', async () => {
    const m = await mechanic(admin), other = await mechanic(admin);
    const { id, token } = await m.ok('POST', '/mechanic/bills', { buyerName: 'Gupta Transport', buyerPhone: '9812345678', items: [{ name: 'Tube', quantity: 2, unitPaise: 40_000 }, { name: 'Fitting', quantity: 1, unitPaise: 20_000, labour: true }], discountPaise: 5_000 });
    const page = await new Client('').ok('GET', `/public/bills/${token}`);
    expect(page).toMatchObject({ total_paise: 95_000, seller: { phone: m.phone } });
    expect(JSON.stringify(page)).not.toContain('9812345678');
    expect((await other.raw('PATCH', `/mechanic/bills/${id}`, { paid: 'cash' })).status).toBe(404);
    await m.ok('PATCH', `/mechanic/bills/${id}`, { paid: 'cash' });
    await m.ok('POST', '/mechanic/expenses', { kind: 'fuel', amountPaise: 30_000, spentOn: new Date(Date.now() + 19_800_000).toISOString().slice(0, 10) });
    const e = await m.ok('GET', '/mechanic/earnings');
    expect(e.account).toMatchObject({ own_paise: 95_000, expense_paise: 30_000, commission_paise: 0 });
    expect(await m.ok('GET', '/mechanic/parts')).toEqual([{ name: 'Tube', unit_paise: 40_000, uses: 1 }]);
    expect(await admin.ok('GET', '/admin/bills')).toHaveLength(0);
    await m.ok('PATCH', `/mechanic/bills/${id}`, { void: true });
    expect((await m.ok('GET', '/mechanic/earnings')).account.own_paise).toBe(0);
  });
});

describe('Google sign-in', () => {
  const google = async (email: string, app: 'driver' | 'mechanic' = 'driver') => {
    const c = new Client('');
    c.token = (await c.ok('POST', '/auth/google', { token: `test:${email}`, app })).token;
    c.id = (await c.ok('GET', '/me')).id;
    return c;
  };
  const truck = { registration: 'HR55AZ1111', make: 'Tata', class: 'hcv' };

  it('signs in twice as the same person, who can do nothing before giving a number', async () => {
    const c = await google('a@example.com');
    expect(await c.ok('GET', '/me')).toMatchObject({ phone: null, email: 'a@example.com', name: null });
    expect((await c.raw('GET', '/vehicles')).body.error).toBe('phone_needed');
    expect((await c.raw('POST', '/vehicles', truck)).status).toBe(403);
    await c.ok('POST', '/me/consent', { version: '2', granted: true });
    await c.ok('POST', '/me/phone', { phone: '98765 00001' });
    await c.ok('POST', '/vehicles', truck);
    const again = await google('A@example.com', 'mechanic');
    expect(again.id).toBe(c.id);
    expect(await again.ok('GET', '/me')).toMatchObject({ phone: '+919876500001', consented: true });
    await again.ok('GET', '/mechanic/profile');
    expect((await one(pool, 'select phone_verified_at from users where id = $1', [c.id]))!.phone_verified_at).toBeNull();
    expect((await admin.raw('POST', '/me/phone', { phone: '9876500002' })).status).toBe(422);
  });

  it('never opens somebody else\'s account through a typed number', async () => {
    const real = await signIn('driver', '+919876500010'), byGoogle = await google('b@example.com');
    await byGoogle.ok('POST', '/me/phone', { phone: '9876500011' });
    const c = await google('c@example.com');
    for (const phone of ['9876500010', '9876500011']) expect((await c.raw('POST', '/me/phone', { phone })).body.error).toBe('phone_taken');
    expect((await c.raw('POST', '/me/phone', { phone: '9876500010', code: '123456' })).body.error).toBe('phone_taken');
    // And a code sent by SMS does not open an account whose number was only typed in.
    await c.ok('POST', '/auth/otp', { phone: '9876500011' });
    expect((await c.raw('POST', '/auth/verify', { phone: '9876500011', code: '123456', app: 'driver' })).body.error).toBe('use_google');
    expect((await real.ok('GET', '/me')).id).toBe(real.id);
    // Two people typing one new number at the same moment: one gets it.
    const d = await google('d@example.com');
    expect((await Promise.all([c, d].map((x) => x.raw('POST', '/me/phone', { phone: '9876500012' })))).map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it('gives a driver the record their owner made, with the owner\'s code', async () => {
    const owner = await google('owner@example.com');
    await owner.ok('POST', '/me/phone', { phone: '9876500020' });
    await owner.ok('PUT', '/fleet', { name: 'Sharma' });
    const vehicle = await owner.ok('POST', '/vehicles', { ...truck, asOwner: true });
    const { id, code } = await owner.ok('POST', '/fleet/drivers', { phone: '9876500021', name: 'Ramesh' });
    expect(code).toMatch(/^\d{6}$/);
    await owner.ok('PATCH', `/vehicles/${vehicle.id}`, { driverId: id });
    const c = await google('driver@example.com'), try_ = (x?: string) => c.raw('POST', '/me/phone', { phone: '9876500021', ...(x && { code: x }) });
    await c.ok('POST', '/me/consent', { version: '2', granted: true });
    expect((await try_()).body.error).toBe('phone_known');
    // Another owner cannot get a code for a driver who already belongs to someone.
    const other = await google('other@example.com');
    await other.ok('POST', '/me/phone', { phone: '9876500022' });
    await other.ok('PUT', '/fleet', { name: 'Other' });
    expect((await other.ok('POST', '/fleet/drivers', { phone: '9876500021', name: 'X' })).code).toBeNull();
    const wrong = code === '111111' ? '222222' : '111111';
    expect((await Promise.all([1, 2, 3, 4].map(() => try_(wrong)))).map((r) => r.status)).toEqual([401, 401, 401, 401]);
    expect((await try_(code)).status).toBe(200);
    const me = await c.ok('GET', '/me');
    expect(me).toMatchObject({ id, name: 'Ramesh', phone: '+919876500021', email: 'driver@example.com', consented: true });
    expect(await c.ok('GET', '/vehicles')).toHaveLength(1);
    expect((await google('driver@example.com')).id).toBe(id);
    expect((await one(pool, 'select count(*) as n from users where email = $1', ['driver@example.com']))!.n).toBe(1);
    expect((await google('late@example.com').then((x) => x.raw('POST', '/me/phone', { phone: '9876500021', code }))).body.error).toBe('phone_taken');
  });

  it('stops guessing a join code after five tries', async () => {
    await admin.ok('POST', '/admin/jobs', { ...sos('x'), vehicleId: undefined, callerPhone: '9876500030', callerName: 'Caller', vehicle: truck });
    const { id } = (await one(pool, 'select id from users where phone = $1', ['+919876500030']))!;
    const { code } = await admin.ok('POST', `/admin/users/${id}/join-code`), c = await google('e@example.com');
    const wrong = code === '111111' ? '222222' : '111111';
    const tries = await Promise.all(Array.from({ length: 8 }, () => c.raw('POST', '/me/phone', { phone: '9876500030', code: wrong })));
    expect(tries.filter((r) => r.status === 401).length).toBeGreaterThanOrEqual(5);
    expect((await c.raw('POST', '/me/phone', { phone: '9876500030', code })).body.error).toBe('phone_known');
  });

  it('moves an account to a new Google account, and frees a number, for administrators only', async () => {
    const old = await google('old@example.com');
    await old.ok('POST', '/me/phone', { phone: '9876500040' });
    const { passwordLink } = await admin.ok('PUT', '/admin/staff', { email: 'desk@example.com', name: 'Desk', role: 'dispatcher', active: true });
    await old.ok('POST', '/auth/staff/password', { token: passwordLink.split('#')[1], password: PASSWORD });
    const desk = await signInStaff('desk@example.com');
    expect((await desk.raw('POST', `/admin/users/${old.id}/join-code`)).status).toBe(403);
    const { code } = await admin.ok('POST', `/admin/users/${old.id}/join-code`), now = await google('new@example.com');
    await now.ok('POST', '/me/phone', { phone: '9876500040', code });
    expect((await now.ok('GET', '/me')).id).toBe(old.id);
    expect((await old.raw('GET', '/me')).status).toBe(401);
    expect((await desk.raw('POST', `/admin/users/${old.id}/free-phone`, { reason: 'x' })).status).toBe(403);
    await admin.ok('POST', `/admin/users/${old.id}/free-phone`, { reason: 'Typed a wrong number' });
    expect((await now.raw('GET', '/vehicles')).body.error).toBe('phone_needed');
  });

  it('forgets the Google account when the person deletes theirs', async () => {
    const c = await google('gone@example.com'), removed: string[] = [];
    connectors.accounts = { remove: async (uid) => { removed.push(uid); } };
    try { await c.ok('DELETE', '/me'); } finally { delete connectors.accounts; }
    expect(removed).toEqual(['test:gone@example.com']);
    expect(await one(pool, 'select email, firebase_uid, name from users where id = $1', [c.id])).toEqual({ email: null, firebase_uid: null, name: null });
    expect((await google('gone@example.com')).id).not.toBe(c.id);
  });

  it('accepts only tokens Google signed for this project', async () => {
    const pair = generateKeyPairSync('rsa', { modulusLength: 2048 }), other = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const now = Math.floor(Date.now() / 1000), good = { iss: 'https://securetoken.google.com/md-test', aud: 'md-test', sub: 'u1', email: 'X@example.com', iat: now, auth_time: now, exp: now + 3600, firebase: { sign_in_provider: 'google.com' } };
    const token = (claims: object = {}, head: object = {}, key = pair.privateKey) => {
      const part = (v: object) => Buffer.from(JSON.stringify(v)).toString('base64url');
      const unsigned = `${part({ alg: 'RS256', kid: 'k1', ...head })}.${part({ ...good, ...claims })}`;
      return `${unsigned}.${createSign('RSA-SHA256').update(unsigned).sign(key, 'base64url')}`;
    };
    let reads = 0;
    vi.stubGlobal('fetch', async () => { reads++; return new Response(JSON.stringify({ k1: pair.publicKey.export({ type: 'spki', format: 'pem' }) }), { headers: { 'cache-control': 'public, max-age=1000' } }); });
    forgetKeys();
    try {
      expect(await verifyGoogle(token(), 'md-test')).toEqual({ uid: 'u1', email: 'x@example.com' });
      for (const bad of [token({ aud: 'x' }), token({ iss: 'https://securetoken.google.com/x' }), token({ exp: now - 100 }), token({ iat: now + 900 }), token({ sub: '' }), token({ firebase: { sign_in_provider: 'password' } }),
        token({}, { kid: 'k2' }), token({}, { alg: 'none' }), token({}, { alg: 'HS256' }), token({}, {}, other.privateKey), `${token().split('.').slice(0, 2).join('.')}.`, 'x.y.z', 'test:a@example.com', '']) expect(await verifyGoogle(bad, 'md-test')).toBeUndefined();
      expect(reads).toBe(1);
      vi.stubGlobal('fetch', async () => new Response('', { status: 500 }));
      forgetKeys();
      await expect(verifyGoogle(token(), 'md-test')).rejects.toThrow('google keys');
    } finally { vi.unstubAllGlobals(); forgetKeys(); }
  });
});

describe('online payments', () => {
  const visitor = new Client('');
  const pay = (token: string) => visitor.raw('POST', `/public/bills/${token}/pay`);
  const ledger = (m: Client) => many(pool, 'select kind, amount_paise from commission_ledger where mechanic_id = $1 order by id', [m.id]);
  async function ready() {
    connectors.gateway = testGateway();
    const j = await completed(), { invoice } = await j.c.ok('GET', `/jobs/${j.id}`);
    return { ...j, token: invoice.token as string, total: invoice.total_paise as number, invoice };
  }
  const arrive = async (orderId: string) => { (connectors.gateway as any).pay(orderId); };

  it('closes the job once, pays no attention to repeats and owes the mechanic the rest', async () => {
    const { m, c, id, token, total, invoice } = await ready();
    expect(invoice).toMatchObject({ online: true, upi_id: null, paid: false });
    const first = (await pay(token)).body;
    expect((await pay(token)).body.orderId).toBe(first.orderId); // going back carries on with the same order
    expect((await visitor.ok('POST', `/public/bills/${token}/check`)).paid).toBe(false);
    await arrive(first.orderId);
    const answers = await Promise.all([1, 2, 3].map(() => visitor.ok('POST', `/public/bills/${token}/check`)));
    expect(answers.at(-1)).toMatchObject({ paid: true, paid_method: 'online', online: false });
    expect(answers[0].id).toBeUndefined();
    const job = await c.ok('GET', `/jobs/${id}`);
    expect(job.status).toBe('paid');
    expect(job.payments).toHaveLength(1);
    const commission = 10_500; // 15% of labour 500 and visit 200
    expect(await ledger(m)).toEqual([{ kind: 'commission', amount_paise: commission }, { kind: 'online', amount_paise: -total }]);
    expect((await m.ok('GET', '/mechanic/earnings')).due_paise).toBe(commission - total);
    expect((await pay(token)).body.error).toBe('bill_paid');
    // The company pays the mechanic and records it.
    await admin.ok('POST', `/admin/money/${m.id}`, { kind: 'payout', amountPaise: total - commission, note: 'UPI 1' });
    expect((await m.ok('GET', '/mechanic/earnings')).due_paise).toBe(0);
  });

  it('finds a payment whose notice never came, and closes orders for bills paid in cash', async () => {
    const a = await ready(), first = (await pay(a.token)).body;
    await arrive(first.orderId);
    await tick();
    expect((await a.c.ok('GET', `/jobs/${a.id}`)).status).toBe('completed'); // not time to look yet
    await pool.query('update online_orders set next_check_at = now()');
    await tick();
    expect((await a.c.ok('GET', `/jobs/${a.id}`)).status).toBe('paid');
    const b = await ready();
    await pay(b.token);
    await b.m.ok('POST', `/jobs/${b.id}/pay`, { method: 'cash' });
    for (let i = 0; i < 2; i++) { await pool.query(`update online_orders set next_check_at = now() where status = 'open'`); await tick(); }
    expect(await one(pool, 'select status from online_orders where job_id = $1', [b.id])).toEqual({ status: 'expired' });
  });

  it('holds money for a bill that was already paid, and gives it back once', async () => {
    const { m, c, id, token, total } = await ready(), { orderId } = (await pay(token)).body;
    await m.ok('POST', `/jobs/${id}/pay`, { method: 'cash' });
    await arrive(orderId);
    await visitor.ok('POST', `/public/bills/${token}/check`);
    expect(await ledger(m)).toHaveLength(1); // only the commission on the cash job
    const { orders } = await admin.ok('GET', '/admin/online');
    expect(orders[0]).toMatchObject({ needs_review: 'already_paid', amount_paise: total, refund_status: null });
    const both = await Promise.all([1, 2].map(() => admin.raw('POST', `/admin/online/${orders[0].id}/refund`, { note: 'Paid twice' })));
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await admin.ok('GET', '/admin/online')).orders[0].refund_status).toBe('done');
    expect(await ledger(m)).toHaveLength(1);
    expect((await c.ok('GET', `/jobs/${id}`)).invoice).toMatchObject({ paid_method: 'cash', refunded: false });
    expect((await c.raw('POST', `/admin/online/${orders[0].id}/refund`, { note: 'x' })).status).toBe(403);
  });

  it('clears the mechanic’s balance and earnings when a normal payment is refunded', async () => {
    const { m, c, id, token } = await ready(), { orderId } = (await pay(token)).body;
    await arrive(orderId);
    await visitor.ok('POST', `/public/bills/${token}/check`);
    const { orders } = await admin.ok('GET', '/admin/online');
    await admin.ok('POST', `/admin/online/${orders[0].id}/refund`, { note: 'Repair failed' });
    expect(await m.ok('GET', '/mechanic/earnings')).toMatchObject({ due_paise: 0, month_paise: 0, account: { app_paise: 0, commission_paise: 0 } });
    expect((await c.ok('GET', `/jobs/${id}`)).invoice.refunded).toBe(true);
  });

  it('does not settle a bill that changed while the payer was away', async () => {
    const { m, c, id, token } = await ready(), { orderId } = (await pay(token)).body;
    await m.ok('POST', `/jobs/${id}/bill`, { discountPaise: 5_000 });
    expect((await pay(token)).body.orderId).not.toBe(orderId);
    await arrive(orderId);
    await visitor.ok('POST', `/public/bills/${token}/check`);
    expect((await c.ok('GET', `/jobs/${id}`)).status).toBe('completed');
    expect((await admin.ok('GET', '/admin/online')).orders[0].needs_review).toBe('bill_changed');
  });

  it('is off without keys, when switched off, and for a mechanic’s own customers', async () => {
    const { m, token } = await ready();
    await admin.ok('PATCH', '/admin/settings', { online_payments: false });
    expect((await pay(token)).body.error).toBe('online_off');
    await admin.ok('PATCH', '/admin/settings', { online_payments: true });
    connectors.gateway = undefined;
    expect((await pay(token)).body.error).toBe('online_off');
    expect(await visitor.ok('GET', `/public/bills/${token}`)).toMatchObject({ online: false, upi_id: 'mechanic@upi' });
    connectors.gateway = testGateway();
    const own = await m.ok('POST', '/mechanic/bills', { buyerName: 'Om', items: [{ name: 'Puncture', quantity: 1, unitPaise: 20_000 }] });
    expect((await pay(own.token)).body.error).toBe('online_off');
  });

  it('talks to Cashfree the way its documentation says', async () => {
    const { m, c, id, token, total } = await ready(), secret = 'not-a-real-secret', lost = { on: false };
    const calls: { url: string; method: string; body: any; headers: any }[] = [];
    vi.stubGlobal('fetch', async (url: string, init: any) => {
      calls.push({ url, method: init.method, headers: init.headers, body: init.body && JSON.parse(init.body) });
      if (init.method === 'POST' && lost.on && url.endsWith('/refunds')) throw new Error('no answer');
      if (lost.on && url.includes('/refunds/')) return new Response('{}', { status: 404 });
      const answer = url.endsWith('/refunds') ? { refund_status: 'PENDING' } : { payment_session_id: 'session_abc', order_status: 'ACTIVE' };
      return new Response(JSON.stringify(answer), { status: 200 });
    });
    try {
      connectors.gateway = cashfree('app-id', secret, 'sandbox');
      await admin.ok('PATCH', '/admin/settings', { mechanic_payout: 'split' });
      await admin.ok('PUT', `/admin/mechanics/${m.id}/vendor`, { vendorId: 'mech_1' });
      const { orderId, sessionId, mode } = (await pay(token)).body;
      expect({ sessionId, mode }).toEqual({ sessionId: 'session_abc', mode: 'sandbox' });
      expect(calls[0]).toMatchObject({ url: 'https://sandbox.cashfree.com/pg/orders', method: 'POST', headers: { 'x-client-id': 'app-id', 'x-client-secret': secret } });
      expect(calls[0]!.body).toMatchObject({ order_id: orderId, order_amount: total / 100, order_currency: 'INR', order_splits: [{ vendor_id: 'mech_1', amount: (total - 10_500) / 100 }] });
      expect(orderId).toMatch(/^[A-Za-z0-9_-]{3,45}$/);
      expect(calls[0]!.body.customer_details.customer_phone).toBe(c.phone.slice(-10));
      expect(calls[0]!.body.customer_details.customer_id).toMatch(/^[a-z0-9]{3,50}$/);

      const send = (body: object, key = secret, amount = '') => {
        const raw = JSON.stringify(body) + amount, time = String(Date.now());
        return app.inject({ method: 'POST', url: '/v1/webhooks/cashfree', payload: raw,
          headers: { 'content-type': 'application/json', 'x-webhook-timestamp': time, 'x-webhook-signature': createHmac('sha256', key).update(time + raw).digest('base64') } });
      };
      const notice = (order: string, amount = total / 100, status = 'SUCCESS') => ({ type: 'PAYMENT_SUCCESS_WEBHOOK', data: {
        order: { order_id: order, order_amount: amount, order_currency: 'INR' }, payment: { cf_payment_id: '1453', payment_status: status, payment_amount: amount, payment_time: '2026-12-29T11:47:22+05:30', payment_group: 'upi' } } });
      expect((await send(notice(orderId), 'wrong key')).statusCode).toBe(403);
      expect((await app.inject({ method: 'POST', url: '/v1/webhooks/cashfree', payload: notice(orderId) })).statusCode).toBe(403);
      expect((await send(notice('someone-elses-order'))).statusCode).toBe(200);
      expect((await send(notice(orderId, 1))).statusCode).toBe(500);
      expect((await c.ok('GET', `/jobs/${id}`)).status).toBe('completed');
      expect((await send(notice(orderId))).statusCode).toBe(200);
      expect((await send(notice(orderId))).statusCode).toBe(200);
      expect((await c.ok('GET', `/jobs/${id}`)).status).toBe('paid');
      // The share went straight to the mechanic, so neither side owes anything.
      expect((await m.ok('GET', '/mechanic/earnings')).due_paise).toBe(0);
      const [order] = (await admin.ok('GET', '/admin/online')).orders, state = async () => (await admin.ok('GET', '/admin/online')).orders[0].refund_status;
      // The request got lost on the way. It stays pending until Cashfree says it never saw it, and can then be asked for again.
      lost.on = true;
      await admin.ok('POST', `/admin/online/${order.id}/refund`, { note: 'Test' });
      expect(await state()).toBe('pending');
      await pool.query('update online_orders set next_check_at = now() where id = $1', [order.id]);
      await tick();
      expect(await state()).toBe('failed');
      lost.on = false;
      await admin.ok('POST', `/admin/online/${order.id}/refund`, { note: 'Test' });
      expect(calls.at(-1)).toMatchObject({ url: `https://sandbox.cashfree.com/pg/orders/${orderId}/refunds`, body: { refund_amount: total / 100 } });
      await send({ type: 'REFUND_STATUS_WEBHOOK', data: { refund: { order_id: orderId, refund_amount: total / 100, refund_status: 'SUCCESS' } } });
      expect((await admin.ok('GET', '/admin/online')).orders[0].refund_status).toBe('done');
      expect((await m.ok('GET', '/mechanic/earnings')).due_paise).toBe(0);
    } finally { vi.unstubAllGlobals(); connectors.gateway = testGateway(); }
  });
});

describe('truck records', () => {
  it('keeps papers private to the truck and reminds once per step', async () => {
    const { c, vehicle } = await driver();
    const stranger = (await driver()).c;
    const paper = await photo(c, 'vehicle_paper');
    const on = (days: number) => new Date(Date.now() + 19_800_000 + days * 86_400_000).toISOString().slice(0, 10);
    await c.ok('PUT', `/vehicles/${vehicle.id}/papers/insurance`, { number: 'POL-1', expiresOn: on(6), mediaId: paper });
    expect((await stranger.raw('GET', `/media/${paper}`)).status).toBe(404);
    expect((await stranger.raw('GET', `/vehicles/${vehicle.id}/record`)).status).toBe(404);
    expect((await stranger.raw('PUT', `/vehicles/${vehicle.id}/papers/insurance`, { number: 'X' })).status).toBe(404);
    await c.ok('POST', `/vehicles/${vehicle.id}/services`, { kind: 'engine_oil', doneOn: on(-90), odometerKm: 81_000, costPaise: 950_000, nextOn: on(2) });
    const record = await c.ok('GET', `/vehicles/${vehicle.id}/record`);
    expect(record.papers[0]).toMatchObject({ kind: 'insurance', days_left: 6 });
    expect((await c.ok('GET', '/vehicles'))[0].papers_due).toBe(1);
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${on(0)}T06:30:00Z`) });
    try { await housekeeping(); await housekeeping(); } finally { vi.useRealTimers(); }
    const sent = await many(pool, `select template from notifications where user_id = $1 and template in ('paper_expiring', 'service_due') order by id`, [c.id]);
    expect(sent.map((n) => n.template)).toEqual(['paper_expiring', 'service_due']);
    expect((await admin.ok('GET', '/admin/papers'))[0]).toMatchObject({ days_left: 6, phone: c.phone });
  });
  it('shows announcements to the chosen app until they end', async () => {
    const { c } = await driver();
    const m = await signIn('mechanic');
    const { id } = await admin.ok('POST', '/admin/announcements', { audience: 'driver', titleHi: 'सूचना', titleEn: 'Notice', bodyHi: 'कोहरा', bodyEn: 'Fog', days: 2 });
    expect(await c.ok('GET', '/announcements')).toHaveLength(1);
    expect(await m.ok('GET', '/announcements')).toHaveLength(0);
    await admin.ok('POST', `/admin/announcements/${id}/end`);
    expect(await c.ok('GET', '/announcements')).toHaveLength(0);
  });
  it('answers the new CRM pages and exports bills', async () => {
    await completed();
    for (const path of ['bills', 'reports', 'papers', 'announcements']) await admin.ok('GET', `/admin/${path}`);
    const month = new Date(Date.now() + 19_800_000).toISOString().slice(0, 7);
    expect(await admin.ok('GET', `/admin/bills.csv?month=${month}`)).toContain('MD-');
  });
});

describe('block and report', () => {
  const say = (c: Client, id: string, body: string) => c.ok('POST', `/jobs/${id}/messages`, { body });
  const read = async (c: Client, id: string) => (await c.ok('GET', `/jobs/${id}/chat`)).messages.map((m: any) => m.body);

  it('stops messages between two people but lets the repair go on', async () => {
    const { m, c, id } = await accepted();
    await say(c, id, 'At the toll'); await say(m, id, 'Rude words');
    expect((await c.ok('GET', `/jobs/${id}/chat`)).people).toMatchObject([{ id: m.id, role: 'mechanic', blocked: false }]);
    await c.ok('POST', `/jobs/${id}/block`, { userId: m.id });
    await c.ok('POST', `/jobs/${id}/block`, { userId: m.id }); // a repeated tap is harmless
    expect(await read(c, id)).toEqual(['At the toll']);
    expect(await read(m, id)).toEqual(['At the toll', 'Rude words']); // the mechanic still needs what was said before
    for (const who of [c, m]) {
      expect((await who.raw('POST', `/jobs/${id}/messages`, { body: 'Hello' })).body.error).toBe('chat_closed');
      expect((await who.ok('GET', `/jobs/${id}/chat`)).can_write).toBe(false);
      expect((await who.ok('POST', `/jobs/${id}/call`)).phone).toBeTruthy();
    }
    expect(await many(pool, `select 1 from notifications where template = 'ops_alert' and data->>'reason' like '%blocked%' and channel = 'push'`)).toHaveLength(1);
    // The mechanic cannot tell who blocked whom from the list, and the job reaches the next steps.
    expect((await m.ok('GET', `/jobs/${id}/chat`)).people[0].blocked).toBe(false);
    await m.ok('POST', `/jobs/${id}/travel`);
    await m.ok('POST', `/jobs/${id}/arrive`, { code: (await c.ok('GET', `/jobs/${id}`)).arrival_code });
    await m.ok('POST', `/jobs/${id}/estimate`, { labourPaise: 50_000, parts: [] });
    await c.ok('POST', `/jobs/${id}/estimate/approve`);
    expect((await c.ok('GET', '/me/blocks'))).toMatchObject([{ id: m.id }]);
    await c.ok('DELETE', `/me/blocks/${m.id}`);
    await say(m, id, 'Back');
    expect(await read(c, id)).toEqual(['At the toll', 'Rude words', 'Back']);
  });
  it('closes the chat between driver and mechanic even when the owner could still read it', async () => {
    const owner = await signIn('driver');
    await owner.ok('PUT', '/fleet', { name: 'Fleet' });
    const truck = await owner.ok('POST', '/vehicles', { registration: 'HR55A9003', make: 'Tata', class: 'hcv', asOwner: true });
    const { c } = await driver();
    const m = await mechanic(admin);
    const { id } = await owner.ok('POST', '/jobs', sos(truck.id));
    await pool.query('update jobs set driver_id = $2 where id = $1', [id, c.id]);
    await tick();
    await m.ok('POST', `/mechanic/alerts/${(await m.ok('GET', '/mechanic/alerts'))[0].id}/accept`);
    expect((await m.ok('GET', `/jobs/${id}/chat`)).people.map((p: any) => p.role)).toEqual(['driver', 'owner']);
    await c.ok('POST', `/jobs/${id}/block`, { userId: m.id });
    for (const [who, open] of [[c, false], [m, false], [owner, true]] as const) expect((await who.ok('GET', `/jobs/${id}/chat`)).can_write).toBe(open);
  });
  it.each(['driver', 'mechanic'])('never matches the pair again when the %s blocks, not by hand either', async (who) => {
    const { m, c, vehicle, id } = await completed();
    await (who === 'driver' ? c.ok('POST', `/jobs/${id}/block`, { userId: m.id }) : m.ok('POST', `/jobs/${id}/block`, { userId: c.id }));
    await m.ok('POST', `/jobs/${id}/pay`, { method: 'cash' });
    const other = await mechanic(admin);
    // Even a warranty repair, which first calls the same mechanic, goes to somebody else.
    const again = (await c.ok('POST', '/jobs', sos(vehicle.id, { reworkOf: id }))).id;
    await tick();
    expect(await m.ok('GET', '/mechanic/alerts')).toHaveLength(0);
    expect(await other.ok('GET', '/mechanic/alerts')).toHaveLength(1);
    expect((await admin.ok('GET', `/admin/jobs/${again}/mechanics`)).map((x: any) => x.id)).toEqual([other.id]);
    expect((await admin.raw('POST', `/admin/jobs/${again}/assign`, { mechanicId: m.id })).body.error).toBe('mechanic_unavailable');
  });
  it('refuses an accept when the block is newer than the alert', async () => {
    const { m, c, vehicle, id } = await completed();
    await m.ok('POST', `/jobs/${id}/pay`, { method: 'cash' });
    await c.ok('POST', '/jobs', sos(vehicle.id));
    await tick();
    const [alert] = await m.ok('GET', '/mechanic/alerts');
    await c.ok('POST', `/jobs/${id}/block`, { userId: m.id });
    expect((await m.raw('POST', `/mechanic/alerts/${alert.id}/accept`)).body.error).toBe('job_taken');
  });
  it('covers every truck of an owner who blocks a mechanic', async () => {
    const owner = await signIn('driver');
    await owner.ok('PUT', '/fleet', { name: 'Fleet' });
    const truck = await owner.ok('POST', '/vehicles', { registration: 'HR55A9001', make: 'Tata', class: 'hcv', asOwner: true });
    const second = await owner.ok('POST', '/vehicles', { registration: 'HR55A9002', make: 'Tata', class: 'hcv', asOwner: true });
    const m = await mechanic(admin);
    const { id } = await owner.ok('POST', '/jobs', sos(truck.id));
    await tick();
    await m.ok('POST', `/mechanic/alerts/${(await m.ok('GET', '/mechanic/alerts'))[0].id}/accept`);
    await owner.ok('PUT', `/fleet/preferred/${m.id}`, { preferred: true }).catch(() => {});
    await owner.ok('POST', `/jobs/${id}/block`, { userId: m.id });
    await m.ok('POST', `/jobs/${id}/cancel`, { reason: 'x' });
    await owner.ok('POST', '/jobs', sos(second.id));
    await tick();
    expect(await m.ok('GET', '/mechanic/alerts')).toHaveLength(0);
    expect((await owner.ok('GET', '/fleet')).preferred).toHaveLength(0);
  });
  it('sends reports to the CRM, where staff can hide the message and close the account', async () => {
    const { m, c, id } = await completed();
    const { id: messageId } = await say(m, id, 'Bad words');
    const stranger = (await driver()).c;
    expect((await stranger.raw('POST', `/jobs/${id}/report`, { userId: m.id, reason: 'abuse' })).status).toBe(404);
    expect((await c.raw('POST', `/jobs/${id}/report`, { userId: stranger.id, reason: 'abuse' })).status).toBe(404);
    expect((await c.raw('POST', `/jobs/${id}/block`, { userId: c.id })).status).toBe(404);
    expect((await m.raw('POST', `/jobs/${id}/report`, { userId: c.id, messageId, reason: 'abuse' })).status).toBe(404); // not the driver's message
    for (let i = 0; i < 2; i++) await c.ok('POST', `/jobs/${id}/report`, { userId: m.id, messageId, reason: 'abuse', note: 'He swore at me' });
    await c.ok('POST', `/jobs/${id}/report`, { userId: m.id, reason: 'fraud' });
    const list = await admin.ok('GET', '/admin/user-reports');
    expect(list).toHaveLength(2);
    const r = list.find((x: any) => x.message_id);
    expect(r).toMatchObject({ body: 'Bad words', note: 'He swore at me', reported_is_mechanic: true, reporters: 1 });
    expect((await admin.ok('GET', '/admin/dashboard')).now.user_reports).toBe(2);
    expect((await admin.raw('POST', `/admin/user-reports/${r.id}`, { resolution: 'Closed', blockUser: true })).body.error).toBe('open_job');
    expect((await admin.ok('GET', '/admin/user-reports'))[0].status).toBe('open'); // nothing was half done
    await m.ok('POST', `/jobs/${id}/pay`, { method: 'cash' });
    await admin.ok('POST', `/admin/user-reports/${r.id}`, { resolution: 'Closed', removeMessage: true, blockUser: true });
    expect((await admin.raw('POST', `/admin/user-reports/${r.id}`, { resolution: 'Again' })).body.error).toBe('already_resolved');
    expect(await read(c, id)).toEqual([]);
    expect((await admin.ok('GET', `/jobs/${id}/messages`))[0].body).toBe('Bad words');
    expect((await m.raw('GET', '/me')).status).toBe(401);
  });
  it('keeps chat voice notes out of the job photos, and asks again for the terms after version 1', async () => {
    const { m, c, id } = await accepted();
    const voice = await photo(m, 'voice_note', id);
    await m.ok('POST', `/jobs/${id}/messages`, { mediaId: voice });
    expect((await c.ok('GET', `/jobs/${id}`)).media).toHaveLength(0);
    await c.ok('POST', '/me/consent', { version: '1', granted: true });
    expect((await c.ok('GET', '/me')).consented).toBe(false);
    await c.ok('POST', '/me/consent', { version: '2', granted: true });
    expect((await c.ok('GET', '/me')).consented).toBe(true);
    await pool.query('update messages set removed_at = now()');
    expect((await c.raw('GET', `/media/${voice}`)).status).toBe(404);
  });
});

describe('small rules', () => {
  it('knows Indian night across midnight', () => {
    expect(isNight(new Date('2026-12-28T20:30:00Z'), '21:00', '06:00')).toBe(true); // 02:00 IST
    expect(isNight(new Date('2026-12-28T06:30:00Z'), '21:00', '06:00')).toBe(false); // noon IST
  });
  it('escapes spreadsheet formulas', () => {
    expect(toCsv(['a'], [{ a: '=1+1' }, { a: -5 }, { a: 'x,"y"' }])).toContain(`'=1+1\r\n-5\r\n"x,""y"""`);
  });
});

describe('hosting without a worker', () => {
  async function hosted() {
    await pool.query(`create schema if not exists vault; drop table if exists vault.decrypted_secrets; create table vault.decrypted_secrets (name text, decrypted_secret text)`);
    const server = Fastify();
    server.setErrorHandler((error: any, _request, reply) => reply.code(error instanceof AppError ? error.status : 500).send({ error: error.code }));
    await server.register(backgroundRoutes, { prefix: '/internal' });
    const call = (url: string, payload: object, secret?: string) => server.inject({ method: 'POST', url: `/internal/${url}`, payload, headers: secret ? { authorization: `Bearer ${secret}` } : {} });
    return { server, call };
  }

  it('does the work only for the database', async () => {
    const { server, call } = await hosted();
    const { c, vehicle } = await driver();
    const { id } = await c.ok('POST', '/jobs', sos(vehicle.id));
    // No secret in the vault yet: nobody gets in.
    expect((await call('background', {}, 'undefined')).statusCode).toBe(403);
    await pool.query(`insert into vault.decrypted_secrets values ('mechanicdost_background', 'right')`);
    for (const secret of [undefined, 'wrong']) expect((await call('background', {}, secret)).statusCode).toBe(403);
    expect((await one(pool, 'select status from jobs where id = $1', [id]))!.status).toBe('matching');
    // One call goes through every empty wave.
    expect((await call('background', { slow: true }, 'right')).statusCode).toBe(200);
    expect((await one(pool, 'select status from jobs where id = $1', [id]))!.status).toBe('no_supply');
    expect((await one(pool, `select count(*) from notifications where status = 'queued' and send_after <= now()`))!.count).toBe(0);
    await server.close();
  });

  it('makes the first administrator link', async () => {
    const { server, call } = await hosted();
    await pool.query(`insert into vault.decrypted_secrets values ('mechanicdost_background', 'right')`);
    expect((await call('admin-link', { email: ADMIN }, 'wrong')).statusCode).toBe(403);
    expect((await call('admin-link', { email: ADMIN }, 'right')).json().link).toContain('/set-password#');
    await server.close();
  });

  it('is not offered on an ordinary server', async () => {
    expect((await app.inject({ method: 'POST', url: '/internal/background', payload: {} })).statusCode).toBe(404);
  });

  it('keeps files in a private bucket', async () => {
    const files = new Map<string, Buffer>();
    const fetchBefore = globalThis.fetch;
    globalThis.fetch = (async (url: string, init: any) => {
      expect(init.headers).toMatchObject({ apikey: 'k', authorization: 'Bearer k' });
      if (init.method === 'POST') { files.set(url, Buffer.from(init.body)); return new Response('{}'); }
      return files.has(url) ? new Response(new Uint8Array(files.get(url)!)) : new Response('', { status: 400 });
    }) as typeof fetch;
    try {
      const storage = supabaseStorage({ url: 'https://x.test', key: 'k', bucket: 'uploads' });
      await storage.put('a', Buffer.from('photo'), 'image/png');
      expect([...files.keys()]).toEqual(['https://x.test/storage/v1/object/uploads/a']);
      expect((await storage.get('a')).toString()).toBe('photo');
      await expect(storage.get('b')).rejects.toThrow('storage GET 400');
    } finally { globalThis.fetch = fetchBefore; }
  });
});
