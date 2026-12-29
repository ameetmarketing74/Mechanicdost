import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { housekeeping, tick } from '../src/background.ts';
import { many, one, pool } from '../src/db.ts';
import { notifyDispatchers, sendDue } from '../src/notify.ts';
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

describe('small rules', () => {
  it('knows Indian night across midnight', () => {
    expect(isNight(new Date('2026-12-28T20:30:00Z'), '21:00', '06:00')).toBe(true); // 02:00 IST
    expect(isNight(new Date('2026-12-28T06:30:00Z'), '21:00', '06:00')).toBe(false); // noon IST
  });
  it('escapes spreadsheet formulas', () => {
    expect(toCsv(['a'], [{ a: '=1+1' }, { a: -5 }, { a: 'x,"y"' }])).toContain(`'=1+1\r\n-5\r\n"x,""y"""`);
  });
});
