/**
 * Makes the 30-second promo video of one app: the real screens, tapped in order, over the highway scene.
 *   SHOTS=<folder> node tools/store/video.mjs <driver|mechanic> <en|hi> [seconds to save as stills, e.g. 1,8,20]
 * Needs ffmpeg, and Python 3 with numpy for the sound.
 */
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { COPY, hidden, LOCALES } from './copy.mjs';
import { open, OUT } from './lib.mjs';

const [, , app = 'driver', lang = 'en', stills] = process.argv, FPS = 30, partner = app === 'mechanic';
/** caption, picture, seconds, where the finger taps (app units) */
const STORY = {
  driver: [['scene', null, 2.6], ['home', 'b-repair-01-home', 2.6, [200, 480]], ['safety', 'b-repair-02-safety', 2, [206, 856]], ['fault', 'b-repair-03-fault', 2.4, [112, 140]], ['search', 'b-repair-05-searching', 2.4], ['way', 'b-repair-08-mechanic-on-the-way', 3.4], ['arrived', 'b-repair-09-mechanic-arrived', 2.4], ['approve', 'b-repair-10-estimate', 3.4, [272, 856]], ['repair', 'b-repair-12-repair-in-progress', 2.4], ['bill', 'b-repair-16-send-bill-to-owner', 3.2, [206, 856]], ['end', null, 3.2]],
  mechanic: [['scene', null, 2.4], ['home', 'b-repair-01-online', 2.4, [206, 134]], ['alert', 'b-repair-02-job-alert', 3.2, [206, 800]], ['way', 'b-repair-04-on-the-way', 3, [206, 856]], ['code', 'b-repair-05-arrival-code', 2], ['check', 'b-repair-06-check-the-fault', 2.2, [206, 856]], ['estimate', 'b-repair-07-estimate', 3, [206, 856]], ['repair', 'b-repair-10-photos-and-bill', 2.4, [206, 856]], ['bill', 'b-repair-12-make-the-bill', 3.4, [206, 856]], ['done', 'b-repair-16-job-complete', 2.8], ['end', null, 3.2]],
}[app];
let at = 0;
const beats = STORY.map(([key, name, length, tap]) => { const b = { key, name, tap, from: at, to: at + length, text: COPY[app][lang].video.captions[key], hide: name && hidden(app, name, lang) }; at += length; return b; });

const stage = await open(3160 + (partner ? 2 : 0) + (lang === 'hi' ? 1 : 0)), p = await stage.page(1920, 1080);
await p.evaluate(async ({ beats, app, lang, partner }) => {
  stage.innerHTML = `<svg id="bg" width="1920" height="1080"></svg><div id="sign" class="abs"></div><div id="logo" class="abs" style="width:1920px;text-align:center"></div><div id="panel" class="app" style="width:560px;height:980px;border-radius:44px;top:50px;box-shadow:0 0 0 11px #fff,0 30px 80px #0008"></div><div id="tap" class="abs" style="width:110px;height:110px;border-radius:50%;border:9px solid #FFB31A;background:#FFB31A55"></div>`;
  for (const b of beats) if (b.name) { const m = new Image(); m.src = await screen(`/shots/${lang}/${app}/${b.name}.png`, b.hide, lang); await m.decode(); panel.append(m); b.img = m; }
  const start = (k) => beats.find((b) => b.key === k).from, total = beats.at(-1).to, end = start('end'), back = (t) => { t = clamp(t); return 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2; };
  const PW = 560, K = PW / 412;
  // Distance travelled by the land: driver rolls to a stop, mechanic rides until the truck is reached.
  const stop = partner ? start('code') : 2, speed = 620;
  const travelled = (t) => t < stop - 1.6 ? speed * t : t < stop ? speed * (stop - 1.6) + speed * ((t - stop + 1.6) - (t - stop + 1.6) ** 2 / 3.2) : speed * (stop - .8);
  window.draw = (t) => {
    const go = travelled(t), leaving = clamp(t - end - .35, 0, 9), gone = 330 * leaving ** 2 + 60 * leaving, sky = partner ? lerp(.5, 1, t / total) : lerp(0, .66, ease(t / total)), stopped = t >= stop && !leaving, hum = stopped ? 0 : Math.sin(t * 40) * .5;
    let art = '';
    if (partner) {
      const parked = t >= start('check'), busy = parked && t < start('bill');
      art += truck(470 + (travelled(stop) - go) + gone, 930, 3.4, { turn: gone / 13 * 17, blink: t < start('done') && t % .8 < .4, fixed: t >= start('done'), lights: leaving ? 1 : 0, bounce: leaving ? hum : 0 });
      art += bike(130, 985, 2, { turn: go / 43 * 57.3, bounce: hum, light: parked ? 0 : clamp(1.6 - sky * 1.6), rider: !busy });
      if (busy) art += working(560, 972, 2.1, t > start('repair') ? Math.sin(t * 9) * 9 : 0);
    } else {
      const way = start('way') + .4, came = ease((t - way) / 3), here = t >= start('arrived') - .1, busy = here && t < start('bill'), bx = lerp(-420, 40, came);
      if (t < stop) art += truck(470, 930, 3.4, { turn: go / 44 * 57.3, lights: 1, bounce: hum });
      else art += truck(470 + gone, 930, 3.4, { turn: gone / 44 * 57.3, blink: t < start('repair') && t % .8 < .4, fixed: t > start('repair') + 1.6, lights: leaving ? 1 : 0, bounce: leaving ? hum : 0 });
      if (t > stop + .3 && !leaving) art += `<g opacity="${clamp((t - stop - .3) * 4)}">${triangle(412, 978, 1.8)}</g>`;
      if (t > way) art += bike(bx, 1000, 2, { turn: bx / 43 * 57.3, light: here ? 0 : 1, rider: !busy });
      if (busy) art += working(560, 972, 2.1, t > start('repair') ? Math.sin(t * 9) * 9 : 0);
    }
    const drop = ease((t - .25) / .5) * (1 - ease((t - end + .1) / .35)), post = (x) => `<g transform="translate(0 ${lerp(900, 0, drop)})"><rect x="${x}" y="90" width="24" height="775" fill="#8FA39A"/><rect x="${x + 14}" y="90" width="10" height="775" fill="#5F736A"/></g>`;
    bg.innerHTML = land(1920, 1080, sky, { roadY: 860, scroll: go, sunX: partner ? 1835 : 1180 }) + (drop > .01 ? post(180) + post(1036) : '') + art;
    const b = beats.findLast((x) => t >= x.from), last = b.key === 'end', since = t - b.from, pop = back(since / .32);
    sign.innerHTML = board(b.text, { size: last ? 74 : 82, partner });
    const box = last ? [510, 330, 900, 270] : [110, 90, 1010, 290]; sign.firstChild.style.cssText += `;width:${box[2]}px;height:${box[3]}px`;
    sign.style.left = box[0] + 'px'; sign.style.top = box[1] + 'px';
    sign.style.transform = b.key === 'scene' ? `translateY(${lerp(-460, 0, back((t - .25) / .55))}px)` : last ? `translateY(${lerp(60, 0, ease((since - .25) / .4))}px)` : `scaleY(${lerp(.55, 1, pop)})`; sign.style.opacity = last ? clamp((since - .25) * 4) : 1;
    logo.innerHTML = last ? word(150, partner, !partner) : ''; logo.style.top = '95px'; logo.style.opacity = clamp((since - .1) * 4);
    const first = beats[1].from, slide = back((t - first + .25) / .6), out = ease((t - end) / .45), ring = b.key === 'alert' && since < 2.4 ? Math.sin(t * 62) * 5 * (t % .9 < .5 ? 1 : 0) : 0;
    const left = 1240 + lerp(760, 0, slide) + out * 760 + ring; panel.style.left = left + 'px'; panel.style.visibility = t < first - .25 || t > end + .5 ? 'hidden' : 'visible';
    const shown = last ? beats.at(-2) : b.key === 'scene' ? beats[1] : b;
    for (const x of beats) if (x.img) {
      const i = beats.indexOf(x), now = beats.indexOf(shown), enter = i === 1 ? 1 : ease((t - x.from) / .34), H = 892 * K, over = H - 980, tapY = x.tap?.[1] ?? 0, pan = ease((t - x.from - .5) / (x.to - x.from - 1.3)) * (tapY > 500 ? over : x.tap ? 0 : x.key === 'way' || x.key === 'search' ? over : 0);
      x.img.style.display = i === now || (i === now - 1 && t - shown.from < .36) ? 'block' : 'none'; x.img.style.top = -pan + 'px'; x.img.style.left = i === now ? lerp(PW, 0, enter) + 'px' : lerp(0, -160, ease((t - shown.from) / .34)) + 'px'; x.pan = pan;
    }
    const q = b.tap ? clamp((t - b.to + .75) / .6, -1, 1) : -1;
    tap.style.visibility = q > 0 && q < 1 ? 'visible' : 'hidden';
    if (q > 0) { tap.style.left = left + b.tap[0] * K - 55 + 'px'; tap.style.top = 50 + b.tap[1] * K - b.pan - 55 + 'px'; tap.style.transform = `scale(${q < .45 ? lerp(1.5, .7, q / .45) : lerp(.7, 1.35, (q - .45) / .55)})`; tap.style.opacity = q < .45 ? q / .3 : 1 - (q - .45) / .55; }
  };
}, { beats, app, lang, partner });

const dir = join(OUT, app, LOCALES[lang]); mkdirSync(dir, { recursive: true });
const frame = async (t) => { await p.evaluate((t) => window.draw(t), t); return p.screenshot({ type: 'jpeg', quality: 94 }); };
if (stills) for (const t of stills.split(',')) writeFileSync(join(dir, `still-${t}.jpg`), await frame(+t));
else {
  const base = join(dir, `promo-${app}-${lang}`), out = `${base}.mp4`;
  const enc = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', FPS, '-i', '-', '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', `${base}.silent.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] });
  for (let i = 0; i < Math.round(at * FPS); i++) if (!enc.stdin.write(await frame(i / FPS))) await once(enc.stdin, 'drain');
  enc.stdin.end(); await once(enc, 'close');
  writeFileSync(`${base}.json`, JSON.stringify({ total: at, partner, beats: beats.map(({ key, from, to, tap }) => ({ key, from, to, tap: !!tap })) }));
  execFileSync('python3', [join(import.meta.dirname, 'sound.py'), `${base}.json`, `${base}.wav`], { stdio: 'inherit' });
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', `${base}.silent.mp4`, '-i', `${base}.wav`, '-c:v', 'copy', '-af', 'loudnorm=I=-15:TP=-1.5:LRA=11', '-ar', '48000', '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', '-shortest', out]);
  for (const x of ['silent.mp4', 'json', 'wav']) rmSync(`${base}.${x}`);
  console.log('ok', out);
}
await stage.close();
