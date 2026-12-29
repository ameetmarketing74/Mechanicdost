/* Drawings shared by the store pictures and the videos. Same truck, logo and colours as the apps. Runs in the browser. */
const C = { green: '#0B7A4B', dark: '#07573A', marigold: '#FFB31A', red: '#D92D20', ink: '#12211B', road: '#1C2B25', steel: '#B9C6C0' };
const lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => '#' + [1, 3, 5].map((i) => Math.round(lerp(parseInt(a.slice(i, i + 2), 16), parseInt(b.slice(i, i + 2), 16), t)).toString(16).padStart(2, '0')).join('');
/** Colour along night (0), dawn (.5), day (1). */
const along = (stops, p) => p <= .5 ? mix(stops[0], stops[1], p * 2) : mix(stops[1], stops[2], p * 2 - 1);
const palette = (p) => ({
  top: along(['#04261b', '#1f7d6c', '#7ccbb9'], p), low: along(['#0a6446', '#ffcf7d', '#fff3cf'], p),
  far: along(['#07503a', '#3f927b', '#8cc9ae'], p), near: along(['#053b29', '#176a50', '#4fa583'], p), ground: along(['#04301f', '#0c5a3e', '#2f8d63'], p),
  road: along(['#16231e', '#22342d', '#3a4d45'], p), sun: along(['#FFE9B8', '#FFF1C4', '#FFC94A'], p),
});

function logoMark(x, y, h, light = true) {
  return `<g transform="translate(${x} ${y}) scale(${h / 50})"><path d="M20 49C14 40 2 32 2 19a18 18 0 0 1 36 0c0 13-12 21-18 30z" fill="${light ? '#fff' : C.green}"/><path d="M31.5 19l-5.75 9.96h-11.5L8.5 19l5.75-9.96h11.5z" fill="${light ? C.green : '#fff'}"/><circle cx="20" cy="19" r="5.2" fill="${C.marigold}"/></g>`;
}

/** The decorated truck. Origin is the ground under its back end; it is 176 units long. */
function truck(x, ground, s, { turn = 0, lights = 0, blink = 0, bounce = 0, fixed = true } = {}) {
  const wheel = (cx, flat) => `<g transform="translate(${cx} ${flat ? 143.5 : 142})"><circle r="13" fill="#121B17"/><circle r="6.4" fill="${C.steel}"/><g transform="rotate(${turn})">${[0, 72, 144, 216, 288].map((a) => `<circle cx="${4.4 * Math.cos(a / 57.3)}" cy="${4.4 * Math.sin(a / 57.3)}" r=".9" fill="#55665e"/>`).join('')}</g><circle r="2.2" fill="${C.green}"/></g>${flat ? `<path d="M${cx - 13} 155q13-5 26 0z" fill="#121B17"/>` : ''}`;
  return `<g transform="translate(${x} ${ground}) scale(${s}) translate(0 -155)">
    <ellipse cx="90" cy="155" rx="100" ry="4.5" fill="#000" opacity=".28"/>
    ${lights ? `<path d="M172 117L330 96V156L172 122z" fill="#FFF3BF" opacity="${.3 * lights}"/>` : ''}
    <g transform="translate(0 ${bounce})">
    <rect y="66" width="118" height="68" rx="4" fill="#F07B24"/><path d="M0 112h118v18q0 4-4 4H4q-4 0-4-4z" fill="#C95E12" opacity=".35"/><path d="M0 74h118v5H0zM0 118h118v5H0z" fill="${C.marigold}"/>
    ${[0, 1, 2, 3].map((i) => `<path d="M${17 + i * 28} 82l12.5 14.5L${17 + i * 28} 111 ${4.5 + i * 28} 96.5z" fill="#fff" opacity=".9"/><path d="M${17 + i * 28} 85l10 11.5-10 11.5-10-11.5z" fill="${i % 2 ? '#2F6FD0' : C.green}"/><circle cx="${17 + i * 28}" cy="96.5" r="4.2" fill="${C.marigold}"/><circle cx="${17 + i * 28}" cy="96.5" r="1.8" fill="#fff"/>`).join('')}
    ${Array.from({ length: 15 }, (_, i) => `<circle cx="${4 + i * 7.85}" cy="70.2" r="1.3" fill="#fff"/><path d="M${1 + i * 7.85} 126h5l-2.5 5z" fill="#fff" opacity=".85"/>`).join('')}
    <path d="M122 134V78q0-6 6-6h28q6 0 8 6l8 26v30z" fill="#E5402E"/><path d="M122 116h50v18h-50z" fill="#A92A1C" opacity=".45"/><path d="M136 100V80h19l8 20z" fill="#BFE3F2"/><path d="M141 100l8-20h5l-8 20z" fill="#fff" opacity=".5"/><path d="M126 106h45l1 4h-46z" fill="${C.marigold}"/>
    <rect x="122" y="60" width="44" height="11" rx="3" fill="${C.marigold}"/>${[0, 1, 2, 3].map((i) => `<circle cx="${129 + i * 10}" cy="65.5" r="2.4" fill="${i % 2 ? C.green : '#D92D20'}"/>`).join('')}
    <rect x="166" y="114" width="7" height="8" rx="2" fill="${lights ? '#FFF9DC' : '#FFF0B8'}"/><rect x="-2" y="124" width="4" height="7" rx="1" fill="#D92D20"/><path d="M0 132h174v6H0z" fill="#26352F"/>
    ${blink ? `<circle cx="169" cy="110" r="3" fill="#FF9D00"/><circle cx="169" cy="110" r="11" fill="#FF9D00" opacity=".32"/><circle cx="0" cy="121" r="3" fill="#FF9D00"/><circle cx="0" cy="121" r="11" fill="#FF9D00" opacity=".32"/>` : ''}</g>
    ${wheel(22)}${wheel(48, !fixed)}${wheel(148)}</g>`;
}

const triangle = (x, ground, s) => `<g transform="translate(${x} ${ground}) scale(${s})"><path d="M-17 0h34" stroke="#26352F" stroke-width="4" stroke-linecap="round"/><path d="M-15-4L0-31 15-4z" fill="#fff" fill-opacity=".12" stroke="#E5372A" stroke-width="6.5" stroke-linejoin="round"/></g>`;

/** Upper body used on the bike and beside the truck. */
const person = (arm) => `<path d="M-13 0q-3-34 6-42h15q12 6 11 42z" fill="${C.green}"/><path d="M-9-24h28v6h-28z" fill="${C.marigold}"/><path d="M-3-42h6V0h-6z" fill="${C.marigold}" opacity=".9"/>${arm}<rect x="1" y="-50" width="8" height="10" fill="#8A5636"/><circle cx="6" cy="-57" r="11" fill="#9C6442"/>`;

/** Mechanic on a motorcycle with a tool box, riding right. 190 units long, origin at the ground under the back wheel. */
function bike(x, ground, s, { turn = 0, bounce = 0, light = 0, rider = true } = {}) {
  const wheel = (cx) => `<g transform="translate(${cx} -25)"><circle r="21.5" fill="none" stroke="#121B17" stroke-width="7"/><circle r="17" fill="none" stroke="${C.steel}" stroke-width="2"/><g transform="rotate(${turn})" stroke="${C.steel}" stroke-width="1.4">${[0, 45, 90, 135].map((a) => `<path d="M-17 0H17" transform="rotate(${a})"/>`).join('')}</g><circle r="5" fill="#26352F"/></g>`;
  return `<g transform="translate(${x} ${ground}) scale(${s})"><ellipse cx="62" cy="0" rx="88" ry="4" fill="#000" opacity=".25"/>
    ${light ? `<path d="M124-66L250-92V-6z" fill="#FFF3BF" opacity="${.28 * light}"/>` : ''}
    ${wheel(0)}${wheel(124)}<g transform="translate(0 ${bounce})">
    <path d="M0-25L42-30 60-24 84-32" stroke="#26352F" stroke-width="6" fill="none" stroke-linecap="round"/><path d="M124-25L108-74" stroke="${C.steel}" stroke-width="6" stroke-linecap="round"/><path d="M100-80h14" stroke="#121B17" stroke-width="5" stroke-linecap="round"/>
    <rect x="44" y="-46" width="32" height="24" rx="6" fill="#5B6B64"/><path d="M47-40h26M47-34h26M47-28h26" stroke="#26352F" stroke-width="2"/><path d="M48-24H-10" stroke="${C.steel}" stroke-width="5" stroke-linecap="round"/>
    <path d="M56-60q8-16 30-14 16 2 20 14l-8 12H62z" fill="#D92D20"/><path d="M64-62q8-8 24-7" stroke="#fff" stroke-width="3" fill="none" opacity=".6"/><path d="M4-58q28-8 56 0l-3 9H12z" fill="#121B17"/><path d="M-18-46q14-14 32-8" stroke="#D92D20" stroke-width="6" fill="none"/>
    <circle cx="116" cy="-66" r="8" fill="#FFF3BF" stroke="#26352F" stroke-width="3"/>
    <rect x="-24" y="-92" width="40" height="34" rx="5" fill="${C.marigold}"/><rect x="-24" y="-79" width="40" height="4" fill="#C98200"/><path d="M-13-92v-5h18v5" stroke="#26352F" stroke-width="3" fill="none"/>${logoMark(-11.5, -75, 15, false)}
    ${rider ? `<g transform="translate(38 -58) rotate(10)">${person('')}<path d="M-5-68a13 13 0 0 1 25 5q0 5-3 9l-22-1q-3-6 0-13z" fill="#fff"/><path d="M8-65h12q1 5-2 9H9z" fill="#26352F"/><path d="M6-36L26-16 58-32" stroke="${C.dark}" stroke-width="9.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/><circle cx="60" cy="-33" r="5" fill="#9C6442"/></g><path d="M42-58L74-50 66-22" stroke="#24405F" stroke-width="13" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="M62-18h16" stroke="#121B17" stroke-width="8" stroke-linecap="round"/>` : ''}</g></g>`;
}

/** Mechanic working at the wheel, facing right. */
const working = (x, ground, s, swing = 0) => `<g transform="translate(${x} ${ground}) scale(${s})"><ellipse cx="6" cy="0" rx="42" ry="4" fill="#000" opacity=".25"/><path d="M-6-34L-24-8-34-4" stroke="#24405F" stroke-width="13" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M0-34L24-32 22-6" stroke="#2D4F75" stroke-width="13" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M18-4h16" stroke="#121B17" stroke-width="8" stroke-linecap="round"/>
  <g transform="translate(-4 -32) rotate(14)">${person('')}<path d="M-6-60a12.5 12.5 0 0 1 24-1l6 2-1 3z" fill="${C.marigold}"/><g transform="rotate(${swing} 8 -34)"><path d="M8-34L26-18 44-24" stroke="${C.dark}" stroke-width="9.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M44-24L66-34" stroke="#D5DEDA" stroke-width="5" stroke-linecap="round"/><circle cx="68" cy="-35" r="5" fill="none" stroke="#D5DEDA" stroke-width="4"/></g></g></g>`;

/** Sky, hills and road. `scroll` moves the land for parallax. */
function land(w, h, p, { roadY = h * .8, scroll = 0, sunX = w * .82, id = 'a' } = {}) {
  const c = palette(p), night = clamp(1 - p * 2.4), hill = (seed, base, amp, step, off) => {
    let d = `M-10 ${h}`; const first = Math.floor(off / step) - 1;
    for (let i = first; i <= first + Math.ceil(w / step) + 3; i++) { const x = i * step - off, y = base - amp * (.5 + .5 * Math.sin(i * seed)); d += i === first ? `L${x} ${y}` : `S${x - step * .5} ${y} ${x} ${y}`; }
    return d + `V${h}H-10z`;
  };
  const dash = 190, off = ((scroll % dash) + dash) % dash;
  return `<defs><linearGradient id="s${id}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${c.top}"/><stop offset=".78" stop-color="${c.low}"/></linearGradient></defs>
    <rect width="${w}" height="${h}" fill="url(#s${id})"/>
    ${night > 0 ? Array.from({ length: Math.round(w / 22) }, (_, i) => `<circle cx="${(i * 173.7) % w}" cy="${(i * 97.3) % (h * .52)}" r="${1 + (i * 7 % 5) / 3}" fill="#fff" opacity="${(.25 + (i % 4) * .15) * night}"/>`).join('') : ''}
    <circle cx="${sunX}" cy="${lerp(h * .17, h * .5, Math.sin(p * Math.PI))}" r="${h * .062}" fill="${c.sun}"/><circle cx="${sunX}" cy="${lerp(h * .17, h * .5, Math.sin(p * Math.PI))}" r="${h * .11}" fill="${c.sun}" opacity=".16"/>
    <path d="${hill(1.7, roadY - h * .06, h * .17, 340, scroll * .12)}" fill="${c.far}"/><path d="${hill(2.3, roadY - h * .02, h * .1, 230, scroll * .3)}" fill="${c.near}"/><rect y="${roadY - h * .022}" width="${w}" height="${h}" fill="${c.ground}"/>
    <rect y="${roadY}" width="${w}" height="${h}" fill="${c.road}"/><rect y="${roadY}" width="${w}" height="${h * .008}" fill="#fff" opacity=".55"/>
    ${Array.from({ length: Math.ceil(w / dash) + 2 }, (_, i) => `<rect x="${i * dash - off}" y="${roadY + (h - roadY) * .66}" width="104" height="${h * .011}" rx="4" fill="#fff" opacity=".8"/>`).join('')}`;
}

/** Text on an Indian highway sign board. */
const board = (text, { size, partner = false, style = '' }) => `<div class="board ${partner ? 'partner' : ''}" style="font-size:${size}px;${style}"><div>${text.replaceAll('\n', '<br>')}</div></div>`;
const word = (h, partner, light = true) => `<div class="word" style="font-size:${h}px;color:${light ? '#fff' : C.ink}"><svg width="${h}" height="${h * 1.25}" viewBox="0 0 40 50">${logoMark(0, 0, 50, light)}</svg><span>Mechanic<b style="color:${light ? C.marigold : C.green}">Dost</b>${partner ? '<i>Partner</i>' : ''}</span></div>`;

/** Replaces demo amounts with plain bars. Finds the text inside each box, so small layout moves do not matter. */
async function screen(src, boxes = [], lang = 'en') {
  const img = new Image(); img.src = src; await img.decode();
  const cv = document.createElement('canvas'), k = img.width / 412; cv.width = img.width; cv.height = img.height;
  const g = cv.getContext('2d'); g.drawImage(img, 0, 0);
  for (const [bx, by, bw, bh, rule] of boxes) {
    const x = Math.round(bx * k), y = Math.round(by * k), w = Math.round(bw * k), h = Math.round(bh * k), kind = rule[lang] ?? rule;
    const d = g.getImageData(x, y, w, h).data, bg = [d[0], d[1], d[2]], cols = Array(w).fill(false); let top = h, bottom = 0, ink = [0, 0, 0], far = 0;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const o = (j * w + i) * 4, diff = Math.abs(d[o] - bg[0]) + Math.abs(d[o + 1] - bg[1]) + Math.abs(d[o + 2] - bg[2]); if (diff > 90) { cols[i] = true; top = Math.min(top, j); bottom = Math.max(bottom, j); if (diff > far) { far = diff; ink = [d[o], d[o + 1], d[o + 2]]; } } }
    const left = cols.indexOf(true), right = cols.lastIndexOf(true); if (left < 0) throw new Error(`Nothing to hide at ${[bx, by]} in ${src}`);
    if (kind === 'bar') {
      g.fillStyle = `rgb(${bg})`; g.fillRect(x, y, w, h); g.fillStyle = `rgba(${ink},.17)`; g.beginPath();
      const ph = Math.min(bottom - top + 1, 15 * k); g.roundRect(x + left, y + (top + bottom) / 2 - ph / 2, right - left + 1, ph, ph / 2); g.fill();
    } else {
      let gaps = [], s = -1; for (let i = left; i <= right; i++) { if (!cols[i]) { if (s < 0) s = i; } else if (s >= 0) { gaps.push([i - s, s, i]); s = -1; } }
      const [, a, b] = gaps.sort((m, n) => n[0] - m[0])[0], [from, to] = kind === 'first' ? [left, a] : [b, right + 1];
      const keep = g.getImageData(x + from, y, to - from, h); g.fillStyle = `rgb(${bg})`; g.fillRect(x, y, w, h); g.putImageData(keep, Math.round(x + (left + right) / 2 - (to - from) / 2), y);
    }
  }
  return cv.toDataURL('image/png');
}
