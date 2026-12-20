// Isleforge's mapping from activity to world features. Shared by the SVG
// renderer and the 3D page so both always tell the same story.

import { computeStats } from './stats.js';
import { MIX_KEYS } from './themes.js';
import { parseISODate } from './dates.js';

export const MAX_LANDMARKS = 7;
const LEVEL_EDGES = [0.35, 0.65, 0.9]; // normalised-height thresholds for levels 1→2→3→4

/** Scale reference: the user's own 95th-percentile active day (at least 1). */
export function scaleFor(stats) {
  return Math.max(1, stats.p95);
}

/** 0 for quiet days; log-scaled against the user's p95, allowed to overshoot to 1.6. */
export function normalisedHeight(count, scale) {
  if (!(count > 0)) return 0;
  return Math.min(1.6, Math.log2(1 + count) / Math.log2(1 + Math.max(1, scale)));
}

export function levelFor(count, scale) {
  if (!(count > 0)) return 0;
  const n = normalisedHeight(count, scale);
  if (n < LEVEL_EDGES[0]) return 1;
  if (n < LEVEL_EDGES[1]) return 2;
  if (n < LEVEL_EDGES[2]) return 3;
  return 4;
}

/** World-unit height of a tile. Quiet days sit slightly lower as calm water. */
export function heightFor(count, scale) {
  if (!(count > 0)) return 0.12;
  return 0.32 + 1.3 * normalisedHeight(count, scale);
}

export function glowFor(count, scale) {
  return levelFor(count, scale) / 4;
}

/** Top 3 days plus any day ≥ 2.5× p95, capped, returned in date order. */
export function pickLandmarks(days, stats) {
  const ranked = days.filter((d) => d.count > 0)
    .slice().sort((a, b) => b.count - a.count || (a.date < b.date ? -1 : 1));
  const threshold = 2.5 * Math.max(1, stats.p95);
  const chosen = ranked.filter((d, i) => i < 3 || d.count >= threshold).slice(0, MAX_LANDMARKS);
  return chosen.map((d) => d.date).sort();
}

export function activityMix(totals) {
  const sum = MIX_KEYS.reduce((s, k) => s + (totals?.[k] ?? 0), 0);
  const shares = {};
  for (const k of MIX_KEYS) shares[k] = sum ? (totals[k] ?? 0) / sum : 0;
  const dominant = sum ? MIX_KEYS.reduce((a, b) => (shares[b] > shares[a] ? b : a)) : null;
  return { sum, shares, dominant };
}

/** Islands per row of the serpentine layout. */
export const ROW_LENGTH = 13;
export const HEX_R = 0.5; // circumradius of one day-hex
const HEX_STEP = Math.sqrt(3) * HEX_R;

/**
 * Island layout: one island per week, laid out as a winding path of rows
 * (boustrophedon), oldest week at the back-left, the current week at the front.
 * A small deterministic jitter keeps it organic.
 */
export function islandPosition(week, weeks) {
  const rows = Math.max(1, Math.ceil(weeks / ROW_LENGTH));
  const row = Math.floor(week / ROW_LENGTH);
  const col = week % ROW_LENGTH;
  const dirCol = row % 2 === 0 ? col : ROW_LENGTH - 1 - col;
  const jx = Math.sin(week * 12.9898) * 0.35;
  const jz = Math.sin(week * 78.233) * 0.45;
  return {
    x: (dirCol - (ROW_LENGTH - 1) / 2) * 3.25 + jx,
    z: (row - (rows - 1) / 2) * 4.4 + jz + Math.sin((dirCol / (ROW_LENGTH - 1)) * Math.PI) * 0.6,
    y: Math.sin(week * 3.17) * 0.25, // islands float at slightly different levels
    bob: (week * 0.37) % 1, // phase for floating animation
  };
}

/**
 * Days on an island form a hex "flower": Sunday in the centre,
 * Monday..Saturday clockwise around it starting at the back.
 */
export function hexOffset(dow) {
  if (dow === 0) return { dx: 0, dz: 0 };
  const a = (-90 + (dow - 1) * 60) * (Math.PI / 180);
  return { dx: Math.cos(a) * HEX_STEP, dz: Math.sin(a) * HEX_STEP };
}

/**
 * Build the full world model from normalised data.
 * Each tile knows its week (island), weekday, level, height and features.
 */
export function buildWorld(data) {
  const days = data.days;
  const stats = computeStats(days);
  const scale = scaleFor(stats);
  const landmarkSet = new Set(pickLandmarks(days, stats));
  const inRange = (date, s) => s.length > 0 && date >= s.start && date <= s.end;

  const firstDow = days.length ? parseISODate(days[0].date).getUTCDay() : 0;
  const weeks = Math.ceil((days.length + firstDow) / 7);
  const islands = Array.from({ length: weeks }, (_, w) => ({ week: w, ...islandPosition(w, weeks), total: 0, start: null }));

  const tiles = days.map((d, i) => {
    const slot = i + firstDow;
    const week = Math.floor(slot / 7);
    const dow = slot % 7;
    const isl = islands[week];
    isl.total += d.count;
    isl.start ??= d.date;
    return {
      index: i,
      date: d.date,
      count: d.count,
      week,
      dow,
      level: levelFor(d.count, scale),
      height: heightFor(d.count, scale),
      glow: glowFor(d.count, scale),
      x: isl.x + hexOffset(dow).dx,
      y: isl.y,
      z: isl.z + hexOffset(dow).dz,
      landmark: landmarkSet.has(d.date),
      currentStreak: inRange(d.date, stats.currentStreak),
      longestStreak: inRange(d.date, stats.longestStreak),
    };
  });

  return {
    user: data.user,
    isSample: data.isSample,
    range: data.range,
    generatedAt: data.generatedAt,
    totals: data.totals,
    stats,
    scale,
    mix: activityMix(data.totals),
    islands,
    tiles,
    landmarks: tiles.filter((t) => t.landmark),
  };
}
