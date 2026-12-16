// Draws every card (light + dark) into profile/cards/ and writes README.md
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import * as simpleIcons from 'simple-icons';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, '..');
const OUT = path.join(DIR, 'cards');
const cfg = JSON.parse(fs.readFileSync(path.join(DIR, 'config.json'), 'utf8'));
fs.mkdirSync(OUT, { recursive: true });

const LOOP = 12; // seconds per build → hold → clear cycle
const FONT = "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace";
const MODES = ['light', 'dark'];

/* ---------- helpers ---------- */
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const r2 = n => Math.round(n * 100) / 100;
const d = s => ` style="animation-delay:${r2(s)}s"`;
const fmt = n => (n >= 1e4 ? `${Math.round(n / 1e3)}k` : n >= 1e3 ? `${(n / 1e3).toFixed(1).replace(/\.0$/, '')}k` : String(n));
const hex2rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const rgb2hex = a => '#' + a.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
const mix = (a, b, t) => { const x = hex2rgb(a), y = hex2rgb(b); return rgb2hex(x.map((v, i) => v + (y[i] - v) * t)); };
function ramp(stops, n) {
  return Array.from({ length: n }, (_, i) => {
    const p = n === 1 ? stops.length - 1 : (i / (n - 1)) * (stops.length - 1);
    const k = Math.min(Math.floor(p), stops.length - 2);
    return mix(stops[k], stops[k + 1], p - k);
  });
}
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function wrap(s, n) {
  const lines = []; let cur = '';
  for (const w of s.split(/\s+/)) {
    if ((cur + ' ' + w).trim().length > n) { if (cur) lines.push(cur); cur = w; }
    else cur = (cur + ' ' + w).trim();
  }
  if (cur) lines.push(cur);
  return lines;
}
const fmtDate = s => new Date(s + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const theme = mode => { const c = cfg.theme[mode]; return { mode, ...c, accent: c.squares[4] }; };
const title = (t, x, y, main, sub) =>
  `<text x="${x}" y="${y}" font-size="20" font-weight="700" fill="${t.text}" xml:space="preserve">${esc(main)}  <tspan font-size="14" font-weight="400" fill="${t.sub}">${esc(sub)}</tspan></text>`;

function card(W, H, t, body, sample = false) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${FONT}">
<style>
.a{transform-box:fill-box;transform-origin:center;animation-duration:${LOOP}s;animation-iteration-count:infinite;animation-fill-mode:both;animation-timing-function:cubic-bezier(.2,.7,.2,1)}
.a.sweep{transform-box:view-box;animation-timing-function:ease-in-out}
.pop{animation-name:pop}.drop{animation-name:drop}.flip{animation-name:flip}.fade{animation-name:fade}.show{animation-name:show}.draw{animation-name:draw}.sweep{animation-name:sweep}
@keyframes pop{0%{opacity:0;transform:scale(.2)}5%{opacity:1;transform:scale(1.12)}8%,86%{opacity:1;transform:scale(1)}94%,100%{opacity:0;transform:scale(.2)}}
@keyframes drop{0%{opacity:0;transform:translateY(-60px)}6%,86%{opacity:1;transform:translateY(0)}94%,100%{opacity:0;transform:translateY(0)}}
@keyframes flip{0%{opacity:0;transform:scaleX(0)}6%,86%{opacity:1;transform:scaleX(1)}94%,100%{opacity:0;transform:scaleX(0)}}
@keyframes fade{0%,10%{opacity:1}18%,88%{opacity:0}96%,100%{opacity:1}}
@keyframes show{0%{opacity:0}5%,86%{opacity:1}94%,100%{opacity:0}}
@keyframes draw{0%{stroke-dashoffset:1}25%,86%{stroke-dashoffset:0}94%,100%{stroke-dashoffset:1}}
@keyframes sweep{0%,24%{opacity:0;transform:translateX(0)}26%{opacity:1}44%{opacity:1;transform:translateX(1100px)}46%,100%{opacity:0;transform:translateX(1100px)}}
@keyframes role-glow{0%,100%{opacity:.3}50%{opacity:.75}}
.role-glow{animation:role-glow 3.6s ease-in-out infinite}
@media (prefers-reduced-motion:reduce){.a,.role-glow{animation:none!important}.role-glow{opacity:.58}}
</style>
<rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="14" fill="${t.card}" stroke="${t.border}"/>
${body}
${sample ? `<text x="${W - 20}" y="${H - 14}" text-anchor="end" font-size="12" fill="${t.sub}">Sample data</text>` : ''}
</svg>`;
}

/* ---------- icons ---------- */
const ICONS = new Map(Object.values(simpleIcons).filter(i => i && typeof i === 'object' && i.slug && i.path).map(i => [i.slug, i]));
const LINE = {
  globe: c => `<circle cx="12" cy="12" r="9.5" fill="none" stroke="${c}" stroke-width="1.8"/><ellipse cx="12" cy="12" rx="4" ry="9.5" fill="none" stroke="${c}" stroke-width="1.8"/><path d="M2.5 12h19" stroke="${c}" stroke-width="1.8"/>`,
  mail: c => `<rect x="2.5" y="5" width="19" height="14" rx="2.5" fill="none" stroke="${c}" stroke-width="1.8"/><path d="M3 6.5l9 6.5 9-6.5" fill="none" stroke="${c}" stroke-width="1.8" stroke-linejoin="round"/>`,
};
function icon(item, x, y, size, color) {
  const slug = item.icon || '';
  const sc = r2(size / 24);
  if (slug.startsWith('line:') && LINE[slug.slice(5)]) return `<g transform="translate(${x} ${y}) scale(${sc})">${LINE[slug.slice(5)](color)}</g>`;
  const ic = ICONS.get(slug);
  if (ic) return `<g transform="translate(${x} ${y}) scale(${sc})"><path d="${ic.path}" fill="${color}"/></g>`;
  const ini = item.initials || (item.name || item.label || '?').replace(/[^A-Za-z0-9]/g, '').slice(0, 2);
  return `<g transform="translate(${x} ${y})"><rect x="1.5" y="1.5" width="${size - 3}" height="${size - 3}" rx="${r2(size * 0.22)}" fill="none" stroke="${color}" stroke-width="2.5"/><text x="${size / 2}" y="${r2(size / 2 + size * 0.15)}" text-anchor="middle" font-size="${r2(size * 0.42)}" font-weight="700" fill="${color}">${esc(ini)}</text></g>`;
}

/* ---------- 5x7 pixel font ---------- */
const G = {
  A: '01110 10001 10001 11111 10001 10001 10001', B: '11110 10001 10001 11110 10001 10001 11110',
  C: '01110 10001 10000 10000 10000 10001 01110', D: '11110 10001 10001 10001 10001 10001 11110',
  E: '11111 10000 10000 11110 10000 10000 11111', F: '11111 10000 10000 11110 10000 10000 10000',
  G: '01110 10001 10000 10111 10001 10001 01111', H: '10001 10001 10001 11111 10001 10001 10001',
  I: '01110 00100 00100 00100 00100 00100 01110', J: '00111 00010 00010 00010 00010 10010 01100',
  K: '10001 10010 10100 11000 10100 10010 10001', L: '10000 10000 10000 10000 10000 10000 11111',
  M: '10001 11011 10101 10101 10001 10001 10001', N: '10001 10001 11001 10101 10011 10001 10001',
  O: '01110 10001 10001 10001 10001 10001 01110', P: '11110 10001 10001 11110 10000 10000 10000',
  Q: '01110 10001 10001 10001 10101 10010 01101', R: '11110 10001 10001 11110 10100 10010 10001',
  S: '01111 10000 10000 01110 00001 00001 11110', T: '11111 00100 00100 00100 00100 00100 00100',
  U: '10001 10001 10001 10001 10001 10001 01110', V: '10001 10001 10001 10001 10001 01010 00100',
  W: '10001 10001 10001 10101 10101 10101 01010', X: '10001 10001 01010 00100 01010 10001 10001',
  Y: '10001 10001 01010 00100 00100 00100 00100', Z: '11111 00001 00010 00100 01000 10000 11111',
  ' ': '00000 00000 00000 00000 00000 00000 00000',
};

/* ---------- data ---------- */
function sampleData() {
  const R = rng(42), days = [], end = new Date();
  end.setUTCHours(0, 0, 0, 0);
  for (let i = 370; i >= 0; i--) {
    const date = new Date(end - i * 864e5).toISOString().slice(0, 10);
    const count = R() < 0.62 ? 1 + Math.floor(R() ** 2 * 14) : 0;
    days.push({ date, count, level: count === 0 ? 0 : count < 3 ? 1 : count < 6 ? 2 : count < 10 ? 3 : 4 });
  }
  return {
    real: false,
    stats: { commits: 412, prs: 38, issues: 21, stars: 57, repos: 8 },
    languages: [{ name: 'TypeScript', size: 46 }, { name: 'JavaScript', size: 28 }, { name: 'Python', size: 14 }, { name: 'HTML', size: 7 }, { name: 'CSS', size: 5 }],
    days,
  };
}
function loadData() {
  const f = path.join(DIR, 'data', 'github.json');
  if (fs.existsSync(f)) {
    try { return { ...JSON.parse(fs.readFileSync(f, 'utf8')), real: true }; } catch { /* fall through */ }
  }
  return sampleData();
}
function streaks(days) {
  let best = { len: 0 }, cur = 0, start = null;
  for (const x of days) {
    if (x.count > 0) { if (cur === 0) start = x.date; cur++; if (cur > best.len) best = { len: cur, start, end: x.date }; }
    else cur = 0;
  }
  let i = days.length - 1;
  if (i >= 0 && days[i].count === 0) i--;
  const end = days[i]?.date; let s = end, c = 0;
  while (i >= 0 && days[i].count > 0) { c++; s = days[i].date; i--; }
  return { longest: best, current: { len: c, start: s, end } };
}
async function loadFace() {
  const N = 40, file = path.join(DIR, cfg.avatar || 'avatar.jpg');
  if (!fs.existsSync(file)) {
    console.log('No avatar found: drawing a placeholder face grid. Add profile/avatar.jpg.');
    const R = rng(3);
    return Array.from({ length: N * N }, (_, i) => ({ bg: Math.hypot(Math.floor(i / N) - 19.5, (i % N) - 19.5) > 17, v: R() }));
  }
  const { data, info } = await sharp(file).rotate()
    .resize(N, N, { fit: 'cover', position: sharp.strategy.attention })
    .greyscale().raw().toBuffer({ resolveWithObject: true });
  const lum = Array.from({ length: N * N }, (_, i) => data[i * info.channels]);
  const bgLum = [0, N - 1, N * (N - 1), N * N - 1].reduce((a, i) => a + lum[i], 0) / 4;
  const isBg = l => Math.abs(l - bgLum) < 16;
  const fg = lum.filter(l => !isBg(l));
  const lo = fg.length ? Math.min(...fg) : 0, hi = fg.length ? Math.max(...fg) : 255, span = Math.max(1, hi - lo);
  return lum.map(l => ({ bg: isBg(l), v: (l - lo) / span }));
}
/* ---------- pixel aquarium v2: fine pixels + smooth 60fps motion ---------- */
function fishCells(L, H) {
  // A right-facing fish built from cells: body ellipse, forked tail, dorsal fin, stripes, eye.
  const tailW = Math.max(3, Math.round(L * 0.28));
  const bx0 = tailW, bw = L - tailW;
  const cx = bx0 + bw / 2 - 0.5, cy = (H - 1) / 2, rx = bw / 2, ry = H / 2;
  const inBody = (c, r) => c >= bx0 && ((c - cx) / rx) ** 2 + ((r - cy) / ry) ** 2 <= 1;
  const cells = [];
  const s1 = bx0 + bw * 0.42, s2 = bx0 + bw * 0.7, sw = Math.max(0.6, L * 0.03);

  for (let r = 0; r < H; r++) for (let c = bx0; c < L; c++) {
    if (!inBody(c, r)) continue;
    const edge = !inBody(c - 1, r) || !inBody(c + 1, r) || !inBody(c, r - 1) || !inBody(c, r + 1);
    const ny = (r - cy) / ry;
    let lvl = edge || ny < -0.35 ? 4 : ny > 0.4 ? 2 : 3;
    if (!edge && (Math.abs(c - s1) < sw || Math.abs(c - s2) < sw)) lvl = 1;
    cells.push({ c, r, lvl, part: 'body' });
  }
  // forked tail
  for (let c = 0; c <= tailW; c++) {
    const spread = ((tailW - c) / tailW) * (H / 2) + 0.6;
    for (let r = 0; r < H; r++) {
      const dr = Math.abs(r - cy);
      if (dr > spread || inBody(c, r)) continue;
      if (c < tailW * 0.4 && dr < spread * 0.4) continue;
      cells.push({ c, r, lvl: dr > spread - 1.2 ? 4 : 3, part: 'tail' });
    }
  }
  // dorsal fin
  const fs = Math.round(bx0 + bw * 0.25), fe = Math.round(bx0 + bw * 0.6);
  for (let c = fs; c <= fe; c++) {
    let top = 0;
    while (top < H && !inBody(c, top)) top++;
    const fh = Math.round(H * 0.3 * (c - fs) / Math.max(1, fe - fs));
    for (let k = 1; k <= fh; k++) cells.push({ c, r: top - k, lvl: 4, part: 'body' });
  }
  // eye
  const ex = Math.round(bx0 + bw * 0.76), ey = Math.round(cy - ry * 0.3);
  const eye = H >= 8 ? [[ex, ey, 'e'], [ex + 1, ey, 'e'], [ex, ey + 1, 'e'], [ex + 1, ey + 1, 'p']] : [[ex, ey, 'e']];
  for (const [c, r, l] of eye) { const hit = cells.find(x => x.c === c && x.r === r); if (hit) hit.lvl = l; }
  return { cells, L, H };
}

function aquarium(t) {
  const N = 80, cs = 4.5, S = 3.6, fx = 50, fy = 30, W = N * cs, sq = t.squares, R = rng(11);
  const cell = (c, r, fill) => `<rect x="${r2(fx + c * cs)}" y="${r2(fy + r * cs)}" width="${S}" height="${S}" rx="0.8" fill="${fill}"/>`;
  const sandTop = c => Math.round(70 + 2 * Math.sin(c / 9) + Math.sin(c / 3.7));
  const color = l => (l === 'e' ? t.card : l === 'p' ? t.text : sq[l]);

  let css = `.m{animation-iteration-count:infinite}
@keyframes sway{from{transform:skewX(-7deg)}to{transform:skewX(7deg)}}
@keyframes bob{from{transform:translateY(-${r2(cs * 1.5)}px)}to{transform:translateY(${r2(cs * 1.5)}px)}}
@keyframes flap{from{transform:skewY(16deg) scaleX(.8)}to{transform:skewY(-16deg) scaleX(1)}}
@keyframes ray{from{opacity:.2}to{opacity:.75}}
@keyframes rise{0%{transform:translate(0,0);opacity:0}10%{opacity:1}25%{transform:translate(${cs}px,-${15 * cs}px)}50%{transform:translate(-${cs}px,-${30 * cs}px)}75%{transform:translate(${cs}px,-${45 * cs}px)}90%{opacity:1}100%{transform:translate(0,-${60 * cs}px);opacity:0}}
@media (prefers-reduced-motion:reduce){.m{animation:none!important}}`;

  // water grid as a pattern (cheap: one rect instead of 6,400)
  const pat = (id, fill) => `<pattern id="${id}" x="${fx}" y="${fy}" width="${cs}" height="${cs}" patternUnits="userSpaceOnUse"><rect width="${S}" height="${S}" rx="0.8" fill="${fill}"/></pattern>`;
  let b = `<defs>${pat('wg', sq[0])}${pat('rp', sq[1])}<clipPath id="tank"><rect x="${fx}" y="${fy}" width="${W}" height="${W}"/></clipPath></defs>`;
  b += `<rect x="${fx}" y="${fy}" width="${W}" height="${W}" fill="url(#wg)"/><g clip-path="url(#tank)">`;

  // surface + pulsing light rays
  b += `<rect x="${fx}" y="${fy}" width="${W}" height="${2 * cs}" fill="url(#rp)"/>`;
  for (const [x, w, dur] of [[40, 34, 6], [150, 26, 7.5], [250, 40, 5.5]])
    b += `<polygon class="m" points="${fx + x},${fy} ${fx + x + w},${fy} ${fx + x + w + 70},${fy + W} ${fx + x + 40},${fy + W}" fill="url(#rp)" style="animation:ray ${dur}s ease-in-out ${r2(-dur * R())}s infinite alternate"/>`;

  // seaweed, swaying from the base
  for (const [c0, h, dur] of [[6, 30, 4.5], [14, 20, 3.8], [44, 38, 5.2], [51, 24, 4.2], [73, 32, 4.8]]) {
    const base = sandTop(c0);
    let g = '';
    for (let k = 0; k < h; k++) {
      const r = base - k, wob = Math.round(Math.sin(k / 4) * 1.5), fill = k % 5 < 2 ? sq[4] : sq[3];
      g += cell(c0 + wob, r, fill) + cell(c0 + wob + 1, r, fill);
      if (k % 6 === 3 && k < h - 2) g += cell(c0 + wob + (k % 12 === 3 ? 2 : -1), r, sq[3]);
    }
    b += `<g class="m" style="transform-box:fill-box;transform-origin:center bottom;animation:sway ${dur}s ease-in-out ${r2(-dur * R())}s infinite alternate">${g}</g>`;
  }

  // rocks
  for (const [rc, rr, rad] of [[10, 69, 5], [17, 70, 3], [58, 68, 6], [66, 70, 3.5]])
    for (let r = Math.floor(rr - rad); r <= rr + rad; r++) for (let c = Math.floor(rc - rad); c <= rc + rad; c++)
      if (((c - rc) / rad) ** 2 + ((r - rr) / (rad * 0.75)) ** 2 <= 1) b += cell(c, r, r < rr - rad * 0.3 ? sq[3] : sq[4]);

  // sand dunes
  for (let c = 0; c < N; c++) for (let r = sandTop(c); r < N; r++)
    b += cell(c, r, R() < 0.18 ? sq[3] : R() < 0.55 ? sq[1] : sq[2]);

  // bubbles [column, size, seconds, delay]
  const ring = [[1, 0], [2, 0], [0, 1], [3, 1], [0, 2], [3, 2], [1, 3], [2, 3]];
  for (const [c, size, dur, del] of [[8, 1, 6, 0], [8, 4, 7.5, -3], [46, 1, 5.5, -1], [46, 1, 6.5, -4], [45, 4, 8, -6], [74, 1, 7, -2], [30, 1, 6, -5], [62, 4, 9, -1.5]]) {
    const g = size === 1 ? cell(c, 66, sq[2]) : ring.map(([dc, dr]) => cell(c + dc, 64 + dr, sq[2])).join('');
    b += `<g class="m" style="animation:rise ${dur}s ease-in-out ${del}s infinite">${g}</g>`;
  }

  // fish: size (L x H cells), row, seconds per lap, start offset, drift, tail speed
  const fishes = [
    { L: 28, H: 13, y: 24, dur: 24, del: -3, dy: -14, flap: 0.55 },
    { L: 18, H: 9, y: 46, dur: 17, del: -11, dy: 12, flap: 0.42 },
    { L: 10, H: 5, y: 58, dur: 13, del: -6, dy: -8, flap: 0.3 },
    { L: 10, H: 5, y: 62, dur: 13, del: -5.6, dy: -8, flap: 0.3 },
    { L: 9, H: 5, y: 60, dur: 13, del: -5.2, dy: -8, flap: 0.28 },
    { L: 8, H: 4, y: 12, dur: 15, del: -9, dy: 6, flap: 0.26 },
  ];
  fishes.forEach((f, i) => {
    const { cells, L, H } = fishCells(f.L, f.H);
    const ox = -L / 2, oy = -H / 2;
    const rect = x => `<rect x="${r2((x.c + ox) * cs)}" y="${r2((x.r + oy) * cs)}" width="${S}" height="${S}" rx="0.8" fill="${color(x.lvl)}"/>`;
    const tail = cells.filter(x => x.part === 'tail').map(rect).join('');
    const body = cells.filter(x => x.part === 'body').map(rect).join('');
    const half = (L * cs) / 2;
    const X0 = r2(fx + half + 8 + i * 3), X1 = r2(fx + W - half - 8 - i * 3), Y = r2(fy + f.y * cs), Y2 = r2(Y + f.dy);
    css += `@keyframes fp${i}{0%{transform:translate(${X0}px,${Y}px) scaleX(1)}45%{transform:translate(${X1}px,${Y2}px) scaleX(1)}50%{transform:translate(${X1}px,${Y2}px) scaleX(-1)}95%{transform:translate(${X0}px,${Y}px) scaleX(-1)}100%{transform:translate(${X0}px,${Y}px) scaleX(1)}}`;
    b += `<g class="m" transform="translate(${r2((X0 + X1) / 2)} ${Y})" style="animation:fp${i} ${f.dur}s ease-in-out ${f.del}s infinite">`
      + `<g class="m" style="animation:bob ${r2(2.4 + i * 0.4)}s ease-in-out ${r2(-i * 0.7)}s infinite alternate">`
      + `<g class="m" style="transform-box:fill-box;transform-origin:right center;animation:flap ${f.flap}s ease-in-out infinite alternate">${tail}</g>`
      + `${body}</g></g>`;
  });

  b += '</g>';
  return `<style>${css}</style>${b}`;
}
/* ---------- cards ---------- */
function header(t, face) {
  const W = 1280, H = 420, N = 40, cs = 9, fx = 50, fy = 30;
  const shades = ramp(t.squares.slice(1), 7);
  let b = '';
    if (cfg.headerArt === 'aquarium') {
    b += aquarium(t);
  } else {
    face.forEach((p, i) => {
      const r = Math.floor(i / N), c = i % N, x = fx + c * cs, y = fy + r * cs;
      const sq = `x="${x}" y="${y}" width="7.5" height="7.5" rx="1.6"`;
      b += `<rect ${sq} fill="${t.squares[0]}"/>`;
      if (!p.bg) {
        const lvl = Math.round((t.mode === 'light' ? 1 - p.v : p.v) * 6);
        b += `<rect class="a pop"${d((r + c) * 0.025)} ${sq} fill="${shades[lvl]}"/>`;
      }
    });
  }

  const name = (cfg.name || '').toUpperCase().slice(0, 8);
  const cols = Math.max(1, name.length) * 6 + 1, rows = 9, nx = 470, ny = 70;
  const cell = Math.min(24, Math.floor(770 / cols)), s = cell - 4;
  const on = new Set();
  [...name].forEach((ch, i) => (G[ch] || G[' ']).split(' ').forEach((row, r) =>
    [...row].forEach((bit, c) => { if (bit === '1') on.add(`${1 + r},${1 + i * 6 + c}`); })));

  const R = rng(7); let clip = '';
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const sq = `x="${nx + c * cell}" y="${ny + r * cell}" width="${s}" height="${s}" rx="${r2(s * 0.18)}"`;
    b += `<rect ${sq} fill="${t.squares[0]}"/>`;
    if (R() < 0.45) b += `<rect class="a fade" ${sq} opacity="0" fill="${t.squares[1 + Math.floor(R() * 3)]}"/>`;
    if (on.has(`${r},${c}`)) {
      b += `<rect class="a pop"${d(1 + c * 0.045 + r * 0.012)} ${sq} fill="${shades[5 + ((r + c) % 2)]}"/>`;
      clip += `<rect ${sq}/>`;
    }
  }
  b += `<defs><linearGradient id="sw" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".85"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient><filter id="roleGlow"><feGaussianBlur stdDeviation="2.5"/></filter><clipPath id="nc">${clip}</clipPath></defs>`;
  b += `<g clip-path="url(#nc)"><rect class="a sweep" x="${nx - 240}" y="${ny}" width="200" height="${rows * cell}" fill="url(#sw)" opacity="0"/></g>`;

  const ty = ny + rows * cell + 40;
  const roleWidth = Math.min(770, cfg.role.length * 12.5);
  b += `<text x="${nx}" y="50" font-size="16" fill="${t.sub}" xml:space="preserve"><tspan fill="${t.accent}">$</tspan> whoami  <tspan fill="${t.accent}">@${esc(cfg.username)}</tspan></text>`;
  b += `<text x="${nx}" y="${ty}" font-size="21" font-weight="700" fill="${t.text}">${esc(cfg.role)}</text>`;
  b += `<rect class="role-glow" x="${nx}" y="${ty + 7}" width="${roleWidth}" height="3" rx="1.5" fill="${t.accent}" filter="url(#roleGlow)"/>`;
  b += `<rect x="${nx}" y="${ty + 8}" width="${roleWidth}" height="1.5" rx=".75" fill="${t.accent}" opacity=".72"/>`;
  b += `<text x="${nx}" y="${ty + 32}" font-size="16" fill="${t.sub}">// ${esc(cfg.location)}</text>`;
  return card(W, H, t, b);
}

function about(t) {
  const items = cfg.about, W = 1280, rowH = 54, top = 104, H = top + (items.length - 1) * rowH + 50, gx = 60;
  let b = `<circle cx="34" cy="32" r="6" fill="${t.squares[2]}"/><circle cx="54" cy="32" r="6" fill="${t.squares[3]}"/><circle cx="74" cy="32" r="6" fill="${t.squares[4]}"/>`;
  b += `<text x="98" y="37" font-size="14" fill="${t.sub}">~/${esc(cfg.username)} $ git log --graph --oneline</text>`;
  b += `<line x1="1" y1="58" x2="${W - 1}" y2="58" stroke="${t.border}"/>`;
  if (items.length > 1) b += `<line class="a draw"${d(0.2)} x1="${gx}" y1="${top - 6}" x2="${gx}" y2="${top - 6 + (items.length - 1) * rowH}" pathLength="1" stroke-dasharray="1" stroke="${t.squares[2]}" stroke-width="3" stroke-linecap="round"/>`;
  items.forEach((it, i) => {
    const y = top + i * rowH, hash = crypto.createHash('sha1').update(it.message).digest('hex').slice(0, 7);
    b += `<g class="a show"${d(0.3 + i * 0.45)}>`;
    b += `<rect x="${gx - 7}" y="${y - 13}" width="14" height="14" rx="3" fill="${i === 0 ? t.squares[4] : t.squares[3]}" stroke="${t.card}" stroke-width="3"/>`;
    b += `<text x="92" y="${y}" font-size="17" xml:space="preserve"><tspan fill="${t.accent}">${hash}</tspan>${i === 0 ? `<tspan fill="${t.text}" font-weight="700"> (HEAD -&gt; main)</tspan>` : ''}<tspan fill="${t.text}"> ${esc(it.message)}</tspan></text>`;
    b += `<text x="${W - 40}" y="${y}" text-anchor="end" font-size="15" fill="${t.sub}">${esc(it.date)}</text></g>`;
  });
  return card(W, H, t, b);
}

function achievements(t) {
  const items = cfg.achievements || [], W = 1280, pad = 48, gap = 48, rowH = 64, top = 88;
  const columns = 2, colW = (W - pad * 2 - gap) / columns, rows = Math.ceil(items.length / columns);
  const H = top + rows * rowH + 20;
  const shades = ramp(t.squares.slice(1), 5);
  let b = title(t, 40, 50, 'achievements', `// ${items.length} verifiable credentials`);
  b += `<line x1="1" y1="58" x2="${W - 1}" y2="58" stroke="${t.border}"/>`;
  items.forEach((item, i) => {
    const col = i % columns, row = Math.floor(i / columns), x = pad + col * (colW + gap), y = top + row * rowH;
    for (let k = 0; k < 4; k++) {
      const sx = x + (k % 2) * 11, sy = y + 8 + Math.floor(k / 2) * 11;
      b += `<rect x="${sx}" y="${sy}" width="8" height="8" rx="1.5" fill="${shades[(i + k) % shades.length]}"/>`;
    }
    wrap(item, 48).slice(0, 2).forEach((line, k) => {
      b += `<text x="${x + 32}" y="${y + 17 + k * 20}" font-size="15" fill="${t.text}">${esc(line)}</text>`;
    });
  });
  return card(W, H, t, b);
}

function stack(t) {
  const items = cfg.stack, groups = [...new Set(items.map(it => it.group || 'Other'))];
  const per = 5, gap = 14, pad = 40, W = 1280, th = 72, rowH = 112;
  const tw = (W - pad * 2 - gap * (per - 1)) / per, H = 82 + groups.length * rowH + 18;
  let b = title(t, 40, 50, 'stack', `// ${items.length} tools I use across projects`);
  groups.forEach((group, groupIndex) => {
    const groupItems = items.filter(it => (it.group || 'Other') === group);
    const y = 78 + groupIndex * rowH;
    b += `<text x="${pad}" y="${y + 16}" font-size="14" font-weight="700" fill="${t.accent}">${esc(group)}</text>`;
    groupItems.forEach((it, i) => {
      const x = pad + i * (tw + gap), tileY = y + 25;
      b += `<g class="a flip"${d(0.2 + groupIndex * 0.2 + i * 0.12)}><rect x="${x}" y="${tileY}" width="${tw}" height="${th}" rx="10" fill="${t.squares[0]}" stroke="${t.border}"/>${icon(it, x + tw / 2 - 14, tileY + 7, 28, t.text)}<text x="${x + tw / 2}" y="${tileY + 61}" text-anchor="middle" font-size="13" fill="${t.text}">${esc(it.name)}</text></g>`;
    });
  });
  return card(W, H, t, b);
}

function stats(t, data) {
  const W = 630, H = 360, s = data.stats;
  const items = [['commits/yr', s.commits], ['PRs', s.prs], ['issues', s.issues], ['stars', s.stars], ['repos', s.repos]];
  const max = Math.max(1, ...items.map(i => i[1])), MAXB = 10, colW = 84, gap = 28, x0 = (W - (5 * colW + 4 * gap)) / 2, base = 300;
  const shades = ramp(t.squares.slice(1), MAXB);
  let b = title(t, 32, 46, 'stats', '// public activity');
  items.forEach(([label, v], i) => {
    const n = v > 0 ? Math.max(1, Math.round((Math.log10(v + 1) / Math.log10(max + 1)) * MAXB)) : 0, x = x0 + i * (colW + gap);
    for (let j = 0; j < n; j++) b += `<rect class="a drop"${d(0.2 + i * 0.3 + j * 0.07)} x="${x}" y="${base - (j + 1) * 20}" width="${colW}" height="16" rx="3" fill="${shades[j]}"/>`;
    b += `<text class="a show"${d(0.4 + i * 0.3 + n * 0.07)} x="${x + colW / 2}" y="${base - n * 20 - 12}" text-anchor="middle" font-size="20" font-weight="700" fill="${t.text}">${fmt(v)}</text>`;
    b += `<line x1="${x}" y1="${base + 6}" x2="${x + colW}" y2="${base + 6}" stroke="${t.border}" stroke-width="2"/>`;
    b += `<text x="${x + colW / 2}" y="${base + 30}" text-anchor="middle" font-size="14" fill="${t.sub}">${label}</text>`;
  });
  return card(W, H, t, b, !data.real);
}

function languages(t, data) {
  const W = 630, H = 360, hide = new Set(cfg.hideLanguages || []);
  let langs = data.languages.filter(l => !hide.has(l.name)).sort((a, b) => b.size - a.size);
  if (langs.length > 6) langs = [...langs.slice(0, 5), { name: 'Other', size: langs.slice(5).reduce((a, l) => a + l.size, 0) }];
  const total = langs.reduce((a, l) => a + l.size, 0) || 1;
  const items = langs.map(l => { const raw = (l.size / total) * 100; return { name: l.name, pct: Math.floor(raw), rem: raw - Math.floor(raw) }; });
  const left = 100 - items.reduce((a, i) => a + i.pct, 0);
  [...items].sort((a, b) => b.rem - a.rem).slice(0, left).forEach(i => i.pct++);
  const shown = items.filter(i => i.pct > 0);
  const colors = ramp([t.squares[4], t.squares[2]], Math.max(2, shown.length));
  const owner = []; shown.forEach((it, k) => { for (let n = 0; n < it.pct; n++) owner.push(k); });

  let b = title(t, 32, 46, 'languages', '// 1 square = 1%');
  for (let i = 0; i < 100; i++) {
    const sq = `x="${32 + (i % 10) * 26}" y="${76 + Math.floor(i / 10) * 26}" width="22" height="22" rx="4"`;
    b += `<rect ${sq} fill="${t.squares[0]}"/>`;
    if (owner[i] !== undefined) b += `<rect class="a pop"${d(0.2 + i * 0.025)} ${sq} fill="${colors[owner[i]]}"/>`;
  }
  shown.forEach((it, k) => {
    const y = 100 + k * 38;
    b += `<g class="a show"${d(0.4 + k * 0.3)}><rect x="330" y="${y - 13}" width="16" height="16" rx="3" fill="${colors[k]}"/><text x="356" y="${y}" font-size="16" fill="${t.text}">${esc(it.name)}</text><text x="598" y="${y}" text-anchor="end" font-size="15" fill="${t.sub}">${it.pct}%</text></g>`;
  });
  return card(W, H, t, b, !data.real);
}

function streak(t, data) {
  const W = 1280, H = 300, all = data.days;
  const lastDow = new Date(all.at(-1).date + 'T00:00:00Z').getUTCDay();
  const days = all.slice(-(52 * 7 + lastDow + 1));
  const off = new Date(days[0].date + 'T00:00:00Z').getUTCDay();
  const x0 = 40, y0 = 92, step = 17, pos = new Map();
  let b = title(t, 40, 50, 'streak', '// a year of squares, the longest run lights up');
  let lastMonth = -1;
  days.forEach((dy, i) => {
    const k = i + off, col = Math.floor(k / 7), row = k % 7, x = x0 + col * step, y = y0 + row * step;
    pos.set(dy.date, [x, y]);
    const m = new Date(dy.date + 'T00:00:00Z').getUTCMonth();
    if ((row === 0 || i === 0) && m !== lastMonth) {
      if (col < 52) b += `<text x="${x}" y="${y0 - 12}" font-size="12" fill="${t.sub}">${new Date(dy.date + 'T00:00:00Z').toLocaleString('en-US', { month: 'short', timeZone: 'UTC' })}</text>`;
      lastMonth = m;
    }
    b += `<rect x="${x}" y="${y}" width="13" height="13" rx="2.5" fill="${t.squares[dy.level]}"/>`;
  });

  const st = streaks(all), L = st.longest;
  if (L.len > 0) {
    const list = all.filter(x => x.date >= L.start && x.date <= L.end), stp = Math.min(0.12, 3.5 / list.length);
    list.forEach((x, i) => { const p = pos.get(x.date); if (p) b += `<rect class="a pop"${d(0.6 + i * stp)} x="${p[0]}" y="${p[1]}" width="13" height="13" rx="2.5" fill="${t.text}"/>`; });
  }

  const px = 990, total = all.reduce((a, x) => a + x.count, 0);
  const block = (y, label, big, sub, delay) =>
    `<g class="a show"${d(delay)}><text x="${px}" y="${y}" font-size="13" fill="${t.sub}">${label}</text><text x="${px}" y="${y + 32}" font-size="28" font-weight="700" fill="${t.text}">${big}</text><text x="${px}" y="${y + 52}" font-size="12" fill="${t.sub}">${sub}</text></g>`;
  b += block(40, 'contributions · last year', fmt(total), `${fmtDate(all[0].date)} → ${fmtDate(all.at(-1).date)}`, 0.3);
  b += block(124, 'current streak', `${st.current.len} days`, st.current.len ? `${fmtDate(st.current.start)} → ${fmtDate(st.current.end)}` : 'start one today', 0.6);
  b += block(208, 'longest streak', `${L.len} days`, L.len ? `${fmtDate(L.start)} → ${fmtDate(L.end)}` : '—', 0.9);
  return card(W, H, t, b, !data.real);
}

function projectsHead(t) {
  const W = 1280, H = 96, shades = ramp(t.squares.slice(1), 24);
  let b = title(t, 40, 58, 'projects', `// ${cfg.projects.length} repos I've shipped`);
  for (let i = 0; i < 24; i++) b += `<rect class="a pop"${d(0.1 + i * 0.06)} x="${1240 - 24 * 20 + i * 20 + 6}" y="40" width="14" height="14" rx="3" fill="${shades[i]}"/>`;
  return card(W, H, t, b);
}

function project(t, p, i) {
  const W = 630, H = 210, R = rng(100 + i);
  let b = `<text class="a show"${d(0.2)} x="32" y="54" font-size="22" font-weight="700" fill="${t.accent}">${esc(p.name)}</text>`;
  for (let r = 0; r < 2; r++) for (let c = 0; c < 5; c++)
    b += `<rect class="a pop"${d(0.1 + (r + c) * 0.08)} x="${538 + c * 12}" y="${36 + r * 12}" width="10" height="10" rx="2" fill="${t.squares[1 + Math.floor(R() * 4)]}"/>`;
  wrap(p.description, 56).slice(0, 3).forEach((line, k) =>
    b += `<text class="a show"${d(0.4)} x="32" y="${92 + k * 24}" font-size="15" fill="${t.sub}">${esc(line)}</text>`);
  b += `<g class="a show"${d(0.6)}><circle cx="38" cy="171" r="6" fill="${t.accent}"/><text x="52" y="176" font-size="14" fill="${t.text}">${esc(p.language)}</text></g>`;
  let tx = 52 + p.language.length * 8.4 + 20;
  (p.tags || []).forEach((tag, k) => {
    const w = tag.length * 7.8 + 22;
    b += `<g class="a show"${d(0.8 + k * 0.15)}><rect x="${r2(tx)}" y="158" width="${r2(w)}" height="26" rx="13" fill="${t.squares[0]}" stroke="${t.border}"/><text x="${r2(tx + w / 2)}" y="176" text-anchor="middle" font-size="13" fill="${t.sub}">${esc(tag)}</text></g>`;
    tx += w + 8;
  });
  return card(W, H, t, b);
}

function linkCard(t, l, i) {
  const W = 300, H = 96, shades = ramp(t.squares.slice(1), 6);
  let b = `<g class="a pop"${d(0.2 + i * 0.15)}>${icon(l, 26, 30, 36, t.text)}</g>`;
  b += `<text x="78" y="56" font-size="19" font-weight="700" fill="${t.text}">${esc(l.label)}</text>`;
  b += `<text x="274" y="56" text-anchor="end" font-size="18" fill="${t.sub}">→</text>`;
  for (let k = 0; k < 6; k++) b += `<rect class="a pop"${d(0.5 + i * 0.15 + k * 0.08)} x="${78 + k * 11}" y="68" width="8" height="8" rx="2" fill="${shades[k]}"/>`;
  return card(W, H, t, b);
}

function footer(t) {
  const W = 1280, H = 200, shades = ramp(t.squares.slice(1), 40);
  let b = `<text class="a show"${d(0.1)} x="40" y="60" font-size="20" fill="${t.text}" xml:space="preserve"><tspan fill="${t.accent}">$</tspan> git push origin main</text>`;
  b += `<text class="a show"${d(0.5)} x="40" y="104" font-size="15" fill="${t.sub}">Writing objects:</text>`;
  for (let i = 0; i < 40; i++) {
    const sq = `x="${200 + i * 18}" y="91" width="14" height="14" rx="3"`;
    b += `<rect ${sq} fill="${t.squares[0]}"/><rect class="a pop"${d(0.6 + i * 0.05)} ${sq} fill="${shades[i]}"/>`;
  }
  b += `<text class="a show"${d(2.7)} x="${200 + 40 * 18 + 12}" y="104" font-size="15" fill="${t.text}">100%</text>`;
  b += `<text class="a show"${d(3)} x="40" y="150" font-size="18" fill="${t.text}" xml:space="preserve"><tspan fill="${t.accent}">✓</tspan> Everything up-to-date</text>`;
  if (cfg.footer) b += `<text x="${W - 40}" y="178" text-anchor="end" font-size="13" fill="${t.sub}">${esc(cfg.footer)}</text>`;
  return card(W, H, t, b);
}

/* ---------- build ---------- */
const data = loadData();
const face = await loadFace();
const cards = {
  header: t => header(t, face), about, achievements, stack,
  stats: t => stats(t, data), languages: t => languages(t, data), streak: t => streak(t, data),
  'projects-head': projectsHead, footer,
};
cfg.projects.forEach((p, i) => { cards[`project-${i + 1}`] = t => project(t, p, i); });
cfg.links.forEach((l, i) => { cards[`link-${i + 1}`] = t => linkCard(t, l, i); });

for (const mode of MODES) {
  const t = theme(mode);
  for (const [name, fn] of Object.entries(cards)) fs.writeFileSync(path.join(OUT, `${name}-${mode}.svg`), fn(t));
}

function layout(img) {
  const a = (href, inner) => `<a href="${esc(href)}">${inner}</a>`;
  return [
    img('header', `${cfg.name}: ${cfg.role}`, '100%'),
    img('about', 'About me as a git log', '100%'),
    img('achievements', 'Education, simulation, and certifications', '100%'),
    img('stack', `Stack: ${cfg.stack.map(s => s.name).join(', ')}`, '100%'),
    img('stats', 'GitHub stats', '49%') + '\n' + img('languages', 'Top languages', '49%'),
    img('streak', 'Contribution streak', '100%'),
    img('projects-head', 'Projects', '100%'),
    cfg.projects.map((p, i) => a(p.url, img(`project-${i + 1}`, `${p.name}: ${p.description}`, '49%'))).join('\n'),
    cfg.links.map((l, i) => a(l.url, img(`link-${i + 1}`, l.label, '49%'))).join('\n'),
    img('footer', 'git push origin main: Everything up-to-date', '100%'),
  ].join('\n');
}

const readme = `<!-- Generated by profile/render.mjs. Edit profile/config.json instead. -->
<div align="center">
${layout((n, alt, w) => `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${n}-dark.svg"><img src="profile/cards/${n}-light.svg" alt="${esc(alt)}" width="${w}"></picture>`)}
</div>

${cfg.links.map(l => `[${l.label}](${l.url})`).join(' · ')}
`;
fs.writeFileSync(path.join(ROOT, 'README.md'), readme);

const col = mode => `<div class="col ${mode}"><h2>${mode}</h2><div align="center">${layout((n, alt, w) => `<img src="cards/${n}-${mode}.svg" alt="${esc(alt)}" width="${w}">`)}</div></div>`;
fs.writeFileSync(path.join(DIR, 'preview.html'), `<!doctype html><meta charset="utf-8"><title>Profile preview</title>
<style>body{margin:0;display:flex;flex-wrap:wrap;gap:24px;padding:24px;background:#777;font-family:system-ui}.col{width:830px;padding:24px;border-radius:12px}.light{background:#fff}.dark{background:#0d1117;color:#e6edf3}h2{margin:0 0 12px;font-size:14px}img{vertical-align:top;margin-bottom:6px}</style>
${col('light')}${col('dark')}`);

console.log(`Rendered ${Object.keys(cards).length * 2} cards with ${data.real ? 'real' : 'SAMPLE'} data. Preview: profile/preview.html`);
