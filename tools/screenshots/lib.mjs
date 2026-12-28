import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.ttf': 'font/ttf', '.otf': 'font/otf', '.wav': 'audio/wav' };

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
    const context = await browser.newContext({ viewport: { width: 412, height: 892 }, deviceScaleFactor: 2, permissions: ['geolocation'], geolocation: { ...at, accuracy: 12 }, ignoreHTTPSErrors: true });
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
  t(hi, en) { return this.language === 'hi' ? hi : en; }
  /** The closest match for a label: exact names win over partial ones, controls over plain text. */
  async find(text, timeout = 12000) {
    const p = this.page, until = Date.now() + timeout;
    const options = [p.getByRole('button', { name: text, exact: true }), p.getByRole('tab', { name: text }), p.getByText(text, { exact: true }), p.getByLabel(text, { exact: true }), p.getByRole('button', { name: text }), p.getByLabel(text), p.getByText(text)];
    while (Date.now() < until) {
      for (const option of options) {
        for (const element of await option.all()) {
          const box = await element.boundingBox().catch(() => null);
          if (box && box.width > 0 && box.height < 700 && box.y + box.height / 2 > 0 && box.y + box.height / 2 < 892) return box;
        }
      }
      await p.waitForTimeout(150);
    }
    throw new Error(`"${text}" is not on the screen`);
  }
  async tap(text) {
    const box = await this.find(text);
    await this.page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await this.settle();
    await this.page.mouse.move(206, 2);
  }
  async type(text) { await this.page.keyboard.type(text, { delay: 30 }); await this.settle(200); }
  async scroll(dy) { await this.page.mouse.move(206, 560); await this.page.mouse.wheel(0, dy); await this.settle(500); }
  async settle(ms = 700) { await this.page.waitForTimeout(ms); }
  async shot(path) { await this.settle(600); await this.page.screenshot({ path }); }
  async signIn(phone) {
    if (this.language === 'en') await this.tap('English');
    await this.tap(this.t('आगे बढ़ें', 'Continue'));
    await this.type(phone);
    await this.tap(this.t('कोड भेजें', 'Send code'));
    await this.type('123456');
    await this.tap(this.t('लॉगिन करें', 'Log in'));
    await this.settle(1500);
  }
}
