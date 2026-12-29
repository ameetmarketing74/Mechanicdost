import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { createRequire } from 'node:module';
export const ROOT = resolve(import.meta.dirname, '../..');
export const SHOTS = resolve(process.env.SHOTS ?? join(ROOT, 'screenshots'));
export const OUT = resolve(process.env.OUT ?? join(ROOT, 'store'));
export const { chromium } = createRequire(import.meta.url)('playwright');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.ttf': 'font/ttf' };

/** Serves the drawings and the app pictures to the browser. */
export async function open(port) {
  const server = createServer(async (q, r) => {
    const path = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname));
    try { const body = await readFile(path.startsWith('/shots/') ? join(SHOTS, path.slice(7)) : join(ROOT, path)); r.setHeader('content-type', TYPES[extname(path)] ?? 'application/octet-stream'); r.end(body); } catch { r.statusCode = 404; r.end(); }
  }).listen(port, '127.0.0.1');
  const browser = await chromium.launch();
  const page = async (width, height, deviceScaleFactor = 1) => {
    const p = await browser.newPage({ viewport: { width, height }, deviceScaleFactor });
    p.on('pageerror', (e) => { console.error(e); process.exitCode = 1; });
    await p.goto(`http://127.0.0.1:${port}/tools/store/stage.html`);
    await p.evaluate(() => Promise.all([500, 600, 700].flatMap((w) => [document.fonts.load(`${w} 40px Hind`, 'A'), document.fonts.load(`${w} 40px Hind`, 'अ')])));
    await p.addStyleTag({ content: `#stage{width:${width}px;height:${height}px}` });
    return p;
  };
  return { page, close: async () => { await browser.close(); server.close(); } };
}
