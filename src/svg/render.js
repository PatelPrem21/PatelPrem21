// README-safe SVG renderer: no JavaScript, CSS-only animation, honours
// prefers-reduced-motion, and every dynamic string is escaped.

import { escapeXml } from '../escape.js';
import { getTheme, mixHex, MIX_KEYS, MIX_LABELS } from '../themes.js';
import { hashSeed } from '../data/sample.js';
import { HEX_R } from '../mapping.js';
import { formatDate, describeWorld } from './describe.js';

export const WIDTH = 1200;
export const HEIGHT = 630;

const THETA = (-6 * Math.PI) / 180; // yaw
const PHI = (40 * Math.PI) / 180; // elevation
const HEX = HEX_R * 0.93; // drawn hex radius (small gap between days)
const ISLAND_R = 1.55; // radius of the rocky island base
const KEEL = 1.9; // how far the rock hangs below the tiles
const VIEW = { left: 36, right: 1164, top: 112, bottom: 552 };

const cosT = Math.cos(THETA);
const sinT = Math.sin(THETA);
const sinP = Math.sin(PHI);
const cosP = Math.cos(PHI);

const r1 = (n) => Math.round(n * 10) / 10;

function rawProject(x, y, z) {
  const xr = x * cosT - z * sinT;
  const zr = x * sinT + z * cosT;
  return [xr, zr * sinP - y * cosP, zr];
}

function makeProjector(world) {
  let minX = Infinity; let maxX = -Infinity; let minY = Infinity; let maxY = -Infinity;
  const take = (x, y, z) => {
    const [px, py] = rawProject(x, y, z);
    if (px < minX) minX = px; if (px > maxX) maxX = px;
    if (py < minY) minY = py; if (py > maxY) maxY = py;
  };
  for (const isl of world.islands) {
    for (const [dx, dz] of [[-ISLAND_R, 0], [ISLAND_R, 0], [0, -ISLAND_R], [0, ISLAND_R]]) {
      take(isl.x + dx, isl.y + 2.6, isl.z + dz);
      take(isl.x + dx, isl.y - KEEL, isl.z + dz);
    }
  }
  const s = Math.min((VIEW.right - VIEW.left) / (maxX - minX), (VIEW.bottom - VIEW.top) / (maxY - minY));
  const ox = VIEW.left + ((VIEW.right - VIEW.left) - (maxX - minX) * s) / 2 - minX * s;
  const oy = VIEW.top + ((VIEW.bottom - VIEW.top) - (maxY - minY) * s) / 2 - minY * s;
  return (x, y, z) => {
    const [px, py, d] = rawProject(x, y, z);
    return [r1(ox + px * s), r1(oy + py * s), d];
  };
}

const pts = (arr) => arr.map((p) => `${p[0]},${p[1]}`).join(' ');

/** Pick a mix key for a crystal so colours appear in proportion to year totals. */
function crystalKey(date, mix) {
  if (!mix.sum) return null;
  const u = (hashSeed(date) % 10000) / 10000;
  let acc = 0;
  for (const k of MIX_KEYS) {
    acc += mix.shares[k];
    if (u < acc) return k;
  }
  return mix.dominant;
}

/** Convex hull (monotone chain) of 2D points. */
function hull(points) {
  const p = points.slice().sort((m, n) => m[0] - n[0] || m[1] - n[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = []; const upper = [];
  for (const q of p) { while (lower.length >= 2 && cross(lower.at(-2), lower.at(-1), q) <= 0) lower.pop(); lower.push(q); }
  for (const q of p.reverse()) { while (upper.length >= 2 && cross(upper.at(-2), upper.at(-1), q) <= 0) upper.pop(); upper.push(q); }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

/** Catmull-Rom spline through points, as cubic Bézier path data. */
function smoothPath(q) {
  let d = `M${q[0][0]},${q[0][1]}`;
  for (let i = 0; i < q.length - 1; i++) {
    const p0 = q[i - 1] ?? q[i]; const p1 = q[i]; const p2 = q[i + 1]; const p3 = q[i + 2] ?? p2;
    const c1 = [r1(p1[0] + (p2[0] - p0[0]) / 6), r1(p1[1] + (p2[1] - p0[1]) / 6)];
    const c2 = [r1(p2[0] - (p3[0] - p1[0]) / 6), r1(p2[1] - (p3[1] - p1[1]) / 6)];
    d += `C${c1} ${c2} ${p2[0]},${p2[1]}`;
  }
  return d;
}

function ring(P, cx, y, cz, r, n, start = 0) {
  return Array.from({ length: n }, (_, i) => {
    const a = start + (i / n) * Math.PI * 2;
    return P(cx + Math.cos(a) * r, y, cz + Math.sin(a) * r);
  });
}

/** A hexagonal prism: silhouette (sides) + top face. */
function hexPrism(P, cx, cz, y0, y1, r) {
  const top = ring(P, cx, y1, cz, r, 6, Math.PI / 6);
  const bottom = ring(P, cx, y0, cz, r, 6, Math.PI / 6);
  return { body: hull(top.concat(bottom)), top };
}

function css(theme, world) {
  const shade = (hex, k) => mixHex(hex, '#000000', k);
  const levels = theme.ramp.map((c, i) => `.l${i + 1} .tp{fill:${c}}.l${i + 1} .fr{fill:${shade(c, 0.3)}}`).join('');
  const mixCls = MIX_KEYS.map((k) => `.m-${k}{fill:${theme.mix[k]}}`).join('');
  const stroke = theme.outline === 'none' ? '' : `.isl polygon,.chip{stroke:${theme.outline};stroke-opacity:.55;stroke-width:.7;stroke-linejoin:round}`;
  return `
text{font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
.ttl{font-size:26px;font-weight:700;fill:${theme.text}}
.sub{font-size:14px;fill:${theme.subtext}}
.lbl{font-size:12px;fill:${theme.subtext};letter-spacing:.06em;text-transform:uppercase}
.val{font-size:20px;font-weight:700;fill:${theme.text}}
.leg{font-size:12.5px;fill:${theme.text}}
.chip{fill:${theme.chip}}
.rk0{fill:${theme.rock[0]}}.rk1{fill:${theme.rock[1]}}.rk2{fill:${theme.rock[2]}}.hl{fill:#ffffff;opacity:.28}
.path{fill:none;stroke:${theme.subtext};stroke-opacity:.35;stroke-width:1.4;stroke-dasharray:2 6;stroke-linecap:round}
.aurora{fill:none;stroke-width:9;stroke-linecap:round;stroke-linejoin:round;opacity:.6}.a2{stroke-width:6;animation-delay:-4s!important}
.l0 .tp{fill:${theme.water}}.l0 .fr{fill:${shade(theme.water, 0.25)}}
${levels}${mixCls}${stroke}
.lan{fill:${theme.lantern}}.str{stroke:${theme.lantern};stroke-width:1;opacity:.6}
.cloud{fill:${theme.cloud};opacity:${theme.transparent ? 0.22 : 0.55}}
.sample{fill:#b42318}.sample-t{font-size:13px;font-weight:700;fill:#ffffff;letter-spacing:.12em}
@keyframes rise{from{transform:translateY(40px);opacity:0}to{transform:none;opacity:1}}
@keyframes bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-4px)}}
@keyframes flick{0%,100%{opacity:1}50%{opacity:.55}}
@keyframes pulse{0%,100%{opacity:.25;transform:scale(1)}50%{opacity:.6;transform:scale(1.25)}}
@keyframes sway{0%,100%{opacity:.45;transform:translateX(0)}50%{opacity:.8;transform:translateX(6px)}}
@keyframes drift{from{transform:translateX(-30px)}to{transform:translateX(30px)}}
@keyframes shimmer{0%,100%{opacity:1}50%{opacity:.78}}
.rise{animation:rise 1.1s cubic-bezier(.2,.7,.2,1) backwards}
.bob{animation:bob 7s ease-in-out infinite}
.lan{animation:flick 2.6s ease-in-out infinite}
.beacon{transform-box:fill-box;transform-origin:center;animation:pulse 3.2s ease-in-out infinite}
.aurora{animation:sway 9s ease-in-out infinite}
.cloud{animation:drift 26s ease-in-out infinite alternate}
.l0 .tp{animation:shimmer 5s ease-in-out infinite}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
`.replace(/\n/g, '');
}

function chip(x, y, w, h, label, value) {
  return `<g><rect class="chip" x="${x}" y="${y}" width="${w}" height="${h}" rx="10"/>`
    + `<text class="lbl" x="${x + 14}" y="${y + 20}">${escapeXml(label)}</text>`
    + `<text class="val" x="${x + 14}" y="${y + 44}">${escapeXml(value)}</text></g>`;
}

export function renderSvg(world, { theme: themeName } = {}) {
  const theme = getTheme(themeName);
  const P = makeProjector(world);
  const { stats, mix } = world;
  const label = describeWorld(world);
  const out = [];

  out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-label="${escapeXml(label)}">`);
  out.push(`<title>${escapeXml(label)}</title>`);
  out.push(`<style>${css(theme, world)}</style>`);
  out.push('<defs>'
    + `<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${theme.background[0].slice(0, 7)}"/><stop offset="1" stop-color="${theme.background[1].slice(0, 7)}"/></linearGradient>`
    + `<linearGradient id="aur" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="1200" y2="0"><stop offset="0" stop-color="${theme.aurora[0]}"/><stop offset=".3" stop-color="${theme.aurora[0]}"/><stop offset=".7" stop-color="${theme.aurora[1]}"/><stop offset="1" stop-color="${theme.aurora[1]}"/></linearGradient>`
    + `<radialGradient id="glow"><stop offset="0" stop-color="${theme.lantern}" stop-opacity=".9"/><stop offset="1" stop-color="${theme.lantern}" stop-opacity="0"/></radialGradient>`
    + '</defs>');
  if (!theme.transparent) out.push(`<rect width="${WIDTH}" height="${HEIGHT}" fill="url(#sky)"/>`);

  // Cloud sea beneath the archipelago.
  for (let i = 0; i < 7; i++) {
    const cx = 80 + i * 175 + (i % 2) * 40;
    const cy = 560 + (i % 3) * 14;
    out.push(`<ellipse class="cloud" style="animation-delay:-${i * 3.7}s" cx="${cx}" cy="${cy}" rx="${110 + (i % 3) * 30}" ry="${18 + (i % 2) * 8}"/>`);
  }

  // The path of time: a faint dotted line linking each week's island to the next.
  const path = world.islands.map((isl) => P(isl.x, isl.y - 0.4, isl.z));
  out.push(`<polyline class="path" points="${pts(path)}"/>`);

  // Islands, back to front.
  const byWeek = new Map();
  for (const t of world.tiles) {
    if (!byWeek.has(t.week)) byWeek.set(t.week, []);
    byWeek.get(t.week).push(t);
  }
  const depth = (o) => P(o.x, 0, o.z)[2];
  const islandOrder = world.islands.slice().sort((a, b) => depth(a) - depth(b));
  for (const isl of islandOrder) {
    const tiles = (byWeek.get(isl.week) ?? []).slice().sort((a, b) => depth(a) - depth(b));
    if (!tiles.length) continue;
    const delay = (isl.week * 0.03).toFixed(2);
    const bobDelay = (isl.bob * -7).toFixed(2);
    out.push(`<g class="rise" style="animation-delay:${delay}s"><g class="isl bob" style="animation-delay:${bobDelay}s">`);

    // Rocky base: a 12-sided ledge whose underside tapers to a keel.
    const rim = ring(P, isl.x, isl.y, isl.z, ISLAND_R, 12);
    const keel = P(isl.x + 0.15, isl.y - KEEL, isl.z + 0.25);
    const centre = P(isl.x, isl.y, isl.z);
    out.push(`<polygon class="rk1" points="${pts(hull(rim.concat([keel])))}"/>`);
    out.push(`<polygon class="rk2" points="${pts(hull(rim.filter((q) => q[0] >= centre[0]).concat([keel])))}"/>`);
    out.push(`<polygon class="rk0" points="${pts(rim)}"/>`);

    for (const t of tiles) {
      const f = hexPrism(P, t.x, t.z, t.y, t.y + t.height, HEX);
      const tip = `${formatDate(t.date)}: ${t.count} contribution${t.count === 1 ? '' : 's'}`;
      out.push(`<g class="l${t.level}"><title>${escapeXml(tip)}</title>`
        + `<polygon class="fr" points="${pts(f.body)}"/><polygon class="tp" points="${pts(f.top)}"/>`);
      const yTop = t.y + t.height;
      if (t.landmark) {
        const k = mix.dominant ?? 'commits';
        const base = P(t.x, yTop, t.z);
        const top = P(t.x, yTop + 1.9, t.z);
        const l = P(t.x - 0.22, yTop + 0.35, t.z);
        const r = P(t.x + 0.22, yTop + 0.35, t.z);
        out.push(`<circle class="beacon" cx="${top[0]}" cy="${top[1]}" r="15" fill="url(#glow)"/>`);
        out.push(`<polygon class="m-${k}" points="${pts([base, l, top, r])}"/>`);
        out.push(`<polygon class="hl" points="${pts([base, top, r])}"/>`);
      } else if (t.level >= 3) {
        const k = crystalKey(t.date, mix);
        if (k) {
          const h = t.level === 4 ? 0.8 : 0.55;
          const base = P(t.x, yTop, t.z);
          const top = P(t.x + 0.04, yTop + h, t.z);
          const l = P(t.x - 0.15, yTop + h * 0.35, t.z);
          const r = P(t.x + 0.16, yTop + h * 0.35, t.z);
          out.push(`<polygon class="m-${k}" points="${pts([base, l, top, r])}"/>`);
          out.push(`<polygon class="hl" points="${pts([base, top, r])}"/>`);
        }
      }
      out.push('</g>');
    }

    // Lanterns hang above each day of the current streak.
    const lan = tiles.filter((t) => t.currentStreak).sort((a, b) => a.index - b.index);
    if (lan.length) {
      const lp = lan.map((t) => P(t.x, t.y + t.height + 0.55, t.z));
      lp.forEach((q, i) => {
        const base = P(lan[i].x, lan[i].y + lan[i].height, lan[i].z);
        out.push(`<line class="str" x1="${base[0]}" y1="${base[1]}" x2="${q[0]}" y2="${q[1]}"/>`
          + `<circle class="lan" style="animation-delay:-${(i * 0.4).toFixed(1)}s" cx="${q[0]}" cy="${q[1]}" r="3.4"/>`);
      });
    }
    out.push('</g></g>');
  }

  // Aurora above the longest streak, drawn over the islands as a smooth ribbon.
  const lsTiles = world.tiles.filter((t) => t.longestStreak);
  if (lsTiles.length >= 2) {
    const weeks = new Map();
    for (const t of lsTiles) {
      const w = weeks.get(t.week) ?? { x: 0, z: 0, y: -Infinity, n: 0 };
      w.x += t.x; w.z += t.z; w.n++; w.y = Math.max(w.y, t.y + t.height);
      weeks.set(t.week, w);
    }
    let centres = [...weeks.entries()].sort((m, n) => m[0] - n[0]).map(([, w]) => ({ x: w.x / w.n, z: w.z / w.n, y: w.y }));
    if (centres.length === 1) centres = [{ ...centres[0], x: centres[0].x - 1.1 }, { ...centres[0], x: centres[0].x + 1.1 }];
    const peak = Math.max(...centres.map((c) => c.y)) + 1.5;
    for (const [cls, lift] of [['aurora', 0], ['aurora a2', 0.55]]) {
      const q = centres.map((c) => P(c.x, peak + lift, c.z));
      out.push(`<path class="${cls}" stroke="url(#aur)" d="${smoothPath(q)}"/>`);
    }
  }

  // Header.
  const who = world.user ? `@${world.user}` : '';
  out.push(`<g><rect class="chip" x="28" y="24" width="${Math.min(560, 210 + who.length * 11)}" height="70" rx="14"/>`
    + `<text class="ttl" x="48" y="58">Isleforge <tspan class="sub" dx="6">${escapeXml(who)}</tspan></text>`
    + `<text class="sub" x="48" y="80">${escapeXml(`${formatDate(world.range.from)} – ${formatDate(world.range.to)}`)}</text></g>`);
  if (world.isSample) {
    out.push(`<g><rect class="sample" x="${Math.min(560, 210 + who.length * 11) + 40}" y="38" width="138" height="30" rx="15"/>`
      + `<text class="sample-t" x="${Math.min(560, 210 + who.length * 11) + 58}" y="58">SAMPLE DATA</text></g>`);
  }

  // Legend: activity mix (crystal colours) + terrain levels.
  const lx = 900; const ly = 24;
  out.push(`<g><rect class="chip" x="${lx}" y="${ly}" width="272" height="118" rx="14"/>`);
  out.push(`<text class="lbl" x="${lx + 16}" y="${ly + 22}">Activity mix · crystals</text>`);
  MIX_KEYS.forEach((k, i) => {
    const cx = lx + 16 + (i % 2) * 130; const cy = ly + 40 + Math.floor(i / 2) * 22;
    const pct = mix.sum ? Math.round(mix.shares[k] * 100) : 0;
    out.push(`<rect class="m-${k}" x="${cx}" y="${cy}" width="12" height="12" rx="3"/><text class="leg" x="${cx + 18}" y="${cy + 11}">${escapeXml(`${MIX_LABELS[k]} ${pct}%`)}</text>`);
  });
  out.push(`<text class="lbl" x="${lx + 16}" y="${ly + 104}">Calm</text>`);
  [theme.water, ...theme.ramp].forEach((c, i) => out.push(`<rect x="${lx + 62 + i * 24}" y="${ly + 93}" width="20" height="12" rx="3" fill="${c}"/>`));
  out.push(`<text class="lbl" x="${lx + 210}" y="${ly + 104}">Busy</text></g>`);

  // Stats row.
  const cs = stats.currentStreak; const ls = stats.longestStreak;
  const chips = [
    ['Contributions', stats.total.toLocaleString('en-US')],
    ['Longest streak', `${ls.length} day${ls.length === 1 ? '' : 's'}`],
    ['Current streak', `${cs.length} day${cs.length === 1 ? '' : 's'}`],
    ['Best day', stats.bestDay.count ? `${stats.bestDay.count} · ${formatDate(stats.bestDay.date, true)}` : '—'],
  ];
  chips.forEach(([l, v], i) => out.push(chip(28 + i * 200, 556, 188, 56, l, v)));
  out.push(`<g><rect class="chip" x="828" y="556" width="344" height="56" rx="10"/>`
    + `<circle class="lan" cx="848" cy="574" r="4"/><text class="leg" x="860" y="578">Lanterns: current streak</text>`
    + `<rect x="842" y="590" width="14" height="8" rx="3" fill="${theme.aurora[0]}"/><text class="leg" x="860" y="598">Aurora: longest streak</text>`
    + `<text class="leg" x="1036" y="578">◆ Spires: big days</text><text class="leg" x="1036" y="598">Water: quiet days</text></g>`);

  out.push('</svg>');
  return out.join('\n');
}
