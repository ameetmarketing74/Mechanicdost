/**
 * Makes the store text, icons, feature graphics and phone screenshots for both apps.
 *   SHOTS=<folder made by tools/screenshots/apps.mjs> node tools/store/render.mjs
 */
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { COPY, hidden, LOCALES } from './copy.mjs';
import { open, OUT, ROOT } from './lib.mjs';

const stage = await open(3151);
const p = await stage.page(1080, 1920);
for (const app of ['driver', 'mechanic']) for (const lang of ['en', 'hi']) {
  const c = COPY[app][lang], dir = join(OUT, app, LOCALES[lang]), images = join(dir, 'images'), partner = app === 'mechanic';
  rmSync(images, { recursive: true, force: true }); mkdirSync(join(images, 'phoneScreenshots'), { recursive: true });
  writeFileSync(join(dir, 'title.txt'), c.title); writeFileSync(join(dir, 'short_description.txt'), c.short); writeFileSync(join(dir, 'full_description.txt'), c.full);
  writeFileSync(join(dir, 'alt_text.txt'), c.alt.map((a, i) => `${i + 1}. ${a}`).join('\n'));
  copyFileSync(join(ROOT, 'apps', app, 'store-icon-512.png'), join(images, 'icon.png'));

  await p.setViewportSize({ width: 1080, height: 1920 }); await p.addStyleTag({ content: '#stage{width:1080px;height:1920px}' });
  for (const [i, [name, caption, ring]] of c.shots.entries()) {
    await p.evaluate(async ({ i, src, caption, hide, lang, partner, ring }) => {
      const W = 1080, H = 1920, n = 8, t = i / (n - 1), sky = partner ? lerp(.5, 1, t) : lerp(0, .62, t), pic = await screen(src, hide, lang);
      // Everything behind the app is one long road, so the row of pictures reads as one journey.
      const wide = W * n, road = H * .915, x = -i * W;
      const trucks = partner ? [bike(1.02 * W - 160, road + 62, 2.1, { light: .6 }), truck(3 * W - 260, road + 40, 3), bike(5 * W - 150, road + 62, 2.1, {}), truck(7 * W - 260, road + 40, 3)] : [truck(W - 265, road + 40, 3, { blink: 1 }), bike(3 * W - 150, road + 62, 2.1, { light: 1 }), truck(5 * W - 265, road + 40, 3, { lights: 1 }), truck(7 * W - 265, road + 40, 3, {})];
      const post = (cx) => `<rect x="${cx - 13}" y="120" width="26" height="${road - 120}" fill="#8FA39A"/><rect x="${cx + 3}" y="120" width="10" height="${road - 120}" fill="#5F736A"/><rect x="${cx - 26}" y="${road - 14}" width="52" height="20" rx="4" fill="#4D5F57"/>`;
      stage.innerHTML = `<svg width="${W}" height="${H}">${land(W, H, sky, { roadY: road, scroll: i * W, sunX: 962 })}<g transform="translate(${x} 0)">${trucks.join('')}</g>${post(66)}${post(W - 66)}</svg>
        ${board(caption, { size: 78, partner, style: 'position:absolute;left:36px;right:36px;top:40px;height:300px' })}
        <div class="app" style="left:197px;top:386px;width:686px;height:1485px;border-radius:50px;box-shadow:0 0 0 12px #fff,0 30px 70px #0007"><img src="${pic}"></div>
        ${ring ? `<div class="abs" style="left:${197 + ring[0] * 686 / 412}px;top:${386 + ring[1] * 686 / 412}px;width:${ring[2] * 686 / 412}px;height:${ring[3] * 686 / 412}px;border:9px solid ${C.marigold};border-radius:34px;box-shadow:0 0 0 5px #0B7A4B55"></div>` : ''}`;
      await Promise.all([...document.images].map((m) => m.decode()));
    }, { i, src: `/shots/${lang}/${app}/${name}.png`, caption, hide: hidden(app, name, lang), lang, partner, ring });
    await p.screenshot({ path: join(images, 'phoneScreenshots', `${i + 1}.png`) });
  }

  // Google Play puts a play button in the middle of the feature graphic, so the words stay left and the truck right.
  const poster = async (W, H, file) => {
    await p.setViewportSize({ width: W, height: H }); await p.addStyleTag({ content: `#stage{width:${W}px;height:${H}px}` });
    await p.evaluate(({ W, H, text, partner }) => {
      const k = H / 500, wide = W / H > 1.9, road = H * .83, art = partner ? `${truck(W - (wide ? 392 : 340) * k, road + 8 * k, (wide ? 2.1 : 1.85) * k, { blink: 1, fixed: false })}${bike(W - (wide ? 660 : 590) * k, road + 56 * k, 1.35 * k, { })}` : `${truck(W - (wide ? 460 : 372) * k, road + 28 * k, (wide ? 2.5 : 2) * k, { blink: 1, fixed: false })}${triangle(W - (wide ? 510 : 420) * k, road + 42 * k, 1.5 * k)}`;
      stage.innerHTML = `<svg width="${W}" height="${H}">${land(W, H, partner ? .62 : .08, { roadY: road, scroll: 260, sunX: W * .9 })}${art}</svg>
        <div style="position:absolute;left:${48 * k}px;top:${44 * k}px">${word(50 * k, partner, !partner)}</div>
        ${board(text, { size: 41 * k, partner, style: `position:absolute;left:${48 * k}px;top:${132 * k}px;width:${470 * k}px;height:${150 * k}px` })}`;
    }, { W, H, text: c.feature, partner });
    await p.screenshot({ path: file });
  };
  await poster(1024, 500, join(images, 'featureGraphic.png'));
  await poster(1280, 720, join(dir, 'youtube-thumbnail.png'));
  writeFileSync(join(dir, 'youtube.txt'), `TITLE\n${c.video.title}\n\nDESCRIPTION\n${c.video.description}\n`);
  console.log('ok', app, lang);
}
await stage.close();
