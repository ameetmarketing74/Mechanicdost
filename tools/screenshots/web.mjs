/**
 * Saves a picture of every website and CRM page, and fails if a page shows an error.
 *
 *   node tools/screenshots/web.mjs <website|crm> <hi|en> <output folder>
 *
 * Needs the API with demo data, the website on :3000 and the CRM on :3001.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launch } from './lib.mjs';

const [, , what = 'website', lang = 'en', out = 'screenshots'] = process.argv;
const SITE = process.env.SITE ?? 'http://localhost:3000', CRM = process.env.CRM ?? 'http://localhost:3001', API = process.env.API_URL ?? 'http://localhost:4000';
const browser = await launch();
const problems = [];
const open = async (context) => {
  const page = await context.newPage();
  page.on('pageerror', (e) => problems.push(`${page.url()} ${String(e).slice(0, 200)}`));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`${page.url()} ${m.text().slice(0, 200)}`); });
  return page;
};
const contexts = {
  desktop: { viewport: { width: 1366, height: 860 }, timezoneId: 'Asia/Kolkata', ignoreHTTPSErrors: true },
  mobile: { viewport: { width: 412, height: 892 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'Asia/Kolkata', ignoreHTTPSErrors: true },
};
/** Runs jobs a few at a time. */
const each = (list, run, lanes = 4) => Promise.all(Array.from({ length: lanes }, async (_, lane) => { for (let i = lane; i < list.length; i += lanes) await run(list[i], i); }));

if (what === 'website') {
  const [road] = await (await fetch(`${API}/v1/public/corridors`)).json();
  const pages = [['home', ''], ['repairs', '/repairs'], ['repair-tyre', '/repairs/tyre'], ['highways', '/highways'], ['highway', `/highways/${road.slug}`], ['mechanics', '/mechanics'], ['fleets', '/fleets'], ['contact', '/contact'], ['privacy', '/privacy'], ['terms', '/terms'], ['refunds', '/refunds'], ['delete-account', '/delete-account']];
  for (const [device, options] of Object.entries(contexts)) {
    const context = await browser.newContext(options), folder = join(out, lang, `website-${device}`);
    mkdirSync(folder, { recursive: true });
    await each(pages, async ([name, path], i) => {
      const page = await open(context);
      const response = await page.goto(`${SITE}/${lang}${path}`);
      if (response.status() !== 200) problems.push(`${path} ${response.status()}`);
      await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); } scrollTo(0, 0); });
      await page.waitForLoadState('networkidle');
      if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) problems.push(`${device} ${path} scrolls sideways`);
      await page.screenshot({ path: join(folder, `${String(i + 1).padStart(2, '0')}-${name}.png`), fullPage: true });
      await page.close();
    });
    await context.close();
  }
  // Pages opened from an SMS link. The links come from the demo data.
  const links = [['approve-estimate', process.env.ESTIMATE_LINK && `/e/${process.env.ESTIMATE_LINK}`], ['live-job', process.env.SHARE_LINK && `/t/${process.env.SHARE_LINK}`], ['bill', process.env.BILL_LINK && `/b/${process.env.BILL_LINK}`], ['bill-to-pay', process.env.DUE_LINK && `/b/${process.env.DUE_LINK}`], ['bill-pay-online', process.env.PAY_LINK && `/b/${process.env.PAY_LINK}`], ['bill-paid-online', process.env.PAID_LINK && `/b/${process.env.PAID_LINK}`], ['expired-link', '/t/expired']];
  const context = await browser.newContext(contexts.mobile);
  await context.addInitScript((l) => localStorage.setItem('lang', l), lang);
  for (const [name, path] of links) if (path) {
    const page = await context.newPage();
    await page.goto(SITE + path); await page.waitForTimeout(2500);
    await page.screenshot({ path: join(out, lang, 'website-mobile', `20-${name}.png`) });
  }
} else {
  const context = await browser.newContext(contexts.desktop), folder = join(out, 'crm');
  mkdirSync(folder, { recursive: true });
  const page = await open(context);
  await page.goto(`${CRM}/login`); await page.screenshot({ path: join(folder, '01-login.png') });
  await page.fill('[type=email]', process.env.STAFF_EMAIL ?? 'admin@example.com'); await page.fill('[type=password]', process.env.STAFF_PASSWORD ?? 'mechanicdost-demo'); await page.click('button.button'); await page.waitForURL(`${CRM}/`);
  const jobs = await (await context.request.get(`${CRM}/api/admin/jobs`)).json();
  const job = (status) => `/jobs/${jobs.find((j) => j.status === status)?.id}`;
  const pages = [['dashboard', '/'], ['live-board', '/live'], ['jobs', '/jobs'], ['new-job-for-a-caller', '/jobs/new'], ['job-without-mechanic', job('no_supply')], ['job-waiting-for-approval', job('estimate_sent')], ['mechanics', '/mechanics'], ['id-review', '/documents'], ['fleets-and-drivers', '/customers'], ['leads', '/leads'], ['payments', '/money'], ['bills', '/bills'], ['reports', '/reports'], ['truck-papers', '/papers'], ['announcements', '/announcements'], ['rate-card', '/rates'], ['disputes', '/disputes'], ['user-reports', '/user-reports'], ['photo-audit', '/photos'], ['coverage', '/coverage'], ['settings', '/settings'], ['online-payments', '/money', /^Online payments/]];
  await each(pages, async ([name, path, click], i) => {
    const tab = await open(context);
    await tab.goto(CRM + path); if (click) await tab.getByRole('button', { name: click }).click(); await tab.waitForTimeout(3000);
    await tab.screenshot({ path: join(folder, `${String(i + 2).padStart(2, '0')}-${name}.png`) });
    await tab.close();
  });
}
await browser.close();
console.log(problems.length ? problems.join('\n') : `${what} ${lang}: ok`);
process.exitCode = problems.length ? 1 : 0;
