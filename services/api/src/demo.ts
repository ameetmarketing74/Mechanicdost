import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { housekeeping, tick } from './background.ts';
import { buildApp } from './app.ts';
import { pool, type Db } from './db.ts';
import { hashPassword, seedAdmin } from './staff.ts';

/**
 * Invented people and jobs for local development and screenshots, created through the real API.
 * Never run against a live database.
 */
const MECHANICS = [
  ['Iqbal Khan', 'Iqbal Truck Works', 28.12, 76.60, ['tyre', 'brake', 'clutch'], true],
  ['Rajesh Yadav', 'Yadav Diesel Garage', 28.05, 76.55, ['engine', 'overheating', 'clutch'], true],
  ['Sonu Saini', 'Saini Tyre Point', 27.90, 76.29, ['tyre', 'battery'], false],
  ['Harpreet Singh', 'Punjab Auto Electric', 28.30, 76.86, ['electrical', 'battery'], true],
  ['Mukesh Gurjar', 'Gurjar Motors', 27.45, 76.10, ['engine', 'brake', 'tyre'], true],
  ['Aslam Ansari', 'Ansari Brake Service', 27.10, 75.90, ['brake', 'clutch'], false],
] as const;

/** Drawn pictures from services/api/demo. */
const picture = (name: string) => readFileSync(new URL(`../demo/${name}.jpg`, import.meta.url));

export const DEMO_ADMIN = { email: 'admin@example.com', password: 'mechanicdost-demo' };

export async function seedDemo() {
  const app = await buildApp();
  type Api = (method: string, url: string, body?: unknown, type?: string) => Promise<any>;
  let address = 0;
  const caller = () => {
    const remoteAddress = `10.1.0.${++address}`;
    return (token: string): Api => async (method, url, body, type) => {
      const r = await app.inject({ method: method as 'GET', remoteAddress, url: `/v1${url}`, headers: { ...(token && { authorization: `Bearer ${token}` }), ...(type && { 'content-type': type }) }, ...(body !== undefined && { payload: body as object }) });
      if (r.statusCode !== 200) throw new Error(`${method} ${url}: ${r.body}`);
      return r.headers['content-type']?.toString().includes('json') ? r.json() : r.body;
    };
  };
  async function signIn(phone: string, as: string): Promise<Api> {
    const call = caller();
    // In the apps: Continue with Google, then for example 9811000010@example.com.
    const api = call((await call('')('POST', '/auth/google', { token: `test:${phone.slice(-10)}@example.com`, app: as })).token);
    await api('POST', '/me/phone', { phone });
    return api;
  }
  const photo = async (api: Api, kind: string, jobId?: string, name = kind) =>
    (await api('POST', `/media?kind=${kind}${jobId ? `&jobId=${jobId}` : ''}`, picture(name), 'image/jpeg')).id;

  await pool.query(`update settings set helpline = '1800-000-0000', night_start = '00:00', night_end = '00:00'`);
  await seedAdmin(pool as unknown as Db, DEMO_ADMIN.email);
  await pool.query('update staff set password_hash = $2 where email = $1', [DEMO_ADMIN.email, await hashPassword(DEMO_ADMIN.password)]);
  const desk = caller();
  const admin = desk((await desk('')('POST', '/auth/staff', DEMO_ADMIN)).token);
  await admin('PATCH', '/me', { name: 'Priya Nair' });
  await pool.query('update corridor_segments set live = true');

  const mechanics: Api[] = [];
  for (const [i, [name, garageName, lat, lng, skills, nightAvailable]] of MECHANICS.entries()) {
    const m = await signIn(`+91980000001${i}`, 'mechanic');
    await m('POST', '/me/consent', { version: '2', granted: true });
    await m('PATCH', '/mechanic/profile', { name, garageName, base: { lat, lng }, radiusKm: 40, skills, brands: ['Tata', 'Ashok Leyland'], nightAvailable, upiId: `demo${i}@upi`, ...(i < 5 && { photoId: await photo(m, 'profile', undefined, `face${i}`) }), tools: ['jack_20t', 'work_light'], vehicleNumber: `HR36B${1200 + i}` });
    for (const kind of ['driving_licence', 'address_proof']) await m('POST', '/mechanic/documents', { kind, mediaId: await photo(m, 'kyc') });
    if (i < 5) {
      for (const d of await admin('GET', '/admin/documents')) await admin('POST', `/admin/documents/${d.id}`, { approve: true });
      await m('POST', '/mechanic/online', { online: true });
    }
    if (i === 0 || i === 2) await m('PATCH', '/mechanic/profile', { address: i ? 'Near Behror bus stand, Rajasthan' : 'NH-48, Rewari bypass, Haryana', gstin: i ? '08ABCDE1234F1Z5' : '06ABCDE1234F1Z5' });
    mechanics.push(m);
  }

  const owner = await signIn('+919811000001', 'driver');
  await owner('PATCH', '/me', { name: 'Vikram Sharma', roles: ['owner'] });
  await owner('POST', '/me/consent', { version: '2', granted: true });
  await owner('PUT', '/fleet', { name: 'Sharma Roadlines', approvalLimitPaise: 150_000 });
  const drivers: Api[] = [];
  const trucks: any[] = [];
  for (const [i, [name, registration, make, model, cls]] of ([
    ['Ramesh Kumar', 'HR55AB1234', 'Tata', 'Signa 4225', 'hcv'], ['Suresh Meena', 'RJ14GC4821', 'Ashok Leyland', '3520', 'hcv'],
    ['Dinesh Pal', 'HR38Y7710', 'BharatBenz', '1617R', 'mcv'], ['Kailash Jat', 'RJ32GA0912', 'Eicher', 'Pro 2110', 'icv'],
  ] as const).entries()) {
    const phone = `+91981100001${i}`;
    const d = await signIn(phone, 'driver');
    await d('PATCH', '/me', { name, roles: ['driver'] });
    await d('POST', '/me/consent', { version: '2', granted: true });
    const { id } = await owner('POST', '/fleet/drivers', { phone, name });
    const truck = await owner('POST', '/vehicles', { registration, make, model, class: cls, bsStage: 'BS6', asOwner: true });
    await owner('PATCH', `/vehicles/${truck.id}`, { driverId: id });
    drivers.push(d); trucks.push(truck);
  }

  async function raise(i: number, fault: string, lat: number, lng: number, landmark: string, extra: object = {}) {
    return (await drivers[i]!('POST', '/jobs', { clientKey: randomUUID(), vehicleId: trucks[i].id, fault, lat, lng, landmark, accuracyM: 12, loaded: true, safeSpot: true, ...extra })).id as string;
  }
  async function take(jobId: string, preferred?: number): Promise<number> {
    for (let round = 0; round < 4; round++) {
      await tick();
      for (const [i, m] of mechanics.entries()) {
        if (preferred !== undefined && i !== preferred) continue;
        const [alert] = await m('GET', '/mechanic/alerts');
        if (alert) { await m('POST', `/mechanic/alerts/${alert.id}/accept`); return i; }
      }
      await pool.query(`update jobs set wave_ends_at = now() where id = $1`, [jobId]);
    }
    throw new Error('demo job found no mechanic');
  }
  async function progress(jobId: string, di: number, mi: number, until: 'arrived' | 'estimate' | 'repair' | 'done' | 'paid', labour: number, part?: [string, number], online?: 'paid' | 'twice') {
    const d = drivers[di]!, m = mechanics[mi]!;
    await m('POST', `/jobs/${jobId}/travel`);
    await m('POST', `/jobs/${jobId}/arrive`, { code: (await d('GET', `/jobs/${jobId}`)).arrival_code });
    if (until === 'arrived') return;
    const { fault } = await d('GET', `/jobs/${jobId}`);
    const look = fault === 'tyre' || fault === 'brake' ? 'tyre' : 'engine';
    await photo(m, 'before', jobId, `${look}_before`);
    await m('POST', `/jobs/${jobId}/estimate`, { labourPaise: labour * 100, parts: part ? [{ name: part[0], quantity: 1, unitPaise: part[1] * 100, photoId: await photo(m, 'part', jobId), billId: await photo(m, 'part_bill', jobId) }] : [], note: 'Checked on site' });
    if (until === 'estimate') return;
    await owner('POST', `/jobs/${jobId}/estimate/approve`);
    await m('POST', `/jobs/${jobId}/repair`);
    if (until === 'repair') return;
    await photo(m, 'after', jobId, `${look}_after`);
    await m('POST', `/jobs/${jobId}/finish`);
    await m('POST', `/jobs/${jobId}/bill`, { warrantyDays: 30, ...(labour > 1000 && { discountPaise: 10_000 }), ...(mi === 0 && { gstBps: 1800 }) });
    await d('POST', `/jobs/${jobId}/confirm`);
    if (until === 'done') return;
    if (online) {
      const visitor = caller()(''), { token } = (await d('GET', `/jobs/${jobId}`)).invoice;
      const { orderId } = await visitor('POST', `/public/bills/${token}/pay`);
      if (online === 'twice') await m('POST', `/jobs/${jobId}/pay`, { method: 'cash' });
      await visitor('POST', `/public/test-payments/${orderId}`);
      return;
    }
    await owner('POST', `/jobs/${jobId}/pay`, { method: 'upi', reference: 'DEMO' });
    await m('POST', `/jobs/${jobId}/pay`, { method: 'upi' });
  }

  // History, spread over the last two weeks.
  const past: [number, string, number, number, string, number, [string, number]?][] = [
    [0, 'tyre', 28.10, 76.61, 'Near Rewari toll', 600, ['Tube', 900]], [1, 'engine', 28.02, 76.50, 'Bawal industrial area', 2800, ['Fuel filter', 650]],
    [2, 'battery', 28.28, 76.85, 'Dharuhera flyover', 500, ['Battery terminal', 350]], [3, 'brake', 27.47, 76.09, 'Paota bus stand', 1200, ['Brake lining', 1800]],
    [0, 'overheating', 28.06, 76.56, 'Kundli dhaba, NH-48', 1500, ['Coolant hose', 700]], [1, 'tyre', 27.91, 76.30, 'Behror midway', 700],
    [2, 'clutch', 28.11, 76.59, 'Rewari bypass', 2600, ['Clutch cable', 850]], [3, 'tyre', 27.92, 76.28, 'Shahpura turn', 500, ['Tube', 800]],
    [0, 'electrical', 28.29, 76.88, 'Manesar toll', 900], [1, 'brake', 28.13, 76.62, 'Rewari toll', 1400, ['Brake shoe', 1600]],
  ];
  for (const [i, [d, fault, lat, lng, landmark, labour, part]] of past.entries()) {
    const id = await raise(d, fault, lat, lng, landmark);
    const m = await take(id);
    await progress(id, d, m, 'paid', labour, part, i === 4 || i === 7 || i === 8 ? 'paid' : i === 5 ? 'twice' : undefined);
    await drivers[d]!('POST', `/jobs/${id}/rate`, { score: i % 4 === 3 ? 4 : 5, details: { punctuality: 5, price: 4, quality: 5 }, comment: 'समय पर आए, काम अच्छा किया' });
    const days = 1.3 * (past.length - i), wait = 24 + (i * 13) % 40;
    await pool.query(`update jobs set created_at = now() - make_interval(secs => $2), accepted_at = now() - make_interval(secs => $2 - 120),
        arrived_at = now() - make_interval(secs => $2 - $3 * 60), completed_at = now() - make_interval(secs => $2 - $3 * 60 - 4000), night = $4 where id = $1`, [id, days * 86400, wait, i % 2 === 0]);
    await pool.query('update invoices set issued_at = (select completed_at from jobs where id = $1) where job_id = $1', [id]);
    await pool.query('update commission_ledger set created_at = (select completed_at from jobs where id = $1) where job_id = $1', [id]);
    await pool.query('update online_orders set paid_at = (select completed_at from jobs where id = $1) where job_id = $1', [id]);
    await pool.query('update payments set mechanic_confirmed_at = (select completed_at from jobs where id = $1), created_at = (select completed_at from jobs where id = $1) where job_id = $1', [id]);
  }
  const [disputed] = await drivers[3]!('GET', '/jobs');
  await drivers[3]!('POST', `/jobs/${disputed.id}/dispute`, { kind: 'same_fault', description: 'Air is leaking from the same tyre again after 40 km.' });

  // A driver who paid from their own pocket asks the owner for the money.
  const [paid] = await drivers[1]!('GET', '/jobs');
  await drivers[1]!('POST', `/jobs/${paid.id}/send-bill`, { purpose: 'refund', note: 'नकद मैंने दिए थे' });

  // The mechanics' own books.
  const date = (days: number) => new Date(Date.now() + days * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  for (const m of mechanics.slice(0, 3)) {
    await m('POST', '/mechanic/bills', { buyerName: 'Balwan Tractors', buyerPhone: '+919811000051', registration: 'HR47C5521', items: [{ name: 'Clutch plate change', quantity: 1, unitPaise: 250_000, labour: true }, { name: 'Clutch plate', quantity: 1, unitPaise: 480_000 }], warrantyDays: 30 });
    await m('POST', '/mechanic/bills', { buyerName: 'Om Prakash', registration: 'RJ02GB3345', items: [{ name: 'Puncture', quantity: 2, unitPaise: 20_000, labour: true }], paid: 'cash' });
    await m('POST', '/mechanic/expenses', { kind: 'parts', amountPaise: 320_000, spentOn: date(0), note: 'Tubes and patches' });
    await m('POST', '/mechanic/expenses', { kind: 'fuel', amountPaise: 60_000, spentOn: date(0) });
  }

  // Truck papers and service records.
  const papers: [string, number][][] = [[['insurance', 6], ['fitness', 210], ['pollution', -2], ['permit', 24], ['rc', 3000]], [['insurance', 120], ['pollution', 18]], [['fitness', 3]], [['insurance', 300]]];
  for (const [i, list] of papers.entries()) for (const [kind, days] of list) await owner('PUT', `/vehicles/${trucks[i].id}/papers/${kind}`, { expiresOn: date(days), ...(kind === 'insurance' && { number: `POL${20260 + i}` }) });
  for (const [kind, done, costPaise, odometerKm, next, note] of [['engine_oil', -88, 1_150_000, 184_200, 4, '15W-40, 26 litres'], ['greasing', -30, 60_000, 189_900, 30, undefined], ['tyres', -61, 4_400_000, 187_100, undefined, 'Two rear tyres']] as const) {
    await owner('POST', `/vehicles/${trucks[0].id}/services`, { kind, doneOn: date(done), costPaise, odometerKm, ...(next && { nextOn: date(next) }), ...(note && { note }) });
  }
  await admin('POST', '/admin/announcements', { audience: 'all', titleHi: 'सुबह घना कोहरा', titleEn: 'Dense fog in the morning', bodyHi: 'NH-48 पर सुबह 9 बजे तक धीरे चलें और फॉग लाइट जलाएं।', bodyEn: 'Drive slowly on NH-48 until 9 am and keep fog lights on.', days: 5 });

  // One job at each live stage.
  const live = await raise(0, 'tyre', 28.095, 76.63, 'Rewari toll plaza, NH-48', { ewayExpiresAt: new Date(Date.now() + 7.4 * 3_600_000).toISOString() });
  const lm = await take(live, 0);
  await mechanics[lm]!('POST', `/jobs/${live}/travel`);
  await mechanics[lm]!('POST', '/mechanic/position', { lat: 28.108, lng: 76.612 });
  await drivers[0]!('POST', `/jobs/${live}/messages`, { body: 'पीछे का टायर है, ट्रक साइड में खड़ा है' });
  await mechanics[lm]!('POST', `/jobs/${live}/messages`, { body: 'ठीक है, 10 मिनट में पहुंच रहा हूं' });
  const waiting = await raise(1, 'engine', 28.04, 76.53, 'Bawal chowk');
  await progress(waiting, 1, await take(waiting, 1), 'estimate', 2600, ['Injector pipe', 1450]);
  await raise(2, 'brake', 26.99, 75.86, 'Jaipur entry, NH-48', { injury: false });
  await tick(); await tick(); await tick(); await tick();
  await housekeeping();

  for (const [kind, name, phone, city, stage] of [
    ['mechanic', 'Farooq Motors', '9876500001', 'Behror', 'new'], ['mechanic', 'Shekhawat Tyres', '9876500002', 'Kotputli', 'contacted'], ['fleet', 'Agarwal Transport', '9876500003', 'Gurugram', 'interested'],
    ['fleet', 'North Star Logistics', '9876500004', 'Delhi', 'onboarding'], ['mechanic', 'Balaji Electricals', '9876500005', 'Shahpura', 'new'], ['mechanic', 'Verma Diesel', '9876500006', 'Rewari', 'won'],
  ] as const) {
    const lead = await admin('POST', '/admin/leads', { kind, name, phone, city });
    if (stage !== 'new') await admin('PATCH', `/admin/leads/${lead.id}`, { stage });
    if (stage === 'contacted') await admin('POST', `/admin/leads/${lead.id}/activities`, { kind: 'task', body: 'Call back about night shifts', dueAt: new Date(Date.now() + 86_400_000).toISOString() });
  }
  for (const [phone, name, role] of [['9000000001', 'Arjun Rao', 'dispatcher'], ['9000000002', 'Neha Gupta', 'verifier'], ['9000000003', 'Sameer Joshi', 'finance']]) {
    await admin('PUT', '/admin/staff', { email: `${name.split(' ')[0]!.toLowerCase()}@example.com`, phone, name, role, active: true });
  }
  await app.close();
}
