// Draws the pictures used by the demo data. They are plainly illustrations, not photos.
import { launch } from './lib.mjs';
const out = new URL('../../services/api/demo/', import.meta.url).pathname;
const wheel = (flat) => `<ellipse cx="300" cy="${flat ? 292 : 285}" rx="190" ry="${flat ? 176 : 188}" fill="#1b1f1e"/><circle cx="300" cy="275" r="118" fill="#8d9692"/><circle cx="300" cy="275" r="104" fill="#c4cbc8"/><circle cx="300" cy="275" r="42" fill="#6b7571"/>
 ${[0, 45, 90, 135, 180, 225, 270, 315].map((a) => `<circle cx="${300 + 72 * Math.cos(a * Math.PI / 180)}" cy="${275 + 72 * Math.sin(a * Math.PI / 180)}" r="11" fill="#4a5450"/>`).join('')}`;
const road = `<rect width="600" height="600" fill="#a9b8b0"/><rect y="450" width="600" height="150" fill="#59615d"/><rect y="70" width="600" height="120" fill="#c4452f"/><rect y="180" width="600" height="14" fill="#e9b44c"/>`;
const engine = (fixed) => `<rect width="600" height="600" fill="#3b4643"/><rect x="120" y="190" width="360" height="240" rx="18" fill="#7d8985"/><rect x="150" y="140" width="300" height="70" rx="12" fill="#5d6865"/>
 ${[0, 1, 2, 3, 4, 5].map((i) => `<rect x="${162 + i * 48}" y="110" width="30" height="46" rx="6" fill="#b9c1be"/>`).join('')}
 <circle cx="180" cy="390" r="70" fill="#2a3230"/><circle cx="180" cy="390" r="30" fill="#98a39f"/><path d="M60 250 Q90 330 180 320" stroke="${fixed ? '#1c7d55' : '#141817'}" stroke-width="26" fill="none"/>
 ${fixed ? '' : '<path d="M330 430q-22 46 0 62q26-16 0-62M390 440q-14 32 0 44q18-12 0-44" fill="#d9a441"/>'}`;
const face = (skin, shirt, hat) => `<rect width="600" height="600" fill="#dfeee6"/><path d="M90 600q20-190 210-190t210 190z" fill="${shirt}"/><rect x="250" y="350" width="100" height="100" fill="${skin}"/><ellipse cx="300" cy="270" rx="112" ry="136" fill="${skin}"/>
 <path d="M180 236q-2-146 120-146t120 146q-120-46-240 0z" fill="${hat}"/><circle cx="258" cy="276" r="10" fill="#241a16"/><circle cx="342" cy="276" r="10" fill="#241a16"/><path d="M236 336q64-26 128 0q-20 12-64 6t-64-6z" fill="#241a16"/><path d="M262 362q38 26 76 0" stroke="#7a3f30" stroke-width="6" fill="none"/>`;
const pictures = {
  tyre_before: road + wheel(true) + '<path d="M160 430l90-14 30 22-96 26z" fill="#0e1110"/><path d="M196 424l44 10" stroke="#e8eceb" stroke-width="5"/>',
  tyre_after: road + wheel(false), engine_before: engine(false), engine_after: engine(true),
  part: `<rect width="600" height="600" fill="#d9d2c4"/><rect x="110" y="170" width="380" height="260" rx="16" fill="#0B7A4B"/><rect x="110" y="170" width="380" height="70" rx="16" fill="#FFB31A"/><text x="300" y="350" font-size="54" font-family="Hind" font-weight="700" text-anchor="middle" fill="#fff">SPARE PART</text>`,
  part_bill: `<rect width="600" height="600" fill="#6d5b48"/><g transform="rotate(-4 300 300)"><rect x="110" y="50" width="380" height="510" fill="#fdfcf7"/><text x="300" y="110" font-size="32" font-weight="700" font-family="Hind" text-anchor="middle">DEMO AUTO PARTS</text><path d="M140 135h320M140 400h320" stroke="#333" stroke-width="3"/>
   ${[175, 220, 265, 310, 355].map((y, i) => `<path d="M145 ${y}h${150 + (i * 37) % 60}M390 ${y}h65" stroke="#8a8a86" stroke-width="9"/>`).join('')}<text x="145" y="450" font-size="30" font-weight="700" font-family="Hind">TOTAL</text><path d="M370 440h85" stroke="#222" stroke-width="14"/><text x="300" y="520" font-size="22" font-family="Hind" text-anchor="middle" fill="#777">SAMPLE BILL</text></g>`,
  kyc: `<rect width="600" height="600" fill="#4a5753"/><rect x="50" y="140" width="500" height="320" rx="22" fill="#eaf3fb"/><rect x="50" y="140" width="500" height="64" rx="22" fill="#2F6FD0"/><text x="300" y="184" font-size="30" font-family="Hind" font-weight="700" fill="#fff" text-anchor="middle">SAMPLE ID CARD</text><rect x="80" y="235" width="130" height="165" fill="#bcd0c6"/><circle cx="145" cy="295" r="34" fill="#8a5a3c"/><path d="M90 400q10-62 55-62t55 62z" fill="#3a5a80"/>${[260, 305, 350, 392].map((y, i) => `<path d="M240 ${y}h${270 - i * 40}" stroke="#8fa3b5" stroke-width="13"/>`).join('')}`,
  face0: face('#a86f4c', '#0B7A4B', '#e9e4d8'), face1: face('#8d5a3b', '#c4672b', '#2b2320'), face2: face('#b57b56', '#2F6FD0', '#1e1a18'), face3: face('#9b6443', '#5b6b64', '#d9822b'), face4: face('#7d4e33', '#8a2f2a', '#2b2320'),
};
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 600, height: 600 } });
for (const [name, body] of Object.entries(pictures)) {
  await page.setContent(`<style>body{margin:0}</style><svg width="600" height="600" viewBox="0 0 600 600">${body}</svg>`);
  await page.screenshot({ path: `${out}${name}.jpg`, type: 'jpeg', quality: 82 });
}
await browser.close();
