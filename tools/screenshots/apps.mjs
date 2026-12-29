/**
 * Drives both finished apps against the demo data and saves a picture of every screen.
 * It is also the end-to-end check: one repair is taken from SOS to rating through the real screens.
 *
 *   node tools/screenshots/apps.mjs <hi|en> <output folder> [scene ...]
 *
 * Needs the API, the worker and fresh demo data (see README), and both apps built with
 * `flutter build web --dart-define=API_URL=http://localhost:4000`.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launch, Phone, ROOT, serve } from './lib.mjs';

const [, , language = 'en', out = 'screenshots', ...only] = process.argv;
const hi = language === 'hi';
const picture = (name) => join(ROOT, 'services/api/demo', `${name}.jpg`);
const URLS = { driver: 'http://localhost:3101', mechanic: 'http://localhost:3102' };
const online = hi ? /^₹.*ऑनलाइन दें$/ : /^Pay ₹.*online$/;
const approve = hi ? /^₹.*मंज़ूर$/ : /^Approve ₹/;

const browser = await launch();
const servers = await Promise.all([serve(join(ROOT, 'apps/driver/build/web'), 3101), serve(join(ROOT, 'apps/mechanic/build/web'), 3102)]);
let failed = 0;

/** Opens a phone whose pictures are saved as <app>/<scene>-<nn>-<name>.png. */
async function phone(app, scene, at) {
  const p = await Phone.open(browser, URLS[app], { language, at });
  const folder = join(out, language, app);
  mkdirSync(folder, { recursive: true });
  let n = 0;
  p.snap = (name) => p.shot(join(folder, `${scene}-${String(++n).padStart(2, '0')}-${name}.png`));
  p.scene = scene;
  opened.push(p);
  return p;
}
const opened = [];

const scenes = {
  /** A new driver: language, login, consent, name, first truck. */
  async 'a-start'() {
    const d = await phone('driver', 'a-start');
    await d.signIn('9811000099', d.snap);
    await d.snap('consent'); await d.tap('I agree');
    await d.tap('Your name'); await d.type('Mohan Lal'); await d.tap('Driver'); await d.snap('about-you');
    await d.tap('Continue'); await d.settle(1200);
    await d.type('HR26CK9876'); await d.tap('Tata'); await d.tap('Heavy (above 18.5 t)'); await d.snap('add-truck');
    await d.tap('Save'); await d.settle(1500); await d.snap('home');
  },

  /** One repair from start to end: driver and mechanic side by side. */
  async 'b-repair'() {
    const [d, m] = await Promise.all([phone('driver', 'b-repair'), phone('mechanic', 'b-repair', { latitude: 28.06, longitude: 76.6 })]);
    await Promise.all([d.signIn('9811000013'), m.signIn('9800000012')]);
    await d.snap('home'); await m.snap('online');
    await d.tap('Get a mechanic');
    await d.tap('Yes', { near: 'Is the truck off the road?' }); await d.tap('Yes', { near: 'Is the truck loaded?' });
    await d.snap('safety'); await d.tap('Continue'); await d.snap('fault'); await d.tap('Tyre');
    await d.settle(2500); await d.tap('Landmark (toll, dhaba, km stone)'); await d.type('Sher-e-Punjab dhaba'); await d.snap('place-and-price');
    await d.tap('Get a mechanic'); await d.settle(1500); await d.snap('searching');
    await m.find('Take the job', { timeout: 25000 }); await m.snap('job-alert'); await m.tap('Take the job');
    await m.settle(3000); await m.snap('accepted');
    await d.find('Arrival code', { timeout: 25000 }); await d.settle(2500); await d.snap('mechanic-found');
    await d.tap('Message'); await d.settle(1200); await d.tap('Truck is on the side'); await d.settle(1200); await d.snap('chat'); await d.back();
    await m.tap('I have set off'); await m.settle(2500); await m.snap('on-the-way');
    const code = await d.page.evaluate(() => document.body.innerText.match(/(?<!\d)\d{4}(?!\d)/g));
    await d.settle(6000); await d.snap('mechanic-on-the-way');
    await m.tap('I have arrived'); await m.type((await arrivalCode(d)) ?? code?.[0]); await m.snap('arrival-code'); await m.tap('Confirm'); await m.settle(1500);
    await m.photo('Photo', picture('tyre_before')); await m.snap('check-the-fault');
    await d.settle(3000); await d.snap('mechanic-arrived');
    await m.tap('Make the estimate'); await m.tap('Labour'); await m.type('600'); await m.tap('Add');
    await m.tap('Part name'); await m.type('Tube 10.00-20'); await m.tap('Price each'); await m.type('450'); await m.snap('estimate');
    await m.tap('Send for approval'); await m.settle(1500); await m.snap('waiting-for-approval');
    await d.find(approve, { timeout: 30000 }); await d.snap('estimate'); await d.tap(approve); await d.settle(1500); await d.snap('approved');
    await m.find('Start the repair', { timeout: 30000 }); await m.tap('Start the repair'); await m.settle(1500); await m.snap('repair');
    await m.scroll(330); await m.photo('Finished', picture('tyre_after')); await m.photo('Part', picture('part')); await m.photo('Bill', picture('part_bill'));
    await m.snap('photos-and-bill'); await d.settle(1000); await d.snap('repair-in-progress');
    await m.tap('The repair is done'); await m.settle(1500); await m.scroll(-900); await m.snap('customer-checking');
    await m.tap('Make the bill'); await m.settle(600); await m.tap('Discount'); await m.type('50'); await m.tap(hi ? /^30 दिन$/ : '30 days'); await m.scroll(300); await m.tap('18%'); await m.snap('make-the-bill');
    await m.tap('Send the bill'); await m.settle(1500); await m.snap('bill-sent');
    await d.find('Yes, the truck is fixed', { timeout: 30000 }); await d.snap('check-the-work'); await d.tap('Yes, the truck is fixed'); await d.settle(1500);
    await d.settle(1500); await d.scroll(500); await d.snap('bill-to-pay'); await d.tap('Open the bill'); await d.settle(1000); await d.snap('full-bill'); await d.back();
    await d.tap('Send the bill to the owner'); await d.settle(900); await d.snap('send-bill-to-owner'); await d.tap('Send to the owner'); await d.settle(1500); await d.snap('sent-to-owner'); await d.scroll(-1500);
    await d.tap('Pay now'); await d.settle(800); await d.snap('pay');
    const checkout = d.page.context().waitForEvent('page'); await d.tap(online); const bank = await checkout;
    await bank.getByRole('button', { name: hi ? 'भुगतान हो गया' : 'It worked' }).waitFor({ timeout: 20000 });
    await m.find('Collect the payment', { timeout: 30000 }); await m.settle(1500); await m.tap('Collect the payment'); await m.settle(1500); await m.snap('collect');
    await bank.getByRole('button', { name: hi ? 'भुगतान हो गया' : 'It worked' }).click(); await bank.getByText(hi ? 'मैकेनिक को बता दिया गया है।' : 'The mechanic has been told.').waitFor({ timeout: 20000 }); await bank.close();
    await m.find(/नकद न लें|Do not take cash/, { timeout: 20000 }); await m.snap('money-received'); await m.tap('Done'); await m.settle(1800); await m.snap('job-complete');
    await d.find('Rate the mechanic', { timeout: 30000 }); await d.tap('Rate the mechanic'); await d.tap('5/5');
    await d.settle(500); await d.snap('rate'); await d.tap('Submit'); await d.settle(1800); await d.snap('finished');
    await d.scroll(700); await d.snap('warranty'); await d.scroll(2600); await d.snap('timeline');
    await m.tap('Rate the customer'); await m.tap('5/5'); await m.settle(500); await m.snap('rate'); await m.tap('Submit'); await m.settle(1500);
    await m.back(); await m.tap('Earnings'); await m.settle(1200); await m.snap('earnings-after-job');
  },

  /** What a driver sees when no mechanic is free, and the everyday screens. */
  async 'c-more'() {
    const d = await phone('driver', 'c-more');
    await d.signIn('9811000012'); await d.settle(1500);
    await d.snap('home-with-open-job'); await d.tap('No mechanic found'); await d.settle(1500); await d.snap('no-mechanic');
    await d.back(); await d.scroll(500); await d.snap('home-more'); await d.tap('Truck file'); await d.settle(1200); await d.snap('truck-file'); await d.back(); await d.tap('Jobs'); await d.settle(1200); await d.snap('jobs'); await d.tap('Profile'); await d.settle(900); await d.snap('profile');
  },
  async 'd-live'() {
    const d = await phone('driver', 'd-live');
    await d.signIn('9811000010'); await d.settle(1200); await d.tap('Mechanic on the way'); await d.settle(3000); await d.snap('mechanic-on-the-way');
    await d.scroll(900); await d.tap('Cancel request'); await d.snap('cancel');
  },
  /** Report a message, block the sender in the middle of a job, and see that the job goes on. */
  async 'h-block'() {
    const m = await phone('mechanic', 'h-block', { latitude: 28.108, longitude: 76.612 }), d = await phone('driver', 'h-block');
    await d.signIn('9811000010'); await d.settle(1200); await d.tap('Mechanic on the way'); await d.settle(2500); await d.tap('Message'); await d.settle(1500); await d.snap('chat');
    await d.tap('Block or report'); await d.settle(500); await d.snap('menu'); await d.page.keyboard.press('Escape'); await d.settle(500);
    await d.tap('Report this message'); await d.settle(800); await d.tap('Abusive or insulting'); await d.snap('report'); await d.tap('No'); await d.tap('Send report'); await d.settle(1500);
    await d.tap('Block or report'); await d.settle(500); await d.tap(hi ? /^Iqbal Khan को ब्लॉक करें/ : /^Block Iqbal Khan/); await d.settle(700); await d.snap('block'); await d.tap('Block'); await d.settle(1800); await d.snap('blocked');
    await d.back(); await d.settle(800); await d.snap('job-goes-on'); await d.back(); await d.tap('Profile'); await d.settle(900); await d.scroll(900); await d.snap('profile'); await d.tap('Blocked people'); await d.settle(1000); await d.snap('blocked-people');
    await m.signIn('9800000010'); await m.settle(2500); await m.tap('On the way to the truck'); await m.settle(2500); await m.tap('Message'); await m.settle(1500); await m.snap('closed-chat');
  },
  async 'e-problem'() {
    const d = await phone('driver', 'e-problem');
    await d.signIn('9811000011'); await d.settle(1200); await d.tap('Waiting for approval'); await d.settle(1500); await d.snap('estimate-needs-owner');
    await d.back(); await d.tap('Jobs'); await d.settle(1200);
    if (await d.has('Completed')) { await d.tap('Completed'); await d.settle(1500); await d.snap('past-job'); await d.scroll(2600); await d.scroll(2600); await d.tap('Report a problem'); await d.settle(700); await d.tap('The bill is wrong'); await d.snap('report-a-problem'); }
  },

  /** The truck owner. */
  async 'f-owner'() {
    const o = await phone('driver', 'f-owner');
    await o.signIn('9811000001'); await o.settle(1500); await o.snap('home');
    await o.tap('Pay the driver back'); await o.settle(1200); await o.snap('bill-from-driver'); await o.scroll(900); await o.snap('bill-from-driver-more'); await o.back();
    await o.tap('Get a mechanic for a truck'); await o.settle(500); await o.snap('choose-truck'); await o.page.keyboard.press('Escape'); await o.settle(600);
    await o.tap('Trucks'); await o.settle(1200); await o.snap('trucks-and-drivers');
    await o.tap('HR 55 AB 1234'); await o.settle(1500); await o.snap('truck-papers'); await o.tap('Insurance'); await o.settle(700); await o.snap('paper'); await o.back();
    await o.tap('Service'); await o.settle(500); await o.snap('service-record'); await o.tap('Add a service'); await o.settle(700); await o.snap('add-a-service'); await o.back(); await o.tap('Repairs'); await o.settle(500); await o.snap('truck-repairs'); await o.back();
    await o.tap('Add', { near: 'Drivers' }); await o.settle(500); await o.snap('add-driver');
    await o.tap('Name'); await o.type('Mahesh Gurjar'); await o.tap('Mobile number'); await o.type('9811000020'); await o.tap('Add driver'); await o.settle(1200); await o.snap('code-for-the-driver'); await o.tap('Done'); await o.settle(1000);
    await o.tap('Jobs'); await o.settle(1200); await o.snap('jobs'); await o.tap('Waiting for approval'); await o.settle(1500); await o.snap('approve'); await o.back();
    await o.tap('Costs'); await o.settle(1200); await o.snap('costs');
    await o.tap('Profile'); await o.settle(900); await o.snap('profile');
    await o.tap('Preferred mechanics'); await o.settle(1200); await o.snap('preferred-mechanics'); await o.back();
    await o.tap('Approval limit'); await o.snap('approval-limit');
  },

  /** A driver whose owner added them first: the app asks for the owner's code. */
  async 'g-invited'() {
    const call = async (path, body, token) => (await fetch(`${process.env.API_URL ?? 'http://localhost:4000'}/v1${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: JSON.stringify(body) })).json();
    const { token } = await call('/auth/google', { token: 'test:9811000001@example.com', app: 'driver' });
    const { code } = await call('/fleet/drivers', { phone: '9811000021', name: 'Mahesh Gurjar' }, token);
    const d = await phone('driver', 'g-invited');
    await d.signIn('9811000021'); await d.settle(800);
    await d.find('Code'); await d.tap('Code'); await d.type(code); await d.snap('owner-code');
    await d.tap('Continue'); await d.settle(1500); await d.tap('I agree'); await d.settle(1500); await d.snap('home');
  },

  /** A new mechanic: consent, three set-up steps, documents. */
  async 'a-join'() {
    const m = await phone('mechanic', 'a-join');
    await m.signIn('9800000099', m.snap); await m.snap('consent'); await m.tap('I agree'); await m.settle();
    await m.photo('Your photo', picture('face4')); await m.tap('Your name'); await m.type('Ravi Kumar'); await m.tap('Garage or shop name'); await m.type('Ravi Motor Works'); await m.snap('about-you');
    await m.tap('Save and continue'); await m.settle(1000); await m.tap('Use my location'); await m.settle(2500); await m.snap('where-you-work');
    await m.tap('Save and continue'); await m.settle(1000); await m.tap('Tyre'); await m.tap('Engine'); await m.snap('what-you-repair'); await m.scroll(900); await m.snap('trucks-and-tools');
    await m.tap('Save and continue'); await m.settle(2000); await m.snap('home-first-time');
    await m.tap('Add your ID documents'); await m.settle(900); await m.photo('Add photo', picture('kyc')); await m.snap('documents');
  },
  /** The everyday screens of a working mechanic. */
  async 'c-daily'() {
    const m = await phone('mechanic', 'c-daily', { latitude: 28.1, longitude: 76.66 });
    await m.signIn('9800000010'); await m.settle(1800); await m.snap('home');
    await m.tap('Jobs'); await m.settle(900); await m.snap('jobs'); await m.tap('Bills'); await m.settle(1200); await m.snap('bill-book');
    await m.tap('Make a new bill'); await m.settle(800); await m.snap('new-bill'); await m.back(); await m.tap('Balwan Tractors'); await m.settle(1000); await m.snap('own-bill'); await m.back();
    await m.tap('Earnings'); await m.settle(1200); await m.snap('earnings'); await m.scroll(700); await m.snap('month-account');
    await m.tap('Profile'); await m.settle(900); await m.snap('profile');
    for (const [label, name] of [['ID and checks', 'documents'], ['Skills, trucks and tools', 'skills'], ['Work hours and holiday', 'hours'], ['UPI ID', 'upi'], ['My ratings', 'ratings']]) { await m.tap(label); await m.settle(1200); await m.snap(name); await m.back(); }
    await m.tap('Home'); await m.scroll(700); await m.tap(hi ? 'सही फोटो कैसे लें' : 'Taking good photos'); await m.settle(600); await m.snap('guide');
  },
};

/** The four digits shown on the driver's phone. */
async function arrivalCode(d) {
  const labels = await d.page.evaluate(() => [...document.querySelectorAll('flt-semantics')].map((e) => `${e.getAttribute('aria-label') ?? ''} ${e.textContent}`));
  for (const label of labels) { const match = label.match(/(?<!\d)(\d ?\d ?\d ?\d)(?!\d)/); if (match && /कोड|code/i.test(label)) return match[1].replaceAll(' ', ''); }
}

await Promise.all(Object.entries(scenes).filter(([name]) => !only.length || only.includes(name)).map(async ([name, run]) => {
  try { await run(); console.log('ok  ', name); } catch (error) {
    failed++; console.log('FAIL', name, String(error).slice(0, 300));
    for (const p of opened.filter((x) => x.scene === name)) await p.snap('FAILED').catch(() => {});
  }
}));
for (const p of opened) if (p.errors.length) { failed++; console.log('page errors', p.scene, p.errors.slice(0, 3)); }
await browser.close();
for (const s of servers) s.close();
process.exitCode = failed ? 1 : 0;
