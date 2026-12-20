// The Three.js archipelago. Everything repeated is an InstancedMesh, and the
// frame loop writes straight into preallocated typed arrays: no allocation
// per frame.

import * as THREE from './vendor/three.module.js';
import { HEX_R, MAX_LANDMARKS } from '../src/mapping.js';
import { MIX_KEYS } from '../src/themes.js';
import { hashSeed } from '../src/data/sample.js';

const ISLAND_R = 1.55;
const KEEL = 1.9;
const GROW_MS = 450;

const PALETTES = {
  day: { sky: '#dfeaf3', fog: '#e9eef2', hemiSky: '#ffffff', hemiGround: '#b9a58f', hemi: 1.6, sun: 2.0, sunColor: '#fff3df', cloud: '#ffffff', cloudOpacity: 0.3 },
  night: { sky: '#0d1430', fog: '#141c3d', hemiSky: '#8f9fe8', hemiGround: '#2a2d52', hemi: 1.9, sun: 1.5, sunColor: '#b9c6ff', cloud: '#3a4680', cloudOpacity: 0.35 },
};

function crystalKey(date, mix) {
  if (!mix.sum) return null;
  const u = (hashSeed(date) % 10000) / 10000;
  let acc = 0;
  for (const k of MIX_KEYS) { acc += mix.shares[k]; if (u < acc) return k; }
  return mix.dominant;
}

function haloTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/** Write a translate+scale matrix into a Float32Array at offset o (column-major). */
function writeTS(a, o, x, y, z, sx, sy, sz) {
  a[o] = sx; a[o + 1] = 0; a[o + 2] = 0; a[o + 3] = 0;
  a[o + 4] = 0; a[o + 5] = sy; a[o + 6] = 0; a[o + 7] = 0;
  a[o + 8] = 0; a[o + 9] = 0; a[o + 10] = sz; a[o + 11] = 0;
  a[o + 12] = x; a[o + 13] = y; a[o + 14] = z; a[o + 15] = 1;
}

export class IsleScene {
  constructor(canvas, world, themes, { reducedMotion = false } = {}) {
    this.world = world;
    this.themes = themes; // { day: dawnTheme, night: nightfallTheme }
    this.reducedMotion = reducedMotion;
    this.mode = 'day';
    this.visibleWeeks = world.islands.length;
    this.weekGrowth = new Float32Array(world.islands.length).fill(1);
    this.weekGrowStart = new Float64Array(world.islands.length);
    this.time = 0;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.5, 400);
    this.scene.fog = new THREE.Fog(0xffffff, 60, 140);

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1);
    this.sun = new THREE.DirectionalLight(0xffffff, 1);
    this.sun.position.set(-18, 30, 22);
    this.scene.add(this.hemi, this.sun);

    this.#buildIslands();
    this.#buildTiles();
    this.#buildCrystals();
    this.#buildLanterns();
    this.#buildAurora();
    this.#buildClouds();
    this.#buildCursor();

    // Instance counts change during the time-lapse, so cached bounds go stale;
    // the archipelago is almost always fully in view, so skip culling.
    for (const m of [this.islandMesh, this.capMesh, this.tileMesh, this.crystalMesh, this.lanternMesh, this.clouds]) m.frustumCulled = false;

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.tmpV = new THREE.Vector3();
    this.setMode('day');
    this.updateMatrices(0);
  }

  #buildIslands() {
    const n = this.world.islands.length;
    const baseGeo = new THREE.CylinderGeometry(ISLAND_R, 0.25, KEEL, 12, 1);
    baseGeo.translate(0, -KEEL / 2, 0);
    const capGeo = new THREE.CylinderGeometry(ISLAND_R, ISLAND_R, 0.12, 12, 1);
    capGeo.translate(0, -0.06, 0);
    this.rockMat = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.95 });
    this.capMat = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.9 });
    this.islandMesh = new THREE.InstancedMesh(baseGeo, this.rockMat, n);
    this.capMesh = new THREE.InstancedMesh(capGeo, this.capMat, n);
    this.scene.add(this.islandMesh, this.capMesh);
  }

  #buildTiles() {
    const tiles = this.world.tiles;
    const geo = new THREE.CylinderGeometry(HEX_R * 0.93, HEX_R * 0.93, 1, 6, 1);
    geo.rotateY(Math.PI / 6);
    geo.translate(0, 0.5, 0);
    this.tileMat = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.75 });
    this.tileMesh = new THREE.InstancedMesh(geo, this.tileMat, tiles.length);
    this.tileMesh.setColorAt(0, new THREE.Color());
    this.scene.add(this.tileMesh);
  }

  #buildCrystals() {
    const { tiles, mix } = this.world;
    this.crystals = [];
    for (const t of tiles) {
      if (t.landmark) this.crystals.push({ t, key: mix.dominant ?? 'commits', h: 2.0, r: 0.24 });
      else if (t.level >= 3) {
        const key = crystalKey(t.date, mix);
        if (key) this.crystals.push({ t, key, h: t.level === 4 ? 0.8 : 0.55, r: 0.15 });
      }
    }
    const geo = new THREE.OctahedronGeometry(1, 0);
    geo.scale(1, 0.5, 1);
    geo.translate(0, 0.5, 0);
    // Unlit so crystals read as glowing, especially at night.
    this.crystalMat = new THREE.MeshBasicMaterial();
    this.crystalMesh = new THREE.InstancedMesh(geo, this.crystalMat, Math.max(1, this.crystals.length));
    this.crystalMesh.count = this.crystals.length;
    this.crystalMesh.setColorAt(0, new THREE.Color());
    this.scene.add(this.crystalMesh);

    // Halo sprites for landmarks (at most MAX_LANDMARKS, so plain sprites are fine).
    const tex = haloTexture();
    this.halos = this.world.landmarks.slice(0, MAX_LANDMARKS).map((t) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      s.scale.set(2.2, 2.2, 1);
      s.userData.tile = t;
      this.scene.add(s);
      return s;
    });
  }

  #buildLanterns() {
    this.lanternTiles = this.world.tiles.filter((t) => t.currentStreak);
    const geo = new THREE.SphereGeometry(0.11, 10, 8);
    this.lanternMat = new THREE.MeshBasicMaterial();
    this.lanternMesh = new THREE.InstancedMesh(geo, this.lanternMat, Math.max(1, this.lanternTiles.length));
    this.lanternMesh.count = this.lanternTiles.length;
    this.scene.add(this.lanternMesh);
  }

  #buildAurora() {
    const ls = this.world.tiles.filter((t) => t.longestStreak);
    this.aurora = null;
    if (ls.length < 2) return;
    const weeks = new Map();
    for (const t of ls) {
      const w = weeks.get(t.week) ?? { x: 0, z: 0, y: -Infinity, n: 0, week: t.week };
      w.x += t.x; w.z += t.z; w.n++; w.y = Math.max(w.y, t.y + t.height);
      weeks.set(t.week, w);
    }
    let c = [...weeks.values()].sort((a, b) => a.week - b.week).map((w) => ({ x: w.x / w.n, z: w.z / w.n, y: w.y, week: w.week }));
    if (c.length === 1) c = [{ ...c[0], x: c[0].x - 1.2 }, { ...c[0], x: c[0].x + 1.2 }];
    const peak = Math.max(...c.map((p) => p.y)) + 1.8;
    const curve = new THREE.CatmullRomCurve3(c.map((p) => new THREE.Vector3(p.x, peak, p.z)));
    const geo = new THREE.TubeGeometry(curve, 48, 0.16, 8, false);
    geo.scale(1, 1, 1);
    this.auroraMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending });
    this.aurora = new THREE.Mesh(geo, this.auroraMat);
    this.aurora.userData.lastWeek = c.at(-1).week;
    this.scene.add(this.aurora);
  }

  #buildClouds() {
    const geo = new THREE.SphereGeometry(1, 16, 10);
    this.cloudMat = new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false });
    this.clouds = new THREE.InstancedMesh(geo, this.cloudMat, 14);
    const m = new THREE.Matrix4(); const q = new THREE.Quaternion(); const p = new THREE.Vector3(); const s = new THREE.Vector3();
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      p.set(Math.cos(a) * (12 + (i % 3) * 6), -9 - (i % 2) * 1.5, Math.sin(a) * (7 + (i % 4) * 2));
      s.set(2.6 + (i % 3), 0.5, 1.5 + (i % 2) * 0.6);
      this.clouds.setMatrixAt(i, m.compose(p, q, s));
    }
    this.scene.add(this.clouds);
  }

  #buildCursor() {
    const geo = new THREE.RingGeometry(HEX_R * 0.95, HEX_R * 1.18, 6, 1);
    geo.rotateX(-Math.PI / 2);
    geo.rotateY(Math.PI / 6);
    this.cursor = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, depthTest: false, transparent: true }));
    this.cursor.renderOrder = 10;
    this.cursor.visible = false;
    this.scene.add(this.cursor);
  }

  setMode(mode) {
    this.mode = mode;
    const p = PALETTES[mode];
    const th = mode === 'day' ? this.themes.day : this.themes.night;
    this.scene.background = new THREE.Color(p.sky);
    this.scene.fog.color.set(p.fog);
    this.hemi.color.set(p.hemiSky); this.hemi.groundColor.set(p.hemiGround); this.hemi.intensity = p.hemi;
    this.sun.color.set(p.sunColor); this.sun.intensity = p.sun;
    this.cloudMat.color.set(p.cloud); this.cloudMat.opacity = p.cloudOpacity;
    this.rockMat.color.set(th.rock[1]);
    this.capMat.color.set(th.rock[0]);

    const c = new THREE.Color();
    const tiles = this.world.tiles;
    for (let i = 0; i < tiles.length; i++) {
      const lv = tiles[i].level;
      c.set(lv === 0 ? th.water : th.ramp[lv - 1]);
      this.tileMesh.setColorAt(i, c);
    }
    this.tileMesh.instanceColor.needsUpdate = true;
    for (let i = 0; i < this.crystals.length; i++) this.crystalMesh.setColorAt(i, c.set(th.mix[this.crystals[i].key]));
    if (this.crystalMesh.instanceColor) this.crystalMesh.instanceColor.needsUpdate = true;
    this.lanternMat.color.set(th.lantern);
    for (const h of this.halos) h.material.color.set(th.lantern);
    if (this.aurora) this.auroraMat.color.set(th.aurora[0]);
    this.cursor.material.color.set(mode === 'day' ? '#1d2733' : '#ffffff');
  }

  /** Show weeks [0, n). Newly revealed weeks grow in unless motion is reduced. */
  setVisibleWeeks(n, now = performance.now()) {
    const prev = this.visibleWeeks;
    this.visibleWeeks = n;
    for (let w = 0; w < this.weekGrowth.length; w++) {
      if (w >= n) this.weekGrowth[w] = 0;
      else if (w >= prev && !this.reducedMotion) { this.weekGrowth[w] = 0; this.weekGrowStart[w] = now + (w - prev) * 60; }
      else if (w >= prev) this.weekGrowth[w] = 1;
    }
    let tileCount = 0;
    const tiles = this.world.tiles;
    while (tileCount < tiles.length && tiles[tileCount].week < n) tileCount++;
    this.tileMesh.count = tileCount;
    this.islandMesh.count = n;
    this.capMesh.count = n;
    let cc = 0;
    while (cc < this.crystals.length && this.crystals[cc].t.week < n) cc++;
    this.crystalMesh.count = cc;
    let lc = 0;
    while (lc < this.lanternTiles.length && this.lanternTiles[lc].week < n) lc++;
    this.lanternMesh.count = lc;
    for (const h of this.halos) h.visible = h.userData.tile.week < n;
    if (this.aurora) this.aurora.visible = this.aurora.userData.lastWeek < n;
  }

  /** True while any week is still growing in. */
  get growing() {
    for (let w = 0; w < this.visibleWeeks; w++) if (this.weekGrowth[w] < 1) return true;
    return false;
  }

  /** Update every instance matrix for time t (ms). Allocation-free. */
  updateMatrices(t) {
    const animate = !this.reducedMotion;
    const { islands, tiles } = this.world;
    const g = this.weekGrowth;
    if (animate) {
      for (let w = 0; w < this.visibleWeeks; w++) {
        if (g[w] < 1 && t >= this.weekGrowStart[w]) g[w] = Math.min(1, (t - this.weekGrowStart[w]) / GROW_MS);
      }
    }
    const bob = (w) => (animate ? Math.sin(t * 0.0009 + islands[w].bob * Math.PI * 2) * 0.12 : 0);
    const ease = (x) => 1 - (1 - x) ** 3;

    const ia = this.islandMesh.instanceMatrix.array;
    const ca = this.capMesh.instanceMatrix.array;
    for (let w = 0; w < islands.length; w++) {
      const isl = islands[w]; const e = ease(g[w]);
      const y = isl.y + bob(w) - (1 - e) * 3;
      writeTS(ia, w * 16, isl.x, y, isl.z, e, e, e);
      writeTS(ca, w * 16, isl.x, y, isl.z, e, 1, e);
    }
    this.islandMesh.instanceMatrix.needsUpdate = true;
    this.capMesh.instanceMatrix.needsUpdate = true;

    const ta = this.tileMesh.instanceMatrix.array;
    for (let i = 0; i < tiles.length; i++) {
      const tl = tiles[i]; const e = ease(g[tl.week]);
      writeTS(ta, i * 16, tl.x, tl.y + bob(tl.week) - (1 - e) * 3, tl.z, 1, Math.max(0.001, tl.height * e), 1);
    }
    this.tileMesh.instanceMatrix.needsUpdate = true;

    const xa = this.crystalMesh.instanceMatrix.array;
    for (let i = 0; i < this.crystals.length; i++) {
      const c = this.crystals[i]; const tl = c.t; const e = ease(g[tl.week]);
      writeTS(xa, i * 16, tl.x, tl.y + bob(tl.week) + tl.height * e - (1 - e) * 3, tl.z, c.r * e, c.h * e, c.r * e);
    }
    this.crystalMesh.instanceMatrix.needsUpdate = true;

    const la = this.lanternMesh.instanceMatrix.array;
    for (let i = 0; i < this.lanternTiles.length; i++) {
      const tl = this.lanternTiles[i]; const e = ease(g[tl.week]);
      const flick = animate ? Math.sin(t * 0.004 + i) * 0.05 : 0;
      writeTS(la, i * 16, tl.x, tl.y + bob(tl.week) + tl.height + 0.55 + flick, tl.z, e, e, e);
    }
    this.lanternMesh.instanceMatrix.needsUpdate = true;

    for (const h of this.halos) {
      const tl = h.userData.tile;
      h.position.set(tl.x, tl.y + bob(tl.week) + tl.height + 2.0, tl.z);
      const pulse = animate ? 1 + Math.sin(t * 0.002 + tl.index) * 0.15 : 1;
      h.scale.set(2.2 * pulse, 2.2 * pulse, 1);
    }
    if (this.aurora && animate) {
      this.auroraMat.opacity = 0.45 + Math.sin(t * 0.0012) * 0.15;
      this.aurora.position.y = Math.sin(t * 0.0007) * 0.15;
    }
    if (this.cursorTile) this.#placeCursor(t);
  }

  #placeCursor(t) {
    const tl = this.cursorTile;
    const animate = !this.reducedMotion;
    const b = animate ? Math.sin(t * 0.0009 + this.world.islands[tl.week].bob * Math.PI * 2) * 0.12 : 0;
    this.cursor.position.set(tl.x, tl.y + b + tl.height + 0.03, tl.z);
  }

  setCursor(tile) {
    this.cursorTile = tile;
    this.cursor.visible = Boolean(tile);
    if (tile) this.#placeCursor(this.time);
  }

  /** Tile under a pointer position (client coords), or null. */
  pick(clientX, clientY) {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    this.tileMesh.computeBoundingSphere();
    const hits = this.raycaster.intersectObject(this.tileMesh, false);
    return hits.length ? this.world.tiles[hits[0].instanceId] : null;
  }

  /** Screen position (CSS px, relative to canvas) of the top of a tile. */
  screenOf(tile) {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.tmpV.set(tile.x, tile.y + tile.height + 0.3, tile.z).project(this.camera);
    return { x: (this.tmpV.x + 1) / 2 * r.width, y: (1 - this.tmpV.y) / 2 * r.height };
  }

  resize(w, h) {
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }

  /**
   * Home view that fits the archipelago: landscape screens look along the
   * rows; portrait screens turn 90° so the long axis runs down the screen.
   */
  fitView() {
    const halfLong = 24; // half the archipelago's long side, with margin
    const halfShort = 10; // half its short side
    const vHalf = Math.tan((this.camera.fov * Math.PI) / 360);
    const hHalf = vHalf * this.camera.aspect;
    const portrait = this.camera.aspect < 0.9;
    const across = portrait ? halfShort : halfLong; // extent across the screen
    const along = portrait ? halfLong : halfShort; // extent up the screen (foreshortened)
    const radius = Math.max(across / hHalf, (along * 0.75) / vHalf);
    return { radius: Math.min(95, Math.max(30, radius)), theta: portrait ? Math.PI / 2 : 0 };
  }

  render(t) {
    this.time = t;
    this.updateMatrices(t);
    this.renderer.render(this.scene, this.camera);
  }
}
