// Isleforge interactive page: data loading, UI, and the frame loop.
// All dynamic text is written with textContent (never innerHTML).

import { buildWorld } from '../src/mapping.js';
import { computeStats } from '../src/stats.js';
import { sampleWorld } from '../src/data/sample.js';
import { getTheme, MIX_KEYS, MIX_LABELS, MATERIAL_LABELS } from '../src/themes.js';
import { MATERIAL_FOR } from '../src/city.js';

const TYPOLOGY_LABELS = { low: 'low-rise', mid: 'mid-rise', office: 'office block', tower: 'tower' };
import { formatDate, describeWorld } from '../src/svg/describe.js';
import { CityScene } from './city-scene.js';
import { pickTier, adaptTier, TIERS } from '../src/quality.js';
import { Orbit } from './orbit.js';

const $ = (id) => document.getElementById(id);
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const HOME = { radius: 44, theta: 0.35, phi: 0.98 };
const INTRO_FROM = { radius: 95, theta: -0.7, phi: 0.25 };

async function loadData() {
  const params = new URLSearchParams(location.search);
  if (params.has('sample')) return sampleWorld();
  try {
    const res = await fetch('../data/world.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(String(res.status));
    const data = await res.json();
    if (data?.schema !== 1 || !Array.isArray(data.days)) throw new Error('bad schema');
    return data;
  } catch {
    // No generated data yet: fall back to clearly labelled sample data.
    return sampleWorld();
  }
}

const plural = (n, w) => `${n.toLocaleString('en-US')} ${w}${n === 1 ? '' : 's'}`;

function renderStats(world, uptoIndex) {
  const days = world.tiles.slice(0, uptoIndex).map((t) => ({ date: t.date, count: t.count }));
  const s = computeStats(days);
  $('s-total').textContent = s.total.toLocaleString('en-US');
  $('s-longest').textContent = plural(s.longestStreak.length, 'day');
  $('s-current').textContent = plural(s.currentStreak.length, 'day');
  $('s-best').textContent = s.bestDay.count ? `${s.bestDay.count} · ${formatDate(s.bestDay.date, true)}` : '–';
  $('s-active').textContent = `${s.activeDays} / ${days.length}`;
  $('stats-scope').textContent = uptoIndex < world.tiles.length && days.length
    ? `· up to ${formatDate(days.at(-1).date, true)}` : '· full year';
}

function renderMix(world, theme) {
  const ul = $('mix');
  ul.replaceChildren();
  for (const k of MIX_KEYS) {
    const pct = world.mix.sum ? Math.round(world.mix.shares[k] * 100) : 0;
    const li = document.createElement('li');
    const sw = document.createElement('span');
    sw.className = 'sw';
    sw.style.background = theme.mix[k];
    const label = document.createElement('span');
    label.textContent = `${MIX_LABELS[k]} → ${MATERIAL_LABELS[MATERIAL_FOR[k]]} ${pct}%`;
    label.style.minWidth = '170px';
    const bar = document.createElement('span');
    bar.className = 'bar';
    const fill = document.createElement('span');
    fill.style.width = `${pct}%`;
    fill.style.background = theme.mix[k];
    bar.append(fill);
    li.append(sw, label, bar);
    ul.append(li);
  }
}

function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return Boolean(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch { return false; }
}

async function main() {
  const data = await loadData();
  const world = buildWorld(data);
  const themes = { day: getTheme('dawn'), night: getTheme('nightfall') };

  $('who').textContent = world.isSample ? 'Sample data (not a real person)' : `@${world.user}`;
  $('range').textContent = `${formatDate(world.range.from)} – ${formatDate(world.range.to)}`;
  $('sample-badge').hidden = !world.isSample;
  if (world.isSample) document.title = `[SAMPLE] ${document.title}`;
  renderStats(world, world.tiles.length);

  const canvas = $('world');
  canvas.setAttribute('aria-label', `${describeWorld(world)} Arrow keys move between days, Q and E rotate, plus and minus zoom.`);

  if (!webglAvailable()) {
    canvas.hidden = true;
    $('fallback').hidden = false;
    renderMix(world, themes.day);
    return;
  }

  const params = new URLSearchParams(location.search);
  const autoTier = pickTier({
    coarsePointer: window.matchMedia('(pointer: coarse)').matches,
    cores: navigator.hardwareConcurrency ?? 8,
    memoryGB: navigator.deviceMemory ?? 8,
    smallScreen: Math.min(screen.width, screen.height) < 600,
  });
  const forcedTier = TIERS[params.get('quality')] ? params.get('quality') : null;
  let tierChoice = forcedTier ?? 'auto';
  const scene = new CityScene(canvas, world, themes, { reducedMotion, tier: forcedTier ?? autoTier, capture: params.has('capture') });
  const orbit = new Orbit(scene.camera, canvas, { target: [0, 1.4, -1.6], ...HOME });
  orbit.limits = { minRadius: 6, maxRadius: 110, minPhi: 0.2, maxPhi: 1.42 };

  // --- Render loop: continuous while animating, on demand otherwise; stops when hidden.
  let rafId = 0;
  let needsRender = true;
  let hover = null; // pending pointer position
  let introUntil = 0;
  let cursorIndex = -1;
  let playing = false;
  const requestRender = () => { needsRender = true; if (!rafId && !document.hidden) rafId = requestAnimationFrame(frame); };
  orbit.onChange = requestRender;

  const debug = new URLSearchParams(location.search).has('debug');
  if (debug) window.__isle = { scene, orbit, frames: 0 };

  // Adaptive quality: sample frame times into a fixed ring buffer and step down if consistently slow.
  const frameTimes = new Float32Array(90);
  let ftCount = 0; let lastT = 0;
  function sampleFrame(t) {
    const dt = lastT ? t - lastT : 0;
    lastT = t;
    if (tierChoice !== 'auto' || t < introUntil || document.hidden || dt <= 0 || dt > 250) return;
    frameTimes[ftCount++ % frameTimes.length] = dt;
    if (ftCount >= frameTimes.length * 2) {
      ftCount = 0;
      const next = adaptTier(scene.pipeline.tierName, Array.from(frameTimes));
      if (next !== scene.pipeline.tierName) { scene.setTier(next); syncQuality(); }
    }
  }

  function frame(t) {
    rafId = 0;
    if (debug) window.__isle.frames++;
    sampleFrame(t);
    const moving = orbit.update();
    if (t < introUntil) orbit.damping = 0.035; else orbit.damping = 0.14;
    if (hover && !orbit.dragging) { updateHover(hover.x, hover.y); hover = null; }
    const animating = !reducedMotion || scene.growing || moving || playing;
    if (needsRender || animating) {
      scene.render(t);
      if (cursorIndex >= 0) positionTooltip(world.tiles[cursorIndex]);
      needsRender = false;
    }
    if (animating && !document.hidden) rafId = requestAnimationFrame(frame);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { cancelAnimationFrame(rafId); rafId = 0; } else requestRender();
  });

  // --- Resize
  const ro = new ResizeObserver(() => {
    const r = canvas.getBoundingClientRect();
    scene.resize(Math.max(1, Math.round(r.width)), Math.max(1, Math.round(r.height)));
    const fit = scene.fitView(HOME.theta);
    const atHome = Math.abs(orbit.goal.radius - orbit.home.radius) < 0.5 && Math.abs(orbit.goal.theta - orbit.home.theta) < 0.01;
    orbit.home.radius = fit.radius;
    orbit.home.theta = fit.theta;
    orbit.limits.maxRadius = Math.max(110, fit.radius + 10);
    if (atHome) { orbit.goal.radius = fit.radius; orbit.goal.theta = fit.theta; }
    requestRender();
  });
  ro.observe(canvas);

  // --- Intro
  if (!reducedMotion) {
    orbit.jumpTo(INTRO_FROM);
    Object.assign(orbit.goal, HOME);
    introUntil = performance.now() + 2600;
    scene.setVisibleWeeks(0);
    scene.setVisibleWeeks(52);
  } else {
    orbit.jumpTo(HOME);
  }

  // --- Tooltip + keyboard cursor
  const tip = $('tooltip');
  function showTip(tile) {
    tip.replaceChildren();
    const strong = document.createElement('strong');
    strong.textContent = formatDate(tile.date);
    const spec = scene.specs[tile.index];
    const kind = spec.typology === 'park'
      ? 'park'
      : `${MATERIAL_LABELS[spec.material].toLowerCase()} ${TYPOLOGY_LABELS[spec.typology]}, ${tile.floors} storey${tile.floors === 1 ? '' : 's'}`;
    const extra = [kind, tile.landmark ? 'landmark' : '', tile.currentStreak ? 'current streak' : '', tile.longestStreak ? 'longest streak' : ''].filter(Boolean).join(', ');
    tip.append(strong, document.createTextNode(` · ${plural(tile.count, 'contribution')}${extra ? ` · ${extra}` : ''}`));
    tip.hidden = false;
  }
  function positionTooltip(tile) {
    const p = scene.screenOf(tile);
    tip.style.left = `${p.x}px`;
    tip.style.top = `${p.y}px`;
  }
  function updateHover(x, y) {
    const tile = scene.pick(x, y);
    if (tile) {
      cursorIndex = tile.index;
      scene.setCursor(tile);
      showTip(tile);
      positionTooltip(tile);
    } else if (document.activeElement !== canvas) {
      cursorIndex = -1;
      scene.setCursor(null);
      tip.hidden = true;
    }
    requestRender();
  }
  canvas.addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch' || !orbit.dragging) { hover = { x: e.clientX, y: e.clientY }; requestRender(); } });
  canvas.addEventListener('pointerleave', () => { if (document.activeElement !== canvas) { tip.hidden = true; scene.setCursor(null); cursorIndex = -1; requestRender(); } });
  canvas.addEventListener('pointerup', (e) => { if (orbit.dragDistance < 6) { hover = { x: e.clientX, y: e.clientY }; requestRender(); } });

  function selectIndex(i) {
    const max = scene.lotPick.count - 1;
    if (max < 0) return;
    cursorIndex = Math.max(0, Math.min(max, i));
    const tile = world.tiles[cursorIndex];
    scene.setCursor(tile);
    showTip(tile);
    positionTooltip(tile);
    $('live').textContent = tip.textContent;
    requestRender();
  }
  canvas.addEventListener('focus', () => { if (cursorIndex < 0) selectIndex(scene.lotPick.count - 1); });
  canvas.addEventListener('blur', () => { tip.hidden = true; scene.setCursor(null); cursorIndex = -1; requestRender(); });
  canvas.addEventListener('keydown', (e) => {
    const k = e.key;
    let handled = true;
    if (k === 'ArrowLeft') selectIndex(cursorIndex - 1);
    else if (k === 'ArrowRight') selectIndex(cursorIndex + 1);
    else if (k === 'ArrowUp') selectIndex(cursorIndex - 7);
    else if (k === 'ArrowDown') selectIndex(cursorIndex + 7);
    else if (k === 'Home') selectIndex(0);
    else if (k === 'End') selectIndex(Infinity);
    else if (k === 'q' || k === 'Q') orbit.rotate(0.25);
    else if (k === 'e' || k === 'E') orbit.rotate(-0.25);
    else if (k === '+' || k === '=') orbit.zoom(-0.12);
    else if (k === '-' || k === '_') orbit.zoom(0.12);
    else if (k === 'Escape') { tip.hidden = true; scene.setCursor(null); cursorIndex = -1; requestRender(); }
    else handled = false;
    if (handled) e.preventDefault();
  });

  // --- Quality
  const qualitySel = $('quality');
  function syncQuality() {
    qualitySel.value = tierChoice;
    qualitySel.title = `Using ${TIERS[scene.pipeline.tierName].label}`;
  }
  qualitySel.addEventListener('change', () => {
    tierChoice = qualitySel.value;
    scene.setTier(tierChoice === 'auto' ? autoTier : tierChoice);
    ftCount = 0;
    syncQuality();
    requestRender();
  });
  syncQuality();

  // --- Controls
  $('rot-l').addEventListener('click', () => orbit.rotate(0.35));
  $('rot-r').addEventListener('click', () => orbit.rotate(-0.35));
  $('zoom-in').addEventListener('click', () => orbit.zoom(-0.15));
  $('zoom-out').addEventListener('click', () => orbit.zoom(0.15));
  $('reset').addEventListener('click', () => orbit.reset());

  const modeBtn = $('mode');
  function setMode(night) {
    document.body.classList.toggle('night', night);
    modeBtn.setAttribute('aria-pressed', String(night));
    modeBtn.textContent = night ? '☀ Day' : '☾ Night';
    modeBtn.setAttribute('aria-label', night ? 'Switch to day' : 'Switch to night');
    scene.setMode(night ? 'night' : 'day');
    renderMix(world, night ? themes.night : themes.day);
    requestRender();
  }
  modeBtn.addEventListener('click', () => setMode(modeBtn.getAttribute('aria-pressed') !== 'true'));
  setMode(window.matchMedia('(prefers-color-scheme: dark)').matches);

  // --- Time-lapse
  const slider = $('weeks');
  const out = $('weeks-out');
  const weeks = world.weeks;
  slider.max = String(weeks);
  slider.value = String(weeks);
  out.textContent = String(weeks);
  function showWeeks(n) {
    scene.setVisibleWeeks(n);
    slider.value = String(n);
    out.textContent = String(n);
    renderStats(world, scene.lotPick.count);
    if (cursorIndex >= scene.lotPick.count) { cursorIndex = -1; scene.setCursor(null); tip.hidden = true; }
    requestRender();
  }
  slider.addEventListener('input', () => showWeeks(Number(slider.value)));

  let playTimer = 0;
  const playBtn = $('play');
  function stopPlay() {
    playing = false;
    clearInterval(playTimer);
    playBtn.setAttribute('aria-pressed', 'false');
    playBtn.textContent = '▶ Time-lapse';
  }
  playBtn.addEventListener('click', () => {
    if (playing) { stopPlay(); return; }
    playing = true;
    playBtn.setAttribute('aria-pressed', 'true');
    playBtn.textContent = '❚❚ Pause';
    let n = Number(slider.value) >= weeks ? 0 : Number(slider.value);
    showWeeks(Math.max(1, n));
    playTimer = setInterval(() => {
      n = Math.max(1, n) + 1;
      if (n > weeks) { stopPlay(); return; }
      showWeeks(n);
    }, reducedMotion ? 300 : 140);
  });

  requestRender();
}

main().catch((err) => {
  console.error(err);
  $('fallback').hidden = false;
  $('world').hidden = true;
});
