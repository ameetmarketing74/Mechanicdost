/** Checks the finished listings against Google Play's limits. `node tools/store/check.mjs` */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { COPY, LOCALES } from './copy.mjs';
import { OUT } from './lib.mjs';
const bad = []; const need = (ok, what) => { if (!ok) bad.push(what); };
const png = (f) => { const b = readFileSync(f); return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), alpha: b[25] === 4 || b[25] === 6, bytes: statSync(f).size }; };
const CLAIMS = /(#\s?1|\bbest\b|\btop\b|\bfree\b(?! right| near)|\bnew\b|download|install|discount|sale\b|million|मुफ्त|फ्री|सबसे|नंबर 1|डाउनलोड)/i;
for (const app of ['driver', 'mechanic']) for (const lang of ['en', 'hi']) {
  const c = COPY[app][lang], id = `${app}/${LOCALES[lang]}`, dir = join(OUT, id), n = (s) => [...s].length;
  need(n(c.title) <= 30, `${id} title ${n(c.title)}`); need(n(c.short) <= 80, `${id} short ${n(c.short)}`); need(n(c.full) <= 4000, `${id} full ${n(c.full)}`); need(c.video.title.length <= 100, `${id} video title`);
  need(!/[₹]\s?\d/.test(JSON.stringify(c)), `${id} has a price`); need(!/\p{Extended_Pictographic}/u.test(c.title + c.short), `${id} emoji`);
  for (const t of [c.title, c.short, c.feature, ...c.shots.map((s) => s[1])]) need(!CLAIMS.test(t), `${id} claim: ${t}`);
  need(c.shots.length === 8 && c.alt.length === 8, `${id} count`); c.alt.forEach((a) => need(n(a) <= 140, `${id} alt ${a}`));
  const icon = png(join(dir, 'images/icon.png')), f = png(join(dir, 'images/featureGraphic.png')), y = png(join(dir, 'youtube-thumbnail.png'));
  need(icon.w === 512 && icon.h === 512 && icon.bytes < 1048576, `${id} icon`); need(f.w === 1024 && f.h === 500 && !f.alpha && f.bytes < 15e6, `${id} feature graphic`); need(y.w === 1280 && y.bytes < 2e6, `${id} thumbnail`);
  for (let i = 1; i <= 8; i++) { const s = png(join(dir, `images/phoneScreenshots/${i}.png`)); need(s.w === 1080 && s.h === 1920 && !s.alpha && s.bytes < 8e6, `${id} screenshot ${i}`); }
  console.log(id, `title ${n(c.title)}/30, short ${n(c.short)}/80, full ${n(c.full)}/4000, video ${existsSync(join(dir, `promo-${app}-${lang}.mp4`)) ? 'yes' : 'not made'}`);
}
if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
console.log('All limits kept.');
