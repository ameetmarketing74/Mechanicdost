import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { globSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ttf': 'font/ttf', '.otf': 'font/otf', '.wav': 'audio/wav' };

export const ROOT = join(import.meta.dirname, '../..');

/** English label to its Hindi versions, read from the apps themselves so scripts never go out of date. */
const hindi = {};
for (const file of globSync(['apps/*/lib/**/*.dart', 'packages/md_core/lib/**/*.dart'], { cwd: ROOT })) {
  for (const [, , hi, , en] of readFileSync(join(ROOT, file), 'utf8').matchAll(/tr\((['"])(.*?)\1,\s*(['"])(.*?)\3\)/g)) (hindi[en] ??= new Set()).add(hi);
}

/** Serves a finished Flutter web build on localhost. */
export function serve(dir, port) {
  const server = createServer(async (req, res) => {
    const path = new URL(req.url, 'http://x').pathname;
    try {
      const body = await readFile(join(dir, path === '/' ? 'index.html' : path));
      res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'text/html' }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  return new Promise((resolve) => server.listen(port, () => resolve(server)));
}

export async function launch() {
  const proxy = process.env.HTTPS_PROXY;
  return chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'], ...(proxy && { proxy: { server: proxy, bypass: 'localhost,127.0.0.1' } }) });
}

/** A phone running one of the apps, driven through its accessibility labels. */
export class Phone {
  static async open(browser, url, { language = 'en', at = { latitude: 28.095, longitude: 76.63 } } = {}) {
    const context = await browser.newContext({ timezoneId: 'Asia/Kolkata', viewport: { width: 412, height: 892 }, deviceScaleFactor: 2, permissions: ['geolocation'], geolocation: { ...at, accuracy: 12 }, ignoreHTTPSErrors: true });
    const phone = new Phone();
    phone.page = await context.newPage();
    phone.errors = [];
    phone.page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) phone.errors.push(m.text()); });
    phone.page.on('pageerror', (e) => phone.errors.push(String(e)));
    phone.language = language;
    await phone.page.goto(url);
    await phone.page.waitForSelector('flt-semantics-placeholder', { state: 'attached', timeout: 30000 });
    await phone.page.evaluate(() => document.querySelector('flt-semantics-placeholder').click());
    return phone;
  }
  /** The label as shown in this phone's language. */
  names(en) { return en instanceof RegExp ? [en] : this.language === 'hi' && hindi[en] ? [...hindi[en]] : [en]; }
  /** Finds a control by its English label. Exact names win over partial ones, controls over plain text. */
  async find(label, { near, timeout = 12000 } = {}) {
    const p = this.page, until = Date.now() + timeout;
    const anchor = near && await this.find(near, { timeout });
    const kinds = (text) => [p.getByRole('button', { name: text, exact: true }), p.getByRole('tab', { name: text }), p.getByText(text, { exact: true }), p.getByLabel(text, { exact: true }), p.getByRole('button', { name: text }), p.getByLabel(text), p.getByText(text)];
    const options = this.names(label).map(kinds);
    while (Date.now() < until) {
      for (let k = 0; k < 7; k++) {
        const boxes = [];
        for (const option of options) for (const element of await option[k].all()) {
          const box = await element.boundingBox().catch(() => null);
          if (box && box.width > 0 && box.height < 700 && box.y + box.height / 2 > 0 && box.y + box.height / 2 < 892) boxes.push(box);
        }
        if (anchor) boxes.sort((a, b) => Math.abs(a.y - anchor.y) - Math.abs(b.y - anchor.y));
        if (boxes.length) return boxes[0];
      }
      await p.waitForTimeout(150);
    }
    throw new Error(`"${label}" is not on the screen`);
  }
  async has(label, timeout = 1500) { return this.find(label, { timeout }).then(() => true, () => false); }
  async tap(label, options) {
    const box = await this.find(label, options);
    await this.page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await this.settle();
    await this.page.mouse.move(206, 2);
  }
  async type(text) { await this.page.keyboard.type(text, { delay: 30 }); await this.settle(200); }
  /** Taps a photo button and hands it a picture, as the camera would. */
  async photo(label, file, options) {
    const chooser = this.page.waitForEvent('filechooser', { timeout: 12000 });
    chooser.catch(() => {});
    await this.tap(label, options);
    if (await this.has('Gallery', 1200)) await this.tap('Gallery');
    await (await chooser).setFiles(file);
    await this.settle(1800);
  }
  async scroll(dy) { await this.page.mouse.move(206, 560); await this.page.mouse.wheel(0, dy); await this.settle(500); }
  async settle(ms = 700) { await this.page.waitForTimeout(ms); }
  async back() { await this.page.mouse.click(26, 32); await this.settle(); await this.page.mouse.move(206, 2); }
  async shot(path) { await this.settle(600); await this.page.screenshot({ path }); }
  async signIn(phone, shot = async () => {}) {
    await shot('language');
    if (this.language === 'en') await this.tap('English');
    await this.tap('Continue');
    await shot('sign-in');
    await this.tap('Continue with Google');
    await this.type(`${phone}@example.com`);
    await this.tap('Log in');
    await this.settle(1500);
    // Only someone new is asked for a number.
    if (await this.has('Your mobile number', 1000)) { await this.type(phone); await shot('mobile-number'); await this.tap('Continue'); await this.settle(1500); }
  }
}
