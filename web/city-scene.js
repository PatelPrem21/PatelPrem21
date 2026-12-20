// The Three.js city. Everything repeated is an InstancedMesh; building
// facades (windows, storefronts, lit offices) are drawn procedurally in the
// shader, so there are no textures to load. The frame loop writes straight
// into preallocated typed arrays: no allocation per frame.

import * as THREE from './vendor/three.module.js';
import { BLOCK_W, BLOCK_D, CITY_COLS, LOT, STREET, FLOOR_H, GROUND_EXTRA, lotOffset } from '../src/mapping.js';
import { buildCity, MATERIALS, rand01 } from '../src/city.js';

const GROW_MS = 600;
const SEA_Y = -0.32;
const ISLAND_MARGIN = 1.7;

const SKY = {
  day: { top: '#5f97d1', horizon: '#dfe9f2', sun: '#fff4dc', fog: '#dbe6ee', hemiSky: '#dcecff', hemiGround: '#a89a86', hemi: 0.9, sunI: 2.6, sunColor: '#fff1d6', exposure: 1.0, night: 0 },
  night: { top: '#050816', horizon: '#26336b', sun: '#9fb1ff', fog: '#141d42', hemiSky: '#7d8fe0', hemiGround: '#2a2c48', hemi: 1.1, sunI: 0.9, sunColor: '#a9bbff', exposure: 1.15, night: 1 },
};

/** Write a translate+scale matrix into a Float32Array at offset o (column-major). */
function writeTS(a, o, x, y, z, sx, sy, sz) {
  a[o] = sx; a[o + 1] = 0; a[o + 2] = 0; a[o + 3] = 0;
  a[o + 4] = 0; a[o + 5] = sy; a[o + 6] = 0; a[o + 7] = 0;
  a[o + 8] = 0; a[o + 9] = 0; a[o + 10] = sz; a[o + 11] = 0;
  a[o + 12] = x; a[o + 13] = y; a[o + 14] = z; a[o + 15] = 1;
}

function roundedRectShape(hx, hz, r) {
  const s = new THREE.Shape();
  s.moveTo(-hx + r, -hz);
  s.lineTo(hx - r, -hz); s.quadraticCurveTo(hx, -hz, hx, -hz + r);
  s.lineTo(hx, hz - r); s.quadraticCurveTo(hx, hz, hx - r, hz);
  s.lineTo(-hx + r, hz); s.quadraticCurveTo(-hx, hz, -hx, hz - r);
  s.lineTo(-hx, -hz + r); s.quadraticCurveTo(-hx, -hz, -hx + r, -hz);
  return s;
}

/** Inject procedural facades into MeshStandardMaterial. */
function facadeMaterial(uniforms) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.0 });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 aSize; attribute vec4 aParams;
        varying vec3 vLocal; varying vec3 vObjN; varying vec4 vParams; varying vec3 vSize;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vLocal = vec3(transformed.x * aSize.x, transformed.y * aSize.y, transformed.z * aSize.z);
        vObjN = normal; vParams = aParams; vSize = aSize;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uNight; uniform vec3 uWin[4]; uniform vec3 uLit; uniform vec3 uRoof; uniform vec3 uShop;
        varying vec3 vLocal; varying vec3 vObjN; varying vec4 vParams; varying vec3 vSize;
        float h12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float winMask = 0.0; float litMask = 0.0; float isGlass = 0.0;
        int matId = int(vParams.x + 0.5);
        float kind = vParams.y;
        if (vObjN.y > 0.5) {
          diffuseColor.rgb = uRoof;
        } else if (abs(vObjN.y) < 0.5 && kind != 1.0) {
          bool alongZ = abs(vObjN.x) > 0.5;
          float u = alongZ ? vLocal.z : vLocal.x;
          float halfW = (alongZ ? vSize.z : vSize.x) * 0.5;
          float yAbs = vParams.w + vLocal.y;
          isGlass = (matId == 0 || kind == 2.0) ? 1.0 : 0.0;
          float colW = isGlass > 0.5 ? 0.075 : 0.095;
          float fu = (u + halfW) / colW;
          float col = floor(fu); float fx = fract(fu);
          bool edge = abs(u) > halfW - 0.025;
          if (yAbs < ${(GROUND_EXTRA + FLOOR_H).toFixed(3)}) {
            float gy = yAbs / ${(GROUND_EXTRA + FLOOR_H).toFixed(3)};
            winMask = (!edge && gy > 0.08 && gy < 0.82 && fract(fu * 0.5) > 0.08) ? 1.0 : 0.0;
            litMask = h12(vec2(col, vParams.z)) < 0.75 ? 1.0 : 0.0;
            diffuseColor.rgb = mix(diffuseColor.rgb, uShop, winMask);
          } else {
            float fv = (yAbs - ${GROUND_EXTRA.toFixed(3)}) / ${FLOOR_H.toFixed(3)};
            float fl = floor(fv); float fy = fract(fv);
            if (isGlass > 0.5) {
              winMask = (!edge && fx > 0.05 && fx < 0.95 && fy > 0.16 && fy < 0.94) ? 1.0 : 0.0;
            } else {
              winMask = (!edge && fx > 0.24 && fx < 0.76 && fy > 0.24 && fy < 0.8) ? 1.0 : 0.0;
              if (fy < 0.07) diffuseColor.rgb *= 0.82;
            }
            float r = h12(vec2(col * 1.7 + vParams.z, fl * 3.1 + (alongZ ? 7.0 : 0.0)));
            litMask = r < 0.3 ? (0.55 + 0.45 * fract(r * 37.0)) : 0.0;
            vec3 winCol = kind == 2.0 ? uWin[0] : uWin[matId];
            diffuseColor.rgb = mix(diffuseColor.rgb, winCol, winMask);
          }
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.08, winMask * mix(0.6, 1.0, isGlass));`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor = mix(metalnessFactor, 0.85, winMask * isGlass * (1.0 - uNight));`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec3 litTone = mix(uLit, vec3(0.78, 0.88, 1.0), step(0.8, fract(litMask * 13.0)));
        totalEmissiveRadiance += litTone * winMask * litMask * uNight * 1.6;`);
  };
  mat.customProgramCacheKey = () => 'isleforge-facade-v1';
  return mat;
}

export class CityScene {
  constructor(canvas, world, themes, { reducedMotion = false, lowPower = false } = {}) {
    this.world = world;
    this.themes = themes; // { day, night }
    this.reducedMotion = reducedMotion;
    this.specs = buildCity(world);
    this.visibleWeeks = world.weeks;
    this.weekGrowth = new Float32Array(world.weeks).fill(1);
    this.weekGrowStart = new Float64Array(world.weeks);
    this.time = 0;
    this.hx = (CITY_COLS * BLOCK_W) / 2;
    this.hz = (world.rows * BLOCK_D) / 2;

    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(lowPower ? 1.5 : 2, window.devicePixelRatio || 1));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.3, 600);
    this.scene.fog = new THREE.Fog(0xffffff, 70, 220);

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1);
    this.sun = new THREE.DirectionalLight(0xffffff, 2);
    this.sun.position.set(-26, 34, 18);
    this.sun.castShadow = true;
    const sz = lowPower ? 1024 : 2048;
    this.sun.shadow.mapSize.set(sz, sz);
    const sc = this.sun.shadow.camera;
    sc.left = -this.hx - 6; sc.right = this.hx + 6; sc.top = this.hz + 16; sc.bottom = -this.hz - 16;
    sc.near = 1; sc.far = 140;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.02;
    this.scene.add(this.hemi, this.sun, this.sun.target);

    this.facadeUniforms = {
      uNight: { value: 0 },
      uWin: { value: [new THREE.Color(), new THREE.Color(), new THREE.Color(), new THREE.Color()] },
      uLit: { value: new THREE.Color('#ffcf7a') },
      uRoof: { value: new THREE.Color() },
      uShop: { value: new THREE.Color('#2a3540') },
    };

    this.#buildSky();
    this.#buildGround();
    this.#buildBuildings();
    this.#buildTrees();
    this.#buildStreetLife();
    this.#buildStreaks();
    this.#buildCursor();

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.tmpV = new THREE.Vector3();
    this.setMode('day');
    this.updateMatrices(0);
  }

  // ---------- construction ----------

  #buildSky() {
    this.skyUniforms = { uTop: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uSun: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3(-26, 34, 18).normalize() } };
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: this.skyUniforms,
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uSun; uniform vec3 uSunDir; varying vec3 vDir;
        void main(){ float h = clamp(vDir.y, 0.0, 1.0); vec3 c = mix(uHorizon, uTop, pow(h, 0.55));
        float s = max(dot(normalize(vDir), uSunDir), 0.0); c += uSun * (pow(s, 600.0) * 2.0 + pow(s, 12.0) * 0.18);
        gl_FragColor = vec4(c, 1.0); }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), skyMat);
    this.scene.add(this.sky);
    // Environment maps for reflections on glass and water: one per mode, made once.
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envScene = new THREE.Scene();
    this.envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), skyMat));
    this.envMaps = {};
  }

  #envFor(mode) {
    if (!this.envMaps[mode]) this.envMaps[mode] = this.pmrem.fromScene(this.envScene, 0.02).texture;
    return this.envMaps[mode];
  }

  #buildGround() {
    const { hx, hz } = this;
    this.waterMat = new THREE.MeshStandardMaterial({ roughness: 0.22, metalness: 0.1 });
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), this.waterMat);
    sea.rotation.x = -Math.PI / 2; sea.position.y = SEA_Y;
    sea.receiveShadow = true;
    this.scene.add(sea);

    const mk = (ex, ez, rad, depth, y, mat) => {
      const g = new THREE.ExtrudeGeometry(roundedRectShape(ex, ez, rad), { depth, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.12, bevelSegments: 2, curveSegments: 8 });
      g.rotateX(Math.PI / 2);
      const m = new THREE.Mesh(g, mat);
      m.position.y = y; m.receiveShadow = true;
      this.scene.add(m);
      return m;
    };
    this.sandMat = new THREE.MeshStandardMaterial({ roughness: 1 });
    this.landMat = new THREE.MeshStandardMaterial({ roughness: 0.95 });
    mk(hx + ISLAND_MARGIN + 0.9, hz + ISLAND_MARGIN + 0.8, 2.6, 1.2, -0.22, this.sandMat);
    mk(hx + ISLAND_MARGIN, hz + ISLAND_MARGIN, 2, 1.4, -0.08, this.landMat);

    this.asphaltMat = new THREE.MeshStandardMaterial({ roughness: 0.92 });
    const ex = hx + STREET / 2; const ez = hz + STREET / 2;
    const road = new THREE.Mesh(new THREE.PlaneGeometry(ex * 2, ez * 2), this.asphaltMat);
    road.rotation.x = -Math.PI / 2; road.position.y = 0.002; road.receiveShadow = true;
    this.scene.add(road);

    const dashes = [];
    for (let k = 0; k <= this.world.rows; k++) {
      const z = -hz + k * BLOCK_D;
      for (let x = -ex + 0.3; x < ex - 0.3; x += 0.7) dashes.push([x, z, 0.32, 0.04]);
    }
    for (let k = 0; k <= CITY_COLS; k++) {
      const x = -hx + k * BLOCK_W;
      for (let z = -ez + 0.3; z < ez - 0.3; z += 0.7) dashes.push([x, z, 0.04, 0.32]);
    }
    this.laneMat = new THREE.MeshStandardMaterial({ roughness: 0.6 });
    const dashMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), this.laneMat, dashes.length);
    const a = dashMesh.instanceMatrix.array;
    dashes.forEach(([x, z, w, d], i) => writeTS(a, i * 16, x, 0.006, z, w, 1, d));
    dashMesh.receiveShadow = true;
    this.scene.add(dashMesh);

    this.walkMat = new THREE.MeshStandardMaterial({ roughness: 0.9 });
    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const blocks = this.world.blocks;
    const walk = new THREE.InstancedMesh(box, this.walkMat, blocks.length);
    blocks.forEach((b, i) => writeTS(walk.instanceMatrix.array, i * 16, b.x, 0, b.z, 4 * LOT + 0.25, 0.04, 2 * LOT + 0.25));
    walk.receiveShadow = true;
    this.scene.add(walk);

    const tileAt = new Map(this.world.tiles.map((t, i) => [`${t.week}:${t.dow}`, i]));
    const greens = []; const plazas = [];
    for (const b of blocks) {
      for (let slot = 0; slot < 8; slot++) {
        const o = lotOffset(slot);
        const i = tileAt.get(`${b.week}:${slot}`);
        if (slot === 7) plazas.push([b.x + o.dx, b.z + o.dz]);
        else if (i === undefined || this.specs[i].typology === 'park') greens.push([b.x + o.dx, b.z + o.dz]);
      }
    }
    this.grassMat = new THREE.MeshStandardMaterial({ roughness: 1 });
    this.plazaMat = new THREE.MeshStandardMaterial({ roughness: 0.8 });
    const grass = new THREE.InstancedMesh(box, this.grassMat, Math.max(1, greens.length));
    grass.count = greens.length;
    greens.forEach(([x, z], i) => writeTS(grass.instanceMatrix.array, i * 16, x, 0.04, z, 0.92, 0.012, 0.92));
    grass.receiveShadow = true;
    const plaza = new THREE.InstancedMesh(box, this.plazaMat, plazas.length);
    plazas.forEach(([x, z], i) => writeTS(plaza.instanceMatrix.array, i * 16, x, 0.04, z, 0.92, 0.01, 0.92));
    plaza.receiveShadow = true;
    this.scene.add(grass, plaza);

    // Invisible lot boxes, used only for picking parks.
    this.lotPick = new THREE.InstancedMesh(box, new THREE.MeshBasicMaterial(), this.world.tiles.length);
    this.world.tiles.forEach((t, i) => writeTS(this.lotPick.instanceMatrix.array, i * 16, t.x, 0, t.z, 0.92, 0.3, 0.92));
    this.lotPick.visible = false;
    this.scene.add(this.lotPick);
  }

  #buildBuildings() {
    const parts = []; const owner = [];
    const spires = []; const aviation = [];
    this.specs.forEach((s, i) => {
      for (const p of s.parts) { parts.push(p); owner.push(i); }
      if (s.spire) spires.push({ ...s.spire, owner: i });
      for (const av of s.aviation) aviation.push({ ...av, owner: i });
    });
    this.parts = parts; this.partOwner = Int32Array.from(owner);
    const n = Math.max(1, parts.length);
    const geo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const size = new Float32Array(n * 3); const params = new Float32Array(n * 4);
    parts.forEach((p, k) => {
      const s = this.specs[owner[k]];
      size.set([p.w, p.h, p.d], k * 3);
      const kind = p.kind === 'solid' ? 1 : p.kind === 'crown' ? 2 : 0;
      params.set([MATERIALS.indexOf(s.material), kind, rand01(this.world.tiles[owner[k]].date, 'seed') * 97, p.y], k * 4);
    });
    geo.setAttribute('aSize', new THREE.InstancedBufferAttribute(size, 3));
    geo.setAttribute('aParams', new THREE.InstancedBufferAttribute(params, 4));
    this.facadeMat = facadeMaterial(this.facadeUniforms);
    this.buildings = new THREE.InstancedMesh(geo, this.facadeMat, n);
    this.buildings.count = parts.length;
    this.buildings.castShadow = true; this.buildings.receiveShadow = true;
    this.buildings.setColorAt(0, new THREE.Color());
    this.scene.add(this.buildings);

    this.spires = spires;
    this.spireMat = new THREE.MeshStandardMaterial({ metalness: 0.9, roughness: 0.25 });
    this.spireMesh = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 10).translate(0, 0.5, 0), this.spireMat, Math.max(1, spires.length));
    this.spireMesh.count = spires.length; this.spireMesh.castShadow = true;
    this.scene.add(this.spireMesh);

    this.aviation = aviation;
    this.aviationMat = new THREE.MeshBasicMaterial({ color: 0xff3b30, transparent: true });
    this.aviationMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.045, 8, 6), this.aviationMat, Math.max(1, aviation.length));
    this.aviationMesh.count = aviation.length;
    this.scene.add(this.aviationMesh);
  }

  #buildTrees() {
    const trees = [];
    this.specs.forEach((s, i) => s.trees.forEach((t) => trees.push({ ...t, owner: i })));
    // Lots with no day (the start of the first week, empty blocks at the end) are parks too.
    const used = new Set(this.world.tiles.map((t) => `${t.week}:${t.dow}`));
    for (const b of this.world.blocks) {
      for (let slot = 0; slot < 7; slot++) {
        if (used.has(`${b.week}:${slot}`)) continue;
        const o = lotOffset(slot);
        for (let k = 0; k < 3; k++) {
          trees.push({ x: b.x + o.dx + (rand01(`${b.week}a${slot}`, k) - 0.5) * 0.7, z: b.z + o.dz + (rand01(`${b.week}b${slot}`, k) - 0.5) * 0.7, s: 0.18 + rand01(`s${b.week}`, k + slot) * 0.1, owner: -1 });
        }
      }
    }
    this.trees = trees;
    const n = Math.max(1, trees.length);
    this.trunkMat = new THREE.MeshStandardMaterial({ roughness: 1 });
    this.canopyMat = new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true });
    this.trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.16, 1, 6).translate(0, 0.5, 0), this.trunkMat, n);
    this.canopies = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), this.canopyMat, n);
    this.trunks.count = this.canopies.count = trees.length;
    this.trunks.castShadow = this.canopies.castShadow = true;
    this.canopies.receiveShadow = true;
    this.canopies.setColorAt(0, new THREE.Color());
    this.scene.add(this.trunks, this.canopies);
  }

  #buildStreetLife() {
    const { hx, hz } = this;
    const ex = hx + STREET / 2; const ez = hz + STREET / 2;
    const cars = [];
    for (let k = 0; k <= this.world.rows; k++) {
      const z = -hz + k * BLOCK_D;
      for (const [lane, dir] of [[-0.2, 1], [0.2, -1]]) {
        for (let i = 0; i < 5; i++) cars.push({ axis: 0, line: z + lane, dir, speed: 0.0011 + rand01(`v${k}${lane}`, i) * 0.0012, phase: rand01(`p${k}${lane}`, i) * 2 * ex, len: 2 * ex });
      }
    }
    for (let k = 0; k <= CITY_COLS; k += 2) {
      const x = -hx + k * BLOCK_W;
      for (const [lane, dir] of [[-0.2, -1], [0.2, 1]]) {
        for (let i = 0; i < 2; i++) cars.push({ axis: 1, line: x + lane, dir, speed: 0.001 + rand01(`w${k}${lane}`, i) * 0.001, phase: rand01(`q${k}${lane}`, i) * 2 * ez, len: 2 * ez });
      }
    }
    this.cars = cars;
    this.carMat = new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.5 });
    this.carMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), this.carMat, cars.length);
    this.carMesh.castShadow = true;
    const palette = ['#d9dde2', '#2b2f36', '#b3261e', '#2f5fa8', '#e2b33c', '#8a9096', '#f2f2f0'];
    const c = new THREE.Color();
    cars.forEach((car, i) => this.carMesh.setColorAt(i, c.set(palette[Math.floor(rand01('car', i) * palette.length)])));
    this.headMat = new THREE.MeshBasicMaterial({ color: 0xfff2c4 });
    this.heads = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), this.headMat, cars.length);
    this.scene.add(this.carMesh, this.heads);
  }

  #buildStreaks() {
    this.lampTiles = this.world.tiles.filter((t) => t.currentStreak);
    const n = Math.max(1, this.lampTiles.length);
    this.poleMat = new THREE.MeshStandardMaterial({ color: 0x3b4048, metalness: 0.6, roughness: 0.4 });
    this.lampHeadMat = new THREE.MeshBasicMaterial();
    this.poolMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    this.poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.018, 0.024, 1, 6).translate(0, 0.5, 0), this.poleMat, n);
    this.lampHeads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.06, 10, 8), this.lampHeadMat, n);
    this.pools = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2), this.poolMat, n);
    this.poles.count = this.lampHeads.count = this.pools.count = this.lampTiles.length;
    this.poles.castShadow = true;
    this.scene.add(this.poles, this.lampHeads, this.pools);

    const ls = this.world.tiles.filter((t) => t.longestStreak);
    this.rail = null;
    if (ls.length >= 2) {
      const pts = ls.map((t) => new THREE.Vector3(t.x, 0.62, t.z + 0.55));
      const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.2);
      this.railMat = new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0.4 });
      this.rail = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(24, ls.length * 10), 0.045, 8, false), this.railMat);
      this.rail.castShadow = true;
      this.rail.userData.lastWeek = ls.at(-1).week;
      this.scene.add(this.rail);
      this.pylons = new THREE.InstancedMesh(new THREE.BoxGeometry(0.05, 1, 0.05).translate(0, 0.5, 0), this.poleMat, ls.length);
      ls.forEach((t, i) => writeTS(this.pylons.instanceMatrix.array, i * 16, t.x, 0.04, t.z + 0.55, 1, 0.58, 1));
      this.pylons.castShadow = true;
      this.scene.add(this.pylons);
    }
  }

  #buildCursor() {
    const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0));
    this.cursor = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true }));
    this.cursor.renderOrder = 10;
    this.cursor.visible = false;
    this.scene.add(this.cursor);
  }

  // ---------- state ----------

  setMode(mode) {
    this.mode = mode;
    const p = SKY[mode];
    const th = mode === 'day' ? this.themes.day : this.themes.night;
    this.skyUniforms.uTop.value.set(p.top);
    this.skyUniforms.uHorizon.value.set(p.horizon);
    this.skyUniforms.uSun.value.set(p.sun);
    this.scene.environment = this.#envFor(mode);
    this.scene.environmentIntensity = mode === 'day' ? 0.9 : 0.6;
    this.scene.fog.color.set(p.fog);
    this.hemi.color.set(p.hemiSky); this.hemi.groundColor.set(p.hemiGround); this.hemi.intensity = p.hemi;
    this.sun.color.set(p.sunColor); this.sun.intensity = p.sunI;
    this.renderer.toneMappingExposure = p.exposure;

    this.waterMat.color.set(th.waterDeep).multiplyScalar(0.8);
    this.sandMat.color.set(th.sand);
    this.landMat.color.set(th.ground);
    this.asphaltMat.color.set(th.asphalt);
    this.laneMat.color.set(th.lane);
    this.walkMat.color.set(th.sidewalk);
    this.grassMat.color.set(th.grass);
    this.plazaMat.color.set(th.sidewalk).lerp(new THREE.Color('#ffffff'), 0.2);
    this.trunkMat.color.set(th.trunk);
    this.spireMat.color.set(th.spire);

    const u = this.facadeUniforms;
    u.uNight.value = p.night;
    MATERIALS.forEach((m, i) => u.uWin.value[i].set(th.materials[m].win));
    u.uRoof.value.set(th.roof);
    u.uLit.value.set(th.litWindow);

    const c = new THREE.Color();
    this.parts.forEach((part, k) => {
      const s = this.specs[this.partOwner[k]];
      const col = part.kind === 'solid' ? th.plant : th.materials[part.kind === 'crown' ? 'glass' : s.material].wall;
      this.buildings.setColorAt(k, c.set(col));
    });
    if (this.buildings.instanceColor) this.buildings.instanceColor.needsUpdate = true;
    this.trees.forEach((t, i) => this.canopies.setColorAt(i, c.set(th.trees[Math.floor(rand01('tree', i) * th.trees.length)])));
    if (this.canopies.instanceColor) this.canopies.instanceColor.needsUpdate = true;

    const night = p.night > 0.5;
    this.lampHeadMat.color.set(night ? th.lamp : '#d9d4c3');
    this.poolMat.color.set(th.lamp);
    this.poolMat.opacity = night ? 0.45 : 0;
    this.headMat.color.set(night ? '#fff2c4' : '#c9ced4');
    if (this.rail) {
      this.railMat.color.set(th.rail);
      this.railMat.emissive.set(th.rail);
      this.railMat.emissiveIntensity = night ? 0.7 : 0.1;
    }
    this.cursor.material.color.set(night ? '#ffffff' : '#10161f');
  }

  /** Show weeks [0, n). Newly revealed weeks grow in unless motion is reduced. */
  setVisibleWeeks(n, now = performance.now()) {
    const prev = this.visibleWeeks;
    this.visibleWeeks = n;
    for (let w = 0; w < this.weekGrowth.length; w++) {
      if (w >= n) this.weekGrowth[w] = 0;
      else if (w >= prev && !this.reducedMotion) { this.weekGrowth[w] = 0; this.weekGrowStart[w] = now + (w - prev) * 55; }
      else if (w >= prev) this.weekGrowth[w] = 1;
    }
    const tiles = this.world.tiles;
    const firstHidden = (list, weekOf) => { let k = 0; while (k < list.length && weekOf(list[k], k) < n) k++; return k; };
    this.buildings.count = firstHidden(this.parts, (_, k) => tiles[this.partOwner[k]].week);
    this.spireMesh.count = firstHidden(this.spires, (s) => tiles[s.owner].week);
    this.aviationMesh.count = firstHidden(this.aviation, (a) => tiles[a.owner].week);
    // Day trees come first (chronological); the filler parks show only with the full year.
    let tc = 0;
    while (tc < this.trees.length && (this.trees[tc].owner < 0 ? n >= this.world.weeks : tiles[this.trees[tc].owner].week < n)) tc++;
    this.trunks.count = this.canopies.count = tc;
    this.lotPick.count = firstHidden(tiles, (t) => t.week);
    const lc = firstHidden(this.lampTiles, (t) => t.week);
    this.poles.count = this.lampHeads.count = this.pools.count = lc;
    if (this.rail) { this.rail.visible = this.rail.userData.lastWeek < n; this.pylons.visible = this.rail.visible; }
  }

  get growing() {
    for (let w = 0; w < this.visibleWeeks; w++) if (this.weekGrowth[w] < 1) return true;
    return false;
  }

  /** Update animated instances for time t (ms). Allocation-free. */
  updateMatrices(t) {
    const animate = !this.reducedMotion;
    const g = this.weekGrowth; const tiles = this.world.tiles;
    if (animate) {
      for (let w = 0; w < this.visibleWeeks; w++) {
        if (g[w] < 1 && t >= this.weekGrowStart[w]) g[w] = Math.min(1, (t - this.weekGrowStart[w]) / GROW_MS);
      }
    }
    const ease = (x) => 1 - (1 - x) ** 3;

    const ba = this.buildings.instanceMatrix.array;
    for (let k = 0; k < this.parts.length; k++) {
      const p = this.parts[k]; const e = ease(g[tiles[this.partOwner[k]].week]);
      writeTS(ba, k * 16, p.x, p.y * e, p.z, p.w, Math.max(0.0001, p.h * e), p.d);
    }
    this.buildings.instanceMatrix.needsUpdate = true;

    const sa = this.spireMesh.instanceMatrix.array;
    for (let k = 0; k < this.spires.length; k++) {
      const s = this.spires[k]; const e = ease(g[tiles[s.owner].week]);
      writeTS(sa, k * 16, s.x, s.y * e, s.z, s.r, Math.max(0.0001, s.h * e), s.r);
    }
    this.spireMesh.instanceMatrix.needsUpdate = true;

    const aa = this.aviationMesh.instanceMatrix.array;
    for (let k = 0; k < this.aviation.length; k++) {
      const av = this.aviation[k]; const e = ease(g[tiles[av.owner].week]);
      writeTS(aa, k * 16, av.x, av.y * e + 0.04, av.z, e, e, e);
    }
    this.aviationMesh.instanceMatrix.needsUpdate = true;
    const night = this.mode === 'night';
    this.aviationMat.opacity = animate ? (Math.sin(t * 0.004) > 0.6 ? 1 : (night ? 0.18 : 0.35)) : 1;

    const ta = this.trunks.instanceMatrix.array; const ca = this.canopies.instanceMatrix.array;
    for (let k = 0; k < this.trees.length; k++) {
      const tr = this.trees[k];
      const e = tr.owner < 0 ? 1 : ease(g[tiles[tr.owner].week]);
      const sway = animate ? Math.sin(t * 0.0012 + k) * 0.01 : 0;
      writeTS(ta, k * 16, tr.x, 0.05, tr.z, tr.s * 0.35, tr.s * 1.3 * e, tr.s * 0.35);
      writeTS(ca, k * 16, tr.x + sway, 0.05 + tr.s * 1.6 * e, tr.z, tr.s * e, tr.s * 1.15 * e, tr.s * e);
    }
    this.trunks.instanceMatrix.needsUpdate = true;
    this.canopies.instanceMatrix.needsUpdate = true;

    const pa = this.poles.instanceMatrix.array; const la = this.lampHeads.instanceMatrix.array; const qa = this.pools.instanceMatrix.array;
    for (let k = 0; k < this.lampTiles.length; k++) {
      const tl = this.lampTiles[k]; const e = ease(g[tl.week]);
      const x = tl.x + 0.42; const z = tl.z + 0.5;
      writeTS(pa, k * 16, x, 0.04, z, 1, 0.46 * e, 1);
      writeTS(la, k * 16, x, 0.04 + 0.48 * e, z, e, e, e);
      writeTS(qa, k * 16, x, 0.047, z, 0.42 * e, 1, 0.42 * e);
    }
    this.poles.instanceMatrix.needsUpdate = true;
    this.lampHeads.instanceMatrix.needsUpdate = true;
    this.pools.instanceMatrix.needsUpdate = true;

    const cm = this.carMesh.instanceMatrix.array; const hm = this.heads.instanceMatrix.array;
    for (let k = 0; k < this.cars.length; k++) {
      const c = this.cars[k];
      const d = ((c.phase + (animate ? t * c.speed : 0)) % c.len) - c.len / 2;
      const along = d * c.dir;
      const x = c.axis === 0 ? along : c.line; const z = c.axis === 0 ? c.line : along;
      writeTS(cm, k * 16, x, 0.01, z, c.axis === 0 ? 0.3 : 0.15, 0.1, c.axis === 0 ? 0.15 : 0.3);
      const fx = c.axis === 0 ? x + c.dir * 0.152 : x; const fz = c.axis === 0 ? z : z + c.dir * 0.152;
      writeTS(hm, k * 16, fx, 0.06, fz, c.axis === 0 ? 0.01 : 0.11, 0.025, c.axis === 0 ? 0.11 : 0.01);
    }
    this.carMesh.instanceMatrix.needsUpdate = true;
    this.heads.instanceMatrix.needsUpdate = true;

    if (this.rail && night && animate) this.railMat.emissiveIntensity = 0.65 + Math.sin(t * 0.002) * 0.15;
  }

  // ---------- interaction ----------

  /** Bounds of what a tile shows: the building, or the lot for parks. */
  boundsOf(tile) {
    const s = this.specs[tile.index];
    if (s.typology === 'park' || !s.footprint.w) return { x: tile.x, z: tile.z, w: 0.94, d: 0.94, h: 0.3 };
    return { x: s.footprint.x, z: s.footprint.z, w: s.footprint.w + 0.04, d: s.footprint.d + 0.04, h: s.height + 0.04 };
  }

  setCursor(tile) {
    this.cursorTile = tile;
    this.cursor.visible = Boolean(tile);
    if (tile) {
      const b = this.boundsOf(tile);
      this.cursor.position.set(b.x, 0, b.z);
      this.cursor.scale.set(b.w, b.h, b.d);
    }
  }

  pick(clientX, clientY) {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    this.buildings.computeBoundingSphere();
    const hb = this.raycaster.intersectObject(this.buildings, false);
    this.lotPick.computeBoundingSphere();
    const hl = this.raycaster.intersectObject(this.lotPick, false);
    const b = hb[0]; const l = hl[0];
    if (b && (!l || b.distance <= l.distance + 0.5)) return this.world.tiles[this.partOwner[b.instanceId]];
    return l ? this.world.tiles[l.instanceId] : null;
  }

  screenOf(tile) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const b = this.boundsOf(tile);
    this.tmpV.set(b.x, b.h + 0.15, b.z).project(this.camera);
    return { x: ((this.tmpV.x + 1) / 2) * r.width, y: ((1 - this.tmpV.y) / 2) * r.height };
  }

  resize(w, h) {
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }

  /** Home view that fits the city at a given extra yaw; portrait screens turn 90°. */
  fitView(yaw = 0) {
    const portrait = this.camera.aspect < 0.9;
    const theta = (portrait ? Math.PI / 2 : 0) + yaw;
    const hx = this.hx + ISLAND_MARGIN + 0.8; const hz = this.hz + ISLAND_MARGIN + 0.8;
    const c = Math.abs(Math.cos(theta)); const s = Math.abs(Math.sin(theta));
    const across = hx * c + hz * s; // half-width on screen
    const along = hx * s + hz * c; // half-depth (foreshortened)
    const vHalf = Math.tan((this.camera.fov * Math.PI) / 360);
    const hHalf = vHalf * this.camera.aspect;
    const radius = Math.max(across / hHalf, (along * 0.75) / vHalf) * 0.9;
    return { radius: Math.min(120, Math.max(20, radius)), theta };
  }

  render(t) {
    this.time = t;
    this.updateMatrices(t);
    this.renderer.render(this.scene, this.camera);
  }
}
