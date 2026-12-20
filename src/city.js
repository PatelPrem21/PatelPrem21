// Procedural architecture. Turns one lot (a day) into a deterministic building
// made of boxes, shared by the SVG and the 3D page so both draw the same city.

import { FLOOR_H, GROUND_EXTRA, LOT } from './mapping.js';
import { MIX_KEYS } from './themes.js';
import { hashSeed } from './data/sample.js';

/** Activity type → architectural material. */
export const MATERIAL_FOR = { commits: 'glass', pullRequests: 'brick', issues: 'terracotta', reviews: 'stone' };
export const MATERIALS = ['glass', 'brick', 'terracotta', 'stone'];

/** Deterministic pseudo-random in [0, 1) from a string and a salt. */
export function rand01(key, salt = 0) {
  return (hashSeed(`${key}#${salt}`) % 100000) / 100000;
}

/**
 * Pick an activity type for a building so that, across the city, materials
 * appear in proportion to the year's totals. (The API has no per-day split.)
 */
export function mixKeyFor(date, mix) {
  if (!mix?.sum) return 'commits';
  const u = rand01(date, 'mix');
  let acc = 0;
  for (const k of MIX_KEYS) {
    acc += mix.shares[k];
    if (u < acc) return k;
  }
  return mix.dominant ?? 'commits';
}

/** low ≤ 4 storeys, mid ≤ 12, office ≤ 28, tower above. */
export function typologyFor(floors) {
  if (floors <= 0) return 'park';
  if (floors <= 4) return 'low';
  if (floors <= 12) return 'mid';
  if (floors <= 28) return 'office';
  return 'tower';
}

/**
 * Building spec for a tile. Parts are axis-aligned boxes:
 *   { x, y, z, w, h, d, kind, floor0 }
 * kind: 'facade' (has windows), 'solid' (roof plant, parapet), 'crown' (glass top)
 * floor0: the storey number at the part's base, so windows line up across parts.
 */
export function buildingFor(tile, mix) {
  const typology = typologyFor(tile.floors);
  const key = mixKeyFor(tile.date, mix);
  const material = MATERIAL_FOR[key];
  const spec = {
    typology, material, mixKey: key, parts: [], spire: null, aviation: [],
    trees: [], height: 0, footprint: { w: 0, d: 0 },
  };
  const r = (salt) => rand01(tile.date, salt);

  if (typology === 'park') {
    const n = 1 + Math.floor(r('trees') * 3);
    for (let i = 0; i < n; i++) {
      spec.trees.push({
        x: tile.x + (r(`tx${i}`) - 0.5) * 0.7,
        z: tile.z + (r(`tz${i}`) - 0.5) * 0.7,
        s: 0.16 + r(`ts${i}`) * 0.1,
      });
    }
    return spec;
  }

  const floors = tile.floors;
  const W = (0.66 + r('w') * 0.2) * LOT;
  const D = (0.66 + r('d') * 0.2) * LOT;
  const ox = tile.x + (r('ox') - 0.5) * (LOT - W) * 0.6;
  const oz = tile.z + (r('oz') - 0.5) * (LOT - D) * 0.6;
  const hOf = (n) => n * FLOOR_H;
  const add = (w, d, f0, nFloors, kind = 'facade', extra = 0) => {
    const y = f0 === 0 ? 0 : GROUND_EXTRA + hOf(f0);
    const h = (f0 === 0 ? GROUND_EXTRA : 0) + hOf(nFloors) + extra;
    spec.parts.push({ x: ox, y, z: oz, w, d, h, kind, floor0: f0 });
    return y + h;
  };
  let top;

  if (typology === 'low') {
    top = add(W, D, 0, floors);
    spec.parts.push({ x: ox, y: top, z: oz, w: W * 1.02, d: D * 1.02, h: 0.03, kind: 'solid', floor0: floors });
    spec.parts.push({ x: ox + W * 0.2, y: top + 0.03, z: oz - D * 0.15, w: W * 0.25, d: D * 0.2, h: 0.06, kind: 'solid', floor0: floors });
    top += 0.03;
  } else if (typology === 'mid') {
    top = add(W, D, 0, floors);
    spec.parts.push({ x: ox, y: top, z: oz, w: W * 1.02, d: D * 1.02, h: 0.04, kind: 'solid', floor0: floors });
    spec.parts.push({ x: ox - W * 0.18, y: top, z: oz, w: W * 0.3, d: D * 0.3, h: 0.16, kind: 'solid', floor0: floors }); // stair/lift core
    spec.parts.push({ x: ox + W * 0.25, y: top, z: oz + D * 0.2, w: W * 0.16, d: W * 0.16, h: 0.12, kind: 'solid', floor0: floors }); // water tank
    top += 0.04;
  } else if (typology === 'office') {
    const podium = 3;
    add(W, D, 0, podium);
    const sw = W * 0.82; const sd = D * 0.82;
    top = add(sw, sd, podium, floors - podium);
    spec.parts.push({ x: ox, y: top, z: oz, w: sw * 0.7, d: sd * 0.7, h: 0.22, kind: 'solid', floor0: floors });
    top += 0.22;
  } else {
    const podium = 4;
    const lower = Math.round((floors - podium) * 0.6);
    add(W, D, 0, podium);
    const sw = W * 0.8; const sd = D * 0.8;
    add(sw, sd, podium, lower);
    const uw = sw * 0.78; const ud = sd * 0.78;
    top = add(uw, ud, podium + lower, floors - podium - lower);
    spec.parts.push({ x: ox, y: top, z: oz, w: uw * 0.9, d: ud * 0.9, h: 0.35, kind: 'crown', floor0: floors });
    top += 0.35;
    spec.aviation.push({ x: ox + uw * 0.4, y: top, z: oz + ud * 0.4 }, { x: ox - uw * 0.4, y: top, z: oz - ud * 0.4 });
  }

  if (tile.landmark) {
    const spireH = Math.max(0.9, top * 0.22);
    spec.spire = { x: ox, y: top, z: oz, h: spireH, r: Math.min(W, D) * 0.12 };
    spec.aviation = [{ x: ox, y: top + spireH, z: oz }];
    top += spireH;
  }
  spec.height = top;
  spec.footprint = { w: W, d: D, x: ox, z: oz };
  return spec;
}

/** Specs for the whole city, index-aligned with world.tiles. */
export function buildCity(world) {
  return world.tiles.map((t) => buildingFor(t, world.mix));
}
