// src/lib/game/scenery.js  [codebase: waterfront-racer]
// Builds the world: road, kerbs, barriers, fences, ground, harbour, buildings,
// 1990s waterfront landmarks, trees, hills, start gantry.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TRACK_WIDTH as W, SAMPLES, J, LANE, onLand, pointInPoly } from './track.js';
import { AERIAL, AERIAL_BOUNDS, WATER, BUILDINGS, AERIAL88, COVER88 } from './geodata.js';
import { TERRAIN_EXTENT, TERRAIN_FAR } from './terrain.js';
import { buildTracedCity } from './citybuild.js';
import { buildCrowd } from './crowd.js';
import { makeWater, makeRockWall, plantTrees, streetTreeGeometry, pohutukawaGeometry, cabbageTreeGeometry, makeSky } from './nature.js';

const S = AERIAL.metresPerPx;
const PX = (u, v) => [(v - AERIAL.v0) * S, -(u - AERIAL.u0) * S];

// ---------- small helpers --------------------------------------------------
function rng(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
let rand = rng(1996);
const pick = (arr) => arr[Math.floor(rand() * arr.length)];

function canvasTex(w, h, draw, repeat = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** Shape in the x/z plane → flat mesh at height y. */
function flatShape(points, y, material) {
  const shape = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, -z)));
  const g = new THREE.ShapeGeometry(shape);
  g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, material);
  m.position.y = y;
  m.receiveShadow = true;
  return m;
}

/** Ribbon following the track between two lateral offsets. */
function ribbon(T, latA, latB, y, vScale, from = 0, to = SAMPLES, step = 1) {
  const pos = [];
  const uv = [];
  const idx = [];
  let n = 0;
  for (let k = from; k <= to; k += step) {
    const i = k % SAMPLES;
    const p = T.samples[i];
    const nm = T.normals[i];
    pos.push(p.x + nm.x * latA, y, p.z + nm.z * latA, p.x + nm.x * latB, y, p.z + nm.z * latB);
    const v = (k * T.ds) / vScale;
    uv.push(0, v, 1, v);
    if (n > 0) {
      const a = (n - 1) * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    n++;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // make sure faces point up / toward the track
  return g;
}

/** Vertical wall ribbon at a lateral offset. */
function wallRibbon(T, lat, y0, y1, vScale, step = 2) {
  const pos = [];
  const uv = [];
  const idx = [];
  let n = 0;
  for (let k = 0; k <= SAMPLES; k += step) {
    const i = k % SAMPLES;
    const p = T.samples[i];
    const nm = T.normals[i];
    const x = p.x + nm.x * lat;
    const z = p.z + nm.z * lat;
    pos.push(x, y0, z, x, y1, z);
    const v = (k * T.ds) / vScale;
    uv.push(v, 0, v, 1);
    if (n > 0) {
      const a = (n - 1) * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
    n++;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ---------- textures ---------------------------------------------------------
const asphaltTex = () =>
  canvasTex(128, 512, (g, w, h) => {
    g.fillStyle = '#3a3b3d';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 6000; i++) {
      const c = 40 + Math.random() * 40;
      g.fillStyle = `rgb(${c},${c},${c + 2})`;
      g.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5);
    }
    // worn edge lines + city lane dashes (it's a public road the rest of the year)
    g.fillStyle = '#d8d8cc';
    g.fillRect(4, 0, 3, h);
    g.fillRect(w - 7, 0, 3, h);
    g.fillStyle = 'rgba(220,220,200,0.55)';
    g.fillRect(w / 2 - 1.5, 0, 3, h * 0.45);
    // rubber line
    g.fillStyle = 'rgba(15,15,15,0.35)';
    g.fillRect(w * 0.3, 0, w * 0.4, h);
  });

const kerbTex = () =>
  canvasTex(32, 64, (g, w, h) => {
    g.fillStyle = '#c8102e';
    g.fillRect(0, 0, w, h / 2);
    g.fillStyle = '#f2f2f2';
    g.fillRect(0, h / 2, w, h / 2);
  });

const concreteTex = () =>
  canvasTex(256, 64, (g, w, h) => {
    g.fillStyle = '#dcdad2';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1500; i++) {
      const c = 185 + Math.random() * 55;
      g.fillStyle = `rgb(${c},${c},${c - 6})`;
      g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
    g.fillStyle = '#7d7a72';
    g.fillRect(0, 0, 2, h); // block joint every ~3 m
    g.fillRect(w / 2, 0, 2, h);
  });

const fenceTex = () =>
  canvasTex(64, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = 'rgba(200,205,210,1)';
    g.lineWidth = 2;
    for (let i = -w; i < w * 2; i += 12) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i + h, h);
      g.stroke();
      g.beginPath();
      g.moveTo(i + h, 0);
      g.lineTo(i, h);
      g.stroke();
    }
    g.fillStyle = '#888';
    g.fillRect(0, 0, 4, h); // post
  });

const checkerTex = () =>
  canvasTex(256, 32, (g, w, h) => {
    const s = 16;
    for (let x = 0; x < w; x += s)
      for (let y = 0; y < h; y += s) {
        g.fillStyle = ((x + y) / s) % 2 ? '#111' : '#eee';
        g.fillRect(x, y, s, s);
      }
  });

const bannerTex = (text, bg, fg) =>
  canvasTex(
    512,
    64,
    (g, w, h) => {
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
      g.fillStyle = fg;
      g.font = 'bold 40px Arial Black, Arial, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(text, w / 2, h / 2 + 2);
    },
    false
  );

// ---------- building geometry (merged, UV-scaled boxes) ----------------------

// ---------- main builder ----------------------------------------------------
export function buildScenery(scene, T, year = 1996, terrain = null) {
  rand = rng(1996);
  const out = { gantryLights: [] };
  const Y = {
    frankKitts: year >= 1990, // Frank Kitts Park
    library: year >= 1991,
    majestic: year >= 1991,
    civicSquare: year >= 1992,
    tePapa: year >= 1993,
    cityToSea: year >= 1994,
    arena: year >= 1995
  };

  // Ground height (game y) from the real terrain: 0 at the waterfront (≈2.5 m above sea level),
  // held flat for 40 m either side of the circuit and eased into the true slope beyond 120 m.
  const BASE = 2.5;
  const groundY = (x, z) => {
    const e = terrain?.elevation(x, z);
    if (e == null) return 0;
    const h = Math.max(0, e - BASE);
    if (h === 0) return 0;
    const d = T.distTo(x, z);
    const f = Math.min(1, Math.max(0, (d - 40) / 80));
    return h * f * f * (3 - 2 * f);
  };
  out.groundY = groundY;

  // --- sky, harbour, the 1993 aerial as ground, land beyond the photo ------
  out.sky = makeSky(scene);
  out.water = makeWater(scene, new THREE.Vector3(-160, 260, 120));
  const photo = {}; // the aerial texture + world→photo UV, reused for the raised park deck
  {
    const B = AERIAL_BOUNDS;
    const loader = new THREE.TextureLoader();
    const map = loader.load('/aerial/wellington-1993.jpg');
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const mask = loader.load('/aerial/wellington-1993-landmask.png');
    // world → photo: column u = -z/S + u0 (north), row v = x/S + v0 (east)
    const uvOf = (x, z) => [(-z / S + AERIAL.u0) / AERIAL.width, 1 - (x / S + AERIAL.v0) / AERIAL.height];
    photo.map = map;
    photo.uvOf = uvOf;
    // ground draped over the real terrain (flat along the circuit, rising into the hills)
    // the old photos only cover the flat land: where the ground climbs above this (game y), they stop,
    // and the terrain beyond (satellite with a Mapbox token, else coloured by height) takes over
    const PHOTO_MAX_Y = 10;
    const flat = (x, z) => groundY(x, z) <= PHOTO_MAX_Y;
    const sheet = (minX, maxX, minZ, maxZ, step, uvAt, mat, lift = 0, keep = null) => {
      const nx = Math.ceil((maxX - minX) / step) + 1;
      const nz = Math.ceil((maxZ - minZ) / step) + 1;
      const pos = new Float32Array(nx * nz * 3);
      const uv = uvAt ? new Float32Array(nx * nz * 2) : null;
      for (let j = 0; j < nz; j++)
        for (let i = 0; i < nx; i++) {
          const x = Math.min(maxX, minX + i * step);
          const z = Math.min(maxZ, minZ + j * step);
          const k = j * nx + i;
          pos.set([x, keep && !keep(x, z) ? -8 : groundY(x, z) + lift, z], k * 3);
          if (uv) uv.set(uvAt(x, z), k * 2);
        }
      const idx = [];
      for (let j = 0; j < nz - 1; j++)
        for (let i = 0; i < nx - 1; i++) {
          const a = j * nx + i;
          idx.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1);
        }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      if (uv) g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat);
      m.receiveShadow = true;
      scene.add(m);
      return m;
    };
    const ground = sheet(
      B.minX, B.maxX, B.minZ, B.maxZ, 5, uvOf,
      new THREE.MeshStandardMaterial({ map, alphaMap: mask, alphaTest: 0.5, roughness: 1, color: '#e4e2dc' }),
      -0.05,
      flat
    );
    photo.mats = [ground.material];

    // the 1988 frame: Te Aro, Chaffers St, Herd St, Clyde Quay and the OPT, beyond the 1993 photo
    {
      const A8 = AERIAL88;
      const map88 = loader.load('/aerial/wellington-1988.jpg');
      map88.colorSpace = THREE.SRGBColorSpace;
      map88.anisotropy = 8;
      const mask88 = loader.load('/aerial/wellington-1988-landmask.png');
      const w88 = A8.umax - A8.umin;
      const h88 = A8.vmax - A8.vmin;
      const uv88 = (x, z) => [(-z / S + AERIAL.u0 - A8.umin) / w88, 1 - (x / S + AERIAL.v0 - A8.vmin) / h88];
      const xs = COVER88.map((p) => p[0]);
      const zs = COVER88.map((p) => p[1]);
      const g88 = sheet(
        Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs), 5, uv88,
        new THREE.MeshStandardMaterial({ map: map88, alphaMap: mask88, alphaTest: 0.5, roughness: 1, color: '#e8e6e0' }),
        -0.07,
        flat
      );
      photo.mats.push(g88.material);
      photo.alt = [{ mat: g88.material, map: map88 }];
    }

    // everything beyond the photos (and the hills inside them): real terrain, draped with Mapbox
    // satellite when a token is set, else coloured by height
    {
      const E = TERRAIN_EXTENT;
      const step = 20;
      const sat = terrain?.imagery?.near;
      let mat;
      if (sat) {
        const tex = new THREE.CanvasTexture(sat.canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 8;
        mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 1 });
      } else mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
      const outer = sheet(E.minX, E.maxX, E.minZ, E.maxZ, step, sat ? (x, z) => sat.uvOf(x, z) : null, mat, -0.3);
      const p = outer.geometry.attributes.position;
      const col = new Float32Array(p.count * 3);
      const urban = new THREE.Color('#a8a296');
      const bush = new THREE.Color('#4f6a3b');
      const scrub = new THREE.Color('#6f7f4a');
      const c = new THREE.Color();
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const z = p.getZ(i);
        const e = terrain?.elevation(x, z);
        const inPhoto = (x > B.minX + 15 && x < B.maxX - 15 && z > B.minZ + 15 && z < B.maxZ - 15) || pointInPoly(x, z, COVER88);
        if (inPhoto && p.getY(i) <= PHOTO_MAX_Y - 1) {
          p.setY(i, -4); // flat land: the photos carry the ground here
          col.set([urban.r, urban.g, urban.b], i * 3);
          continue;
        }
        if (e == null || e < 0.6 || !onLand(x, z)) {
          // sea (or no data): sink it under the harbour surface
          if (e == null ? !onLand(x, z) : e < 0.6) p.setY(i, -4);
          c.copy(urban);
        } else {
          const t = Math.min(1, Math.max(0, (e - 25) / 90));
          c.copy(urban).lerp(e > 120 ? scrub : bush, t);
        }
        col.set([c.r, c.g, c.b], i * 3);
      }
      if (!sat) outer.geometry.setAttribute('color', new THREE.BufferAttribute(col, 3));
      outer.geometry.computeVertexNormals();
    }

    // the far ring: the hills round the harbour out to the Hutt, Eastbourne and the Orongorongos,
    // seen through haze. Coarse, and tucked under the near terrain where the two overlap.
    if (terrain?.hasHills) {
      const E = TERRAIN_EXTENT;
      const F = TERRAIN_FAR;
      const step = 160;
      const nx = Math.ceil((F.maxX - F.minX) / step) + 1;
      const nz = Math.ceil((F.maxZ - F.minZ) / step) + 1;
      const pos = new Float32Array(nx * nz * 3);
      const col = new Float32Array(nx * nz * 3);
      const urban = new THREE.Color('#a39d92');
      const bush = new THREE.Color('#4a6338');
      const scrub = new THREE.Color('#77804f');
      const tops = new THREE.Color('#8d8a62');
      const c = new THREE.Color();
      for (let j = 0; j < nz; j++)
        for (let i = 0; i < nx; i++) {
          const x = Math.min(F.maxX, F.minX + i * step);
          const z = Math.min(F.maxZ, F.minZ + j * step);
          const k = j * nx + i;
          const inside = x > E.minX + step && x < E.maxX - step && z > E.minZ + step && z < E.maxZ - step;
          const e = terrain.farElevation(x, z);
          let y;
          if (inside) y = -30;
          else if (e == null || e < 0.8) y = Math.min(-6, (e ?? -10) - 2.5);
          else y = e - 2.5 - 1.5;
          pos.set([x, y, z], k * 3);
          if (e == null || e < 0.8) c.copy(urban);
          else if (e < 40) c.copy(urban).lerp(scrub, e / 40);
          else if (e < 300) c.copy(scrub).lerp(bush, Math.min(1, (e - 40) / 120));
          else c.copy(bush).lerp(tops, Math.min(1, (e - 300) / 400));
          col.set([c.r, c.g, c.b], k * 3);
        }
      const idx = [];
      for (let j = 0; j < nz - 1; j++)
        for (let i = 0; i < nx - 1; i++) {
          const a = j * nx + i;
          idx.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1);
        }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      const fsat = terrain.imagery?.far;
      let fmat;
      if (fsat) {
        const uv = new Float32Array(nx * nz * 2);
        for (let j = 0; j < nz; j++)
          for (let i = 0; i < nx; i++)
            uv.set(fsat.uvOf(Math.min(F.maxX, F.minX + i * step), Math.min(F.maxZ, F.minZ + j * step)), (j * nx + i) * 2);
        g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        const tex = new THREE.CanvasTexture(fsat.canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        fmat = new THREE.MeshStandardMaterial({ map: tex, roughness: 1 });
      } else fmat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
      const m = new THREE.Mesh(g, fmat);
      m.name = 'far hills';
      scene.add(m);
    }

    // rock armour where the photo shows a rocky seawall (Frank Kitts, the Te Papa reclamation)
    const boxes = [
      [PX(1690, 1680), PX(2360, 1780)],
      [PX(1000, 2590), PX(1320, 2871)]
    ].map(([a, b]) => [Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1])]);
    const segs = [];
    for (const w of WATER)
      for (let i = 0; i < w.length; i++) {
        const p = w[i];
        const q = w[(i + 1) % w.length];
        const mx = (p[0] + q[0]) / 2;
        const mz = (p[1] + q[1]) / 2;
        if (boxes.some(([x0, x1, z0, z1]) => mx > x0 && mx < x1 && mz > z0 && mz < z1)) segs.push([p, q]);
      }
    makeRockWall(scene, segs, rand, onLand, (x, z) => T.distTo(x, z) > W / 2 + 2.5);
  }

  // --- road ----------------------------------------------------------------
  const asphalt = asphaltTex();
  const road = new THREE.Mesh(
    ribbon(T, -W / 2 - 0.4, W / 2 + 0.4, 0.02, 18),
    new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -16 })
  );
  road.receiveShadow = true;
  scene.add(road);

  // kerbs on the inside of corners
  const kerbMat = new THREE.MeshStandardMaterial({ map: kerbTex(), roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -20 });
  {
    const tight = new Uint8Array(SAMPLES);
    for (let i = 0; i < SAMPLES; i++)
      if (Math.abs(T.curvature[i]) > 1 / 70) for (let k = -12; k <= 12; k++) tight[(i + k + SAMPLES) % SAMPLES] = 1;
    let i = 0;
    while (i < SAMPLES) {
      if (!tight[i]) {
        i++;
        continue;
      }
      const start = i;
      let sum = 0;
      while (i < SAMPLES && tight[i]) sum += T.curvature[i++];
      const side = Math.sign(sum) || 1; // + = right turn → inside is right
      const g =
        side > 0 ? ribbon(T, W / 2 - 1.1, W / 2 + 0.3, 0.045, 3, start, i) : ribbon(T, -W / 2 - 0.3, -W / 2 + 1.1, 0.045, 3, start, i);
      const m = new THREE.Mesh(g, kerbMat);
      m.receiveShadow = true;
      scene.add(m);
    }
  }

  // start/finish line + grid slots
  {
    const p = T.samples[0];
    const t = T.tangents[0];
    const line = new THREE.Mesh(
      new THREE.PlaneGeometry(W, 1.6),
      new THREE.MeshStandardMaterial({ map: checkerTex(), roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -24 })
    );
    line.rotation.x = -Math.PI / 2;
    line.rotation.z = Math.atan2(t.x, t.z);
    line.position.set(p.x, 0.05, p.z);
    scene.add(line);

    const slotMat = new THREE.MeshBasicMaterial({ color: '#e8e8e0', polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -24 });
    for (let k = 0; k < 8; k++) {
      const d = -10 - k * 8;
      const i = Math.floor(((d + T.length) % T.length) / T.ds);
      const off = k % 2 ? 3 : -3;
      const q = T.samples[i];
      const n = T.normals[i];
      const slot = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.3), slotMat);
      slot.rotation.x = -Math.PI / 2;
      slot.rotation.z = Math.atan2(T.tangents[i].x, T.tangents[i].z);
      slot.position.set(q.x + n.x * off, 0.05, q.z + n.z * off);
      scene.add(slot);
    }

    // start gantry with 5 lights
    const heading = Math.atan2(t.x, t.z);
    const gantry = new THREE.Group();
    const steel = new THREE.MeshStandardMaterial({ color: '#2b2f36', roughness: 0.6, metalness: 0.4 });
    const postG = new THREE.BoxGeometry(0.5, 7, 0.5);
    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(postG, steel);
      post.position.set(s * (W / 2 + 1.6), 3.5, 0);
      gantry.add(post);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(W + 3.6, 1.4, 0.6), steel);
    beam.position.y = 6.6;
    gantry.add(beam);
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(W + 3, 1.2),
      new THREE.MeshBasicMaterial({ map: bannerTex('WELLINGTON STREET RACE', '#0b2a6b', '#ffd200') })
    );
    sign.position.set(0, 6.6, -0.31);
    sign.rotation.y = Math.PI;
    gantry.add(sign);
    for (let k = 0; k < 5; k++) {
      const mat = new THREE.MeshStandardMaterial({ color: '#220000', emissive: '#000000' });
      const l = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.2, 16), mat);
      l.rotation.x = Math.PI / 2;
      l.position.set((k - 2) * 1.2, 6.6, -0.4);
      gantry.add(l);
      out.gantryLights.push(mat);
    }
    gantry.position.set(p.x, 0, p.z);
    gantry.rotation.y = heading;
    scene.add(gantry);
  }

  // --- concrete barriers + catch fences ------------------------------------
  const concrete = concreteTex();
  const wallMat = new THREE.MeshStandardMaterial({ map: concrete, roughness: 0.95, side: THREE.DoubleSide });
  const WL = W / 2 + 0.5;
  for (const s of [-1, 1]) {
    for (const lat of [s * WL, s * (WL + 0.6)]) {
      const m = new THREE.Mesh(wallRibbon(T, lat, 0, 1.05, 6), wallMat);
      m.castShadow = true;
      m.receiveShadow = true;
      scene.add(m);
    }
    const top = new THREE.Mesh(ribbon(T, s * WL, s * (WL + 0.6), 1.05, 6, 0, SAMPLES, 2), wallMat);
    scene.add(top);
    const fence = new THREE.Mesh(
      wallRibbon(T, s * (WL + 0.6), 1.05, 3.6, 3),
      new THREE.MeshStandardMaterial({
        map: fenceTex(),
        transparent: true,
        alphaTest: 0.4,
        side: THREE.DoubleSide,
        roughness: 0.5,
        metalness: 0.6
      })
    );
    scene.add(fence);
  }

  // sponsor hoardings on the barriers
  const BANNERS = [
    [`WATERFRONT 500`, '#ffffff', '#c3002f'],
    ['NOVA MOTOR SPORT', '#c3002f', '#ffffff'],
    ['Petrolux', '#ffffff', '#0b3c9e'],
    ['UNIDATA', '#c8102e', '#ffffff'],
    ['KEEN', '#ffffff', '#c8102e'],
    ['SONIQ', '#111111', '#ffffff'],
    ['STONEGRIP', '#111111', '#e60012'],
    ['ROADMASTER', '#ffd200', '#111111'],
    ['YOKOHAMA', '#ffffff', '#d7000f'],
    ['Velocity Oil', '#007a3d', '#ffffff'],
    ['SANSUI', '#111111', '#ffffff'],
    ['NGK', '#ffffff', '#c8102e'],
    ['THE EVENING POST', '#ffffff', '#111111'],
    [`WELLINGTON ${year}`, '#0b2a6b', '#ffd200']
  ];
  const bannerMats = BANNERS.map(([t, b, f]) => new THREE.MeshBasicMaterial({ map: bannerTex(t, b, f) }));
  const bannerG = new THREE.PlaneGeometry(11, 1.4);
  for (let d = 30, k = 0; d < T.length - 20; d += 75, k++) {
    const i = Math.floor(d / T.ds);
    const side = k % 2 ? 1 : -1;
    const p = T.samples[i];
    const n = T.normals[i];
    const b = new THREE.Mesh(bannerG, bannerMats[k % bannerMats.length]);
    const lat = side * (WL - 0.03);
    b.position.set(p.x + n.x * lat, 0.55, p.z + n.z * lat);
    const fx = -n.x * side;
    const fz = -n.z * side;
    b.rotation.y = Math.atan2(fx, fz);
    b.scale.y = 0.6;
    scene.add(b);
  }

  // tyre stacks on the outside of the tightest corners
  {
    const tyreG = new THREE.CylinderGeometry(0.45, 0.45, 1.6, 10);
    const tyreMat = new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.9 });
    const spots = [];
    for (let i = 0; i < SAMPLES; i += 6) if (Math.abs(T.curvature[i]) > 1 / 35) spots.push(i);
    const tyres = new THREE.InstancedMesh(tyreG, tyreMat, spots.length * 2);
    const m4 = new THREE.Matrix4();
    let c = 0;
    for (const i of spots) {
      const side = -Math.sign(T.curvature[i]);
      for (const extra of [0, 0.9]) {
        const lat = side * (WL + 1.7 + extra); // stacked behind the concrete
        const p = T.samples[i];
        const n = T.normals[i];
        m4.makeTranslation(p.x + n.x * lat, 0.8, p.z + n.z * lat);
        tyres.setMatrixAt(c++, m4);
      }
    }
    tyres.castShadow = true;
    scene.add(tyres);
  }

  // --- pedestrian bridges over Jervois Quay -------------------------------
  // lat is measured from the track centre at sample i (+ = driver's right)
  function bridgeAt(i, latFrom, latTo, h, color, piers, banner) {
    const p = T.samples[i];
    const n = T.normals[i];
    const t = T.tangents[i];
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.8 });
    const span = Math.abs(latTo - latFrom);
    const mid = (latFrom + latTo) / 2;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(span, 0.9, 4.5), mat);
    deck.position.y = h;
    deck.castShadow = true;
    g.add(deck);
    for (const z of [2.15, -2.15]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(span, 1.1, 0.15), mat);
      rail.position.set(0, h + 1, z);
      g.add(rail);
    }
    for (const l of piers) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(1.0, h, 1.0), mat);
      pier.position.set(-(l - mid), h / 2, 0); // local x = −lateral
      g.add(pier);
    }
    // a landing and a flight of stairs down to the footpath at each end, running alongside the road
    {
      const stairMat = new THREE.MeshStandardMaterial({ color: '#a39e95', roughness: 0.9 });
      const rise = 0.18;
      const tread = 0.3;
      const steps = Math.round(h / rise);
      for (const [end, dir] of [[1, 1], [-1, -1]]) {
        const x = end * (span / 2 + 1.15);
        const landing = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.9, 4.5), mat);
        landing.position.set(x, h, 0);
        landing.castShadow = true;
        g.add(landing);
        for (let k = 0; k < steps; k++) {
          const top = h - (k + 1) * rise;
          if (top <= 0.02) break;
          const st = new THREE.Mesh(new THREE.BoxGeometry(2.0, top, tread), stairMat);
          st.position.set(x, top / 2, dir * (2.25 + (k + 0.5) * tread));
          st.castShadow = st.receiveShadow = true;
          g.add(st);
        }
        // handrails down both sides of the flight
        const run = steps * tread;
        const len = Math.hypot(run, h);
        for (const side of [-1, 1]) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, len), mat);
          rail.position.set(x + side * 1.0, h / 2 + 0.95, dir * (2.25 + run / 2));
          rail.rotation.x = dir * Math.atan2(h, run);
          g.add(rail);
        }
      }
    }
    if (banner) {
      const bm = new THREE.MeshBasicMaterial({ map: bannerTex(...banner) });
      for (const z of [2.3, -2.3]) {
        const b = new THREE.Mesh(new THREE.PlaneGeometry(span * 0.85, 1.6), bm);
        b.position.set(0, h + 0.1, z);
        if (z < 0) b.rotation.y = Math.PI;
        g.add(b);
      }
    }
    g.position.set(p.x + n.x * mid, 0, p.z + n.z * mid);
    g.rotation.y = Math.atan2(t.x, t.z);
    scene.add(g);
  }
  // over both Jervois carriageways, located from the southbound lane (city side = +lat)
  const overJervois = (u, h, color, extraCity = 0, extraHarbour = 0) => {
    const [x, z] = J(u, -LANE);
    const i = T.nearestGlobal(x, z);
    if (T.lateral(x, z, i) ** 2 > 4) return; // that carriageway isn't part of this layout here
    const sbIsRight = T.tangents[i].z > 0; // heading south: right (+lat) is the city side
    const c = sbIsRight ? 1 : -1;
    const city = c * (W / 2 + 3 + extraCity);
    const harbour = -c * (2 * LANE + W / 2 + 3 + extraHarbour);
    bridgeAt(i, harbour, city, 6.2, color, [c * (W / 2 + 1.5), -c * LANE, -c * (2 * LANE + W / 2 + 1.5)]);
  };
  overJervois(1745, 6.2, '#9a9286'); // footbridge by the octagon towers
  if (Y.cityToSea) overJervois(1495, 6.8, '#c8b48a', 18, 30); // City to Sea bridge (1994)
  const dunlop = T.corners.find((c) => c.name === 'Grandstand Bridge');
  if (dunlop) {
    const c = T.tangents[dunlop.sample].z < 0 ? 1 : -1; // northbound: right (+) is the harbour side
    bridgeAt(dunlop.sample, c * (W / 2 + 3), -c * (2 * LANE + W / 2 + 3), 5.6, '#2a2a2a', [c * (W / 2 + 1.5), -c * LANE, -c * (2 * LANE + W / 2 + 1.5)], ['ROADMASTER', '#ffd200', '#111111']);
  }

  // big hoardings on scaffolding behind the fence on the start straight (cf. 1990 start photo)
  {
    const BOARDS = [
      ['UNIDATA', '#c8102e', '#ffffff'],
      ['KEEN  KEEN', '#ffffff', '#c8102e'],
      ['NOVA', '#ffffff', '#c3002f'],
      ['SONIQ', '#111111', '#ffffff']
    ];
    const scaff = new THREE.MeshStandardMaterial({ color: '#8a8f96', metalness: 0.6, roughness: 0.5 });
    BOARDS.forEach((bd, k) => {
      const i = Math.floor(((k * 55 + 25) % T.length) / T.ds);
      const p = T.samples[i];
      const n = T.normals[i];
      const lat = W / 2 + 3.2; // driver's right = city side on the southbound start straight
      const g = new THREE.Group();
      const face = new THREE.Mesh(new THREE.PlaneGeometry(14, 2.6), new THREE.MeshBasicMaterial({ map: bannerTex(...bd) }));
      face.position.y = 3.2;
      g.add(face);
      for (const x of [-6.5, 0, 6.5]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.15, 4.5, 0.15), scaff);
        post.position.set(x, 2.25, -0.3);
        g.add(post);
      }
      g.position.set(p.x + n.x * lat, 0, p.z + n.z * lat);
      g.rotation.y = Math.atan2(-n.x, -n.z);
      scene.add(g);
    });
  }

  // --- buildings traced from the 1993 aerial --------------------------------
  const avoid = []; // {x,z,r} where procedural buildings must not go
  let fkDeck = null; // raised Frank Kitts Park { poly, h }
  const lmMat = (c, r = 0.85, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
  const addMesh = (geo, mat, x, y, z, ry = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    m.castShadow = true;
    m.receiveShadow = true;
    scene.add(m);
    return m;
  };
  {
    // heritage facades face the nearest of Jervois/Customhouse Quay or Cable St
    const face = (x, z) => {
      const a = J(-z / S + AERIAL.u0, 0);
      return a;
    };
    // push footprints back so they sit behind the barriers and footpath
    const keepClear = (pts, radius = 0) => {
      const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length;
      const cz = pts.reduce((a, p) => a + p[1], 0) / pts.length;
      return pts.map(([x, z]) => {
        for (let it = 0; it < 4; it++) {
          const i = T.nearestGlobal(x, z);
          const need = W / 2 + 3 + radius;
          const lat = T.lateral(x, z, i);
          if (Math.abs(lat) >= need) break;
          const side = Math.sign(T.lateral(cx, cz, i)) || 1; // stay on the building's own side
          const n = T.normals[i];
          const mv = side * need - lat;
          x += n.x * mv;
          z += n.z * mv;
        }
        return [x, z];
      });
    };
    // after nudging, a footprint the circuit still runs through is dropped (returns null)
    // Buildings stay on their photo footprint. Where a footprint overlaps the circuit, the
    // overlapping part is cut off (clipped along the road edge) rather than the building being
    // slid somewhere it never stood; if most of it would go, it is left out.
    const need = W / 2 + 2.5;
    const polyArea = (p) => Math.abs(p.reduce((a, [x, z], i) => a + x * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * z, 0) / 2);
    const clipHalf = (poly, px, pz, nx, nz, keepSide) => {
      // keep points with keepSide * ((p - P)·n) >= need
      const f = ([x, z]) => keepSide * ((x - px) * nx + (z - pz) * nz) - need;
      const out = [];
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        const fa = f(a);
        const fb = f(b);
        if (fa >= 0) out.push(a);
        if (fa >= 0 !== fb >= 0) {
          const t = fa / (fa - fb);
          out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
        }
      }
      return out;
    };
    const clearOrNull = (pts, radius = 0) => {
      if (radius) {
        // round/octagonal buildings stay centred on their footprint; the radius shrinks to
        // the road edge if needed (the traced outline includes forecourts and roof overhang)
        const [[x, z]] = pts;
        const r = Math.min(radius, T.distTo(x, z) - need);
        return r >= radius * 0.7 ? [[x, z, r]] : null;
      }
      const a0 = polyArea(pts);
      let poly = pts;
      for (let it = 0; it < 8; it++) {
        // the worst point of the outline (edges sampled every metre)
        let worst = null;
        for (let k = 0; k < poly.length; k++) {
          const [ax, az] = poly[k];
          const [bx, bz] = poly[(k + 1) % poly.length];
          const L = Math.hypot(bx - ax, bz - az) || 1;
          for (let d = 0; d <= L; d += 1) {
            const x = ax + ((bx - ax) * d) / L;
            const z = az + ((bz - az) * d) / L;
            const dd = T.distTo(x, z);
            if (dd < need - 0.05 && (!worst || dd < worst.d)) worst = { d: dd, x, z };
          }
        }
        if (!worst) break;
        const i = T.nearestGlobal(worst.x, worst.z);
        const p = T.samples[i];
        const n = T.normals[i];
        const cx = poly.reduce((a, q) => a + q[0], 0) / poly.length;
        const cz = poly.reduce((a, q) => a + q[1], 0) / poly.length;
        const side = Math.sign((cx - p.x) * n.x + (cz - p.z) * n.z) || 1;
        poly = clipHalf(poly, p.x, p.z, n.x, n.z, side);
        if (poly.length < 3) return null;
      }
      return polyArea(poly) >= 0.35 * a0 ? poly : null;
    };
    clearOrNull.nudge = keepClear;
    // buildings whose nearest corner is within 130 m of this year's circuit
    const trackPts = T.samples.filter((_, i) => i % 6 === 0);
    const nearTrack = (pts) => pts.some(([x, z]) => trackPts.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < 130 * 130));
    const city = buildTracedCity(scene, year, face, clearOrNull, groundY, nearTrack);
    avoid.push(...city.avoid);

    // Harbour House: the green-and-gold shield on the roof, facing the harbour and the circuit
    const bp = city.byName.get('Harbour House');
    if (bp?.box) {
      const shield = canvasTex(
        512,
        600,
        (c, w, h) => {
          const path = () => {
            c.beginPath();
            c.moveTo(w * 0.06, h * 0.04);
            c.lineTo(w * 0.94, h * 0.04);
            c.lineTo(w * 0.94, h * 0.55);
            c.quadraticCurveTo(w * 0.94, h * 0.85, w * 0.5, h * 0.97);
            c.quadraticCurveTo(w * 0.06, h * 0.85, w * 0.06, h * 0.55);
            c.closePath();
          };
          c.clearRect(0, 0, w, h);
          path();
          c.fillStyle = '#f5d000';
          c.fill();
          c.save();
          c.translate(w / 2, h / 2);
          c.scale(0.88, 0.9);
          c.translate(-w / 2, -h / 2);
          path();
          c.fillStyle = '#007a3d';
          c.fill();
          c.restore();
          c.fillStyle = '#f5d000';
          c.font = '900 250px Arial Black, Arial';
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.fillText('HH', w / 2, h * 0.46);
        },
        false
      );
      const signMat = new THREE.MeshBasicMaterial({ map: shield, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide, toneMapped: false });
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(11, 13), signMat);
      sign.position.set(bp.box.cx, bp.h + 8, bp.box.cz);
      sign.rotation.y = Math.atan2(1, 0); // broadside to Customhouse Quay (east–west view)
      scene.add(sign);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.2, 9), lmMat('#8f8d86'));
      frame.position.set(bp.box.cx, bp.h + 1.2, bp.box.cz);
      scene.add(frame);
    }

    // --- Frank Kitts Park (1990): lawns and paths on a deck over its carpark, with
    //     retaining walls dropping to the promenade and the lagoon
    if (Y.frankKitts) {
      const raw = [
        [1715, 1530], [1800, 1508], [2000, 1506], [2200, 1512], [2285, 1560], [2298, 1635],
        [2255, 1668], [2120, 1683], [1950, 1688], [1800, 1692], [1742, 1676], [1708, 1620]
      ].map(([u, v]) => PX(u, v));
      const ring = keepClear(raw);
      const H = 3.2;
      fkDeck = { poly: ring, h: H };
      const shape = new THREE.Shape(ring.map(([x, z]) => new THREE.Vector2(x, z)));
      const sp = shape.getPoints();
      const pos = [];
      const uv = [];
      for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(sp, [])) {
        const up = (sp[c].x - sp[a].x) * (sp[b].y - sp[a].y) - (sp[b].x - sp[a].x) * (sp[c].y - sp[a].y) > 0;
        for (const k of up ? [a, b, c] : [a, c, b]) {
          pos.push(sp[k].x, H, sp[k].y);
          uv.push(...photo.uvOf(sp[k].x, sp[k].y));
        }
      }
      const top = new THREE.BufferGeometry();
      top.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      top.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      top.computeVertexNormals();
      const deck = new THREE.Mesh(top, new THREE.MeshStandardMaterial({ map: photo.map, roughness: 1, color: '#e4e2dc' }));
      photo.mats.push(deck.material);
      deck.receiveShadow = true;
      scene.add(deck);

      // retaining walls: board-marked concrete with joints every 3 m, a coping on top
      const wallTex = canvasTex(128, 64, (c, w, h) => {
        c.fillStyle = '#b9b4a8';
        c.fillRect(0, 0, w, h);
        for (let y = 0; y < h; y += 4) {
          c.fillStyle = `rgba(0,0,0,${0.03 + ((y * 7) % 5) * 0.012})`;
          c.fillRect(0, y, w, 2);
        }
        c.fillStyle = 'rgba(0,0,0,0.28)';
        c.fillRect(0, 0, 2, h);
        c.fillStyle = 'rgba(60,70,60,0.25)'; // weathering at the foot
        c.fillRect(0, h - 10, w, 10);
      });
      const wpos = [];
      const wuv = [];
      let run = 0;
      const rail = [];
      for (let i = 0; i < ring.length; i++) {
        const [x0, z0] = ring[i];
        const [x1, z1] = ring[(i + 1) % ring.length];
        const L = Math.hypot(x1 - x0, z1 - z0);
        wpos.push(x0, 0, z0, x1, 0, z1, x1, H, z1, x0, 0, z0, x1, H, z1, x0, H, z0);
        const u0 = run / 3;
        const u1 = (run + L) / 3;
        wuv.push(u0, 1, u1, 1, u1, 0, u0, 1, u1, 0, u0, 0);
        run += L;
        // railings along the harbour and lagoon edges (where the drop faces the water/promenade)
        const [mu, mv] = [-(z0 + z1) / 2 / S + AERIAL.u0, (x0 + x1) / 2 / S + AERIAL.v0];
        if (mv > 1600 || mu < 1760) rail.push([x0, z0, x1, z1, L]);
      }
      const wg = new THREE.BufferGeometry();
      wg.setAttribute('position', new THREE.Float32BufferAttribute(wpos, 3));
      wg.setAttribute('uv', new THREE.Float32BufferAttribute(wuv, 2));
      wg.computeVertexNormals();
      const walls = new THREE.Mesh(wg, new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.95, side: THREE.DoubleSide }));
      walls.castShadow = true;
      walls.receiveShadow = true;
      scene.add(walls);
      const coping = lmMat('#d9d5cb');
      const railMat = lmMat('#3d4a52', 0.5, 0.6);
      const posts = [];
      ring.forEach(([x0, z0], i) => {
        const [x1, z1] = ring[(i + 1) % ring.length];
        const len = Math.hypot(x1 - x0, z1 - z0);
        addMesh(new THREE.BoxGeometry(0.5, 0.25, len + 0.4), coping, (x0 + x1) / 2, H + 0.12, (z0 + z1) / 2, Math.atan2(x1 - x0, z1 - z0)).castShadow = false;
      });
      for (const [x0, z0, x1, z1, L] of rail) {
        const ry = Math.atan2(x1 - x0, z1 - z0);
        addMesh(new THREE.BoxGeometry(0.06, 0.06, L), railMat, (x0 + x1) / 2, H + 1.1, (z0 + z1) / 2, ry).castShadow = false;
        addMesh(new THREE.BoxGeometry(0.04, 0.04, L), railMat, (x0 + x1) / 2, H + 0.6, (z0 + z1) / 2, ry).castShadow = false;
        for (let d = 0; d <= L; d += 2) posts.push([x0 + ((x1 - x0) * d) / L, z0 + ((z1 - z0) * d) / L]);
      }
      if (posts.length) {
        const pm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.06, 1.0, 0.06), railMat, posts.length);
        const m4 = new THREE.Matrix4();
        posts.forEach(([x, z], k) => pm.setMatrixAt(k, m4.makeTranslation(x, H + 0.6, z)));
        scene.add(pm);
      }
    }

    // --- open-air carparks: concrete with painted bays and parked cars
    {
      const CARPARKS = [
        { px: [[1190, 1840], [1430, 1780], [1600, 1800], [1640, 1880], [1600, 1935], [1220, 1950]] }, // beside the lagoon
        { px: [[850, 2060], [1180, 2060], [1185, 2195], [850, 2195]] }, // Taranaki St wharf
        { px: [[850, 2195], [1180, 2195], [1180, 2350], [850, 2350]], until: 1992 }, // (Te Papa site from 1993)
        { px: [[2290, 1530], [2600, 1530], [2600, 1650], [2290, 1650]] }, // Queens Wharf root
        { px: [[2690, 1470], [2960, 1470], [2960, 1650], [2690, 1650]] }, // north of the Bond Store
        { px: [[1720, 1520], [2280, 1520], [2280, 1680], [1720, 1680]], until: 1989 } // before Frank Kitts Park
      ];
      const BW = 2.6; // bay width
      const MOD = 17; // two rows of 5.5 m bays + 6 m aisle
      const bayTex = canvasTex(64, Math.round((MOD / BW) * 64), (c, w, h) => {
        c.fillStyle = '#8f8c86';
        c.fillRect(0, 0, w, h);
        for (let k = 0; k < 900; k++) {
          c.fillStyle = `rgba(${k % 2 ? 255 : 0},${k % 2 ? 255 : 0},${k % 2 ? 255 : 0},0.05)`;
          c.fillRect((k * 37) % w, (k * 91) % h, 2, 2);
        }
        const bay = (5.5 / MOD) * h;
        c.fillStyle = '#f1efe6';
        c.fillRect(0, 0, 3, bay);
        c.fillRect(0, h - bay, 3, bay);
        c.fillRect(0, bay - 2, w, 3);
        c.fillRect(0, h - bay - 1, w, 3);
        c.fillStyle = 'rgba(0,0,0,0.12)'; // oil stains in the bays
        c.beginPath();
        c.ellipse(w / 2, bay * 0.5, 9, 18, 0, 0, Math.PI * 2);
        c.ellipse(w / 2, h - bay * 0.5, 9, 18, 0, 0, Math.PI * 2);
        c.fill();
      });
      const padMat = new THREE.MeshStandardMaterial({ map: bayTex, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
      const inBuilding = (x, z) =>
        BUILDINGS.some((b) => (!b.until || year <= b.until) && (b.pts ? pointInPoly(x, z, b.pts) : Math.hypot(x - b.oct[0], z - b.oct[1]) < b.oct[2] + 1));
      const parked = [];
      for (const cp of CARPARKS) {
        if (cp.until && year > cp.until) continue;
        // cut the pad back to the barrier line (the circuit runs straight through some of them)
        const ring = clearOrNull(cp.px.map(([u, v]) => PX(u, v)));
        if (!ring) continue;
        // bay direction from the longest edge
        let best = 0;
        let ang = 0;
        ring.forEach((p, i) => {
          const q = ring[(i + 1) % ring.length];
          const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
          if (L > best) [best, ang] = [L, Math.atan2(q[1] - p[1], q[0] - p[0])];
        });
        const e1 = [Math.cos(ang), Math.sin(ang)];
        const e2 = [-e1[1], e1[0]];
        const shape = new THREE.Shape(ring.map(([x, z]) => new THREE.Vector2(x, z)));
        const sp = shape.getPoints();
        const pos = [];
        const uv = [];
        for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(sp, [])) {
          const up = (sp[c].x - sp[a].x) * (sp[b].y - sp[a].y) - (sp[b].x - sp[a].x) * (sp[c].y - sp[a].y) > 0;
          for (const k of up ? [a, b, c] : [a, c, b]) {
            pos.push(sp[k].x, 0.02, sp[k].y);
            uv.push((sp[k].x * e1[0] + sp[k].y * e1[1]) / BW, (sp[k].x * e2[0] + sp[k].y * e2[1]) / MOD);
          }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.computeVertexNormals();
        const pad = new THREE.Mesh(g, padMat);
        pad.receiveShadow = true;
        scene.add(pad);
        // parked cars in the painted bays (bay centres in the same e1/e2 grid as the texture)
        const a0 = Math.min(...ring.map(([x, z]) => x * e1[0] + z * e1[1]));
        const a1 = Math.max(...ring.map(([x, z]) => x * e1[0] + z * e1[1]));
        const b0 = Math.min(...ring.map(([x, z]) => x * e2[0] + z * e2[1]));
        const b1 = Math.max(...ring.map(([x, z]) => x * e2[0] + z * e2[1]));
        for (let a = Math.ceil(a0 / BW) * BW + BW / 2; a < a1; a += BW)
          for (let m = Math.floor(b0 / MOD) * MOD; m < b1; m += MOD)
            for (const off of [2.75, MOD - 2.75]) {
              if (rand() > 0.68) continue;
              const b = m + off;
              const x = a * e1[0] + b * e2[0];
              const z = a * e1[1] + b * e2[1];
              if (!pointInPoly(x, z, ring) || inBuilding(x, z) || T.distTo(x, z) < W / 2 + 6) continue;
              parked.push([x, z, ang + Math.PI / 2 + (off > MOD / 2 ? Math.PI : 0)]);
            }
      }
      if (parked.length) {
        // a late-80s saloon: body, bonnet and boot lines, glasshouse (dark), wheels, bumpers, lights
        const shaded = (g, v) => {
          const n = g.attributes.position.count;
          const c = new Float32Array(n * 3).fill(v);
          g.setAttribute('color', new THREE.BufferAttribute(c, 3));
          return g.index ? g.toNonIndexed() : g;
        };
        const bx = (w, h, d, x, y, z, v) => {
          const g = new THREE.BoxGeometry(w, h, d);
          g.translate(x, y, z);
          return shaded(g, v);
        };
        const parts = [
          bx(1.7, 0.5, 4.35, 0, 0.58, 0, 1), // lower body
          bx(1.66, 0.12, 1.25, 0, 0.88, 1.5, 1), // bonnet
          bx(1.66, 0.12, 0.85, 0, 0.88, -1.72, 1), // boot
          bx(1.5, 0.5, 2.15, 0, 1.15, -0.18, 0.16), // glasshouse
          bx(1.44, 0.06, 1.9, 0, 1.43, -0.18, 1), // roof skin
          bx(1.74, 0.16, 0.12, 0, 0.45, 2.2, 0.35), // bumpers
          bx(1.74, 0.16, 0.12, 0, 0.45, -2.2, 0.35),
          bx(0.36, 0.13, 0.04, -0.6, 0.68, 2.19, 2.2), // headlamps (bright)
          bx(0.36, 0.13, 0.04, 0.6, 0.68, 2.19, 2.2),
          bx(0.4, 0.12, 0.04, -0.58, 0.7, -2.19, 0.9), // tail lamps
          bx(0.4, 0.12, 0.04, 0.58, 0.7, -2.19, 0.9)
        ];
        for (const [x, z] of [[-0.78, 1.35], [0.78, 1.35], [-0.78, -1.32], [0.78, -1.32]]) {
          const w = new THREE.CylinderGeometry(0.31, 0.31, 0.2, 12);
          w.rotateZ(Math.PI / 2);
          w.translate(x, 0.31, z);
          parts.push(shaded(w, 0.07));
        }
        const carG = mergeGeometries(parts, false);
        const cars = new THREE.InstancedMesh(carG, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.3 }), parked.length);
        const PAINT = ['#b8b8b2', '#7a1f1f', '#1e3554', '#d8d4c8', '#2f4a32', '#b9a77c', '#5b5f63', '#8c2a1a', '#e8e4da', '#3b2e28'];
        const m4 = new THREE.Matrix4();
        const q = new THREE.Quaternion();
        const up = new THREE.Vector3(0, 1, 0);
        const one = new THREE.Vector3(1, 1, 1);
        const col = new THREE.Color();
        parked.forEach(([x, z, ry], k) => {
          cars.setMatrixAt(k, m4.compose(new THREE.Vector3(x, 0, z), q.setFromAxisAngle(up, ry + (rand() - 0.5) * 0.06), one));
          cars.setColorAt(k, col.set(PAINT[Math.floor(rand() * PAINT.length)]));
        });
        cars.castShadow = true;
        cars.receiveShadow = true;
        scene.add(cars);
      }
    }
  }

  // Queens Wharf Events Centre (opened 1995) on the root of Queens Wharf
  if (Y.arena) {
    const pts = [PX(2390, 1660), PX(2720, 1660), PX(2720, 1805), PX(2390, 1805)];
    const cx = pts.reduce((s, p) => s + p[0], 0) / 4;
    const cz = pts.reduce((s, p) => s + p[1], 0) / 4;
    const len = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]);
    const dep = Math.hypot(pts[3][0] - pts[0][0], pts[3][1] - pts[0][1]);
    const ang = Math.atan2(pts[1][1] - pts[0][1], pts[1][0] - pts[0][0]);
    addMesh(new THREE.BoxGeometry(len, 12, dep), lmMat('#dfe3e6'), cx, 6, cz, -ang);
    const roof = addMesh(new THREE.CylinderGeometry(dep / 2, dep / 2, len, 24, 1, false, 0, Math.PI), lmMat('#9aa7b0', 0.5, 0.5), cx, 12, cz);
    roof.rotation.set(0, -ang, Math.PI / 2);
    roof.scale.set(1, 1, 0.35);
    avoid.push({ x: cx, z: cz, r: 70, special: true });
  }

  // Te Papa — under construction 1993–98 on the old Taranaki St wharf
  if (Y.tePapa) {
    const [x0, z0] = PX(860, 2200);
    const [x1, z1] = PX(1130, 2645);
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    const sx = Math.abs(x1 - x0);
    const sz = Math.abs(z1 - z0);
    const conc = lmMat('#b8b4aa');
    for (let fl = 0; fl < 4; fl++) addMesh(new THREE.BoxGeometry(sx * (0.9 - fl * 0.15), 0.6, sz * (0.85 - fl * 0.12)), conc, cx, 5 + fl * 5.5, cz);
    const colG = new THREE.BoxGeometry(0.8, 22, 0.8);
    for (let a = -0.4; a <= 0.4; a += 0.1)
      for (let b = -0.35; b <= 0.35; b += 0.175) if (rand() > 0.15) addMesh(colG, conc, cx + a * sx, 11, cz + b * sz);
    const crane = (x, z, ry) => {
      const yel = lmMat('#e0b31b', 0.6, 0.4);
      addMesh(new THREE.BoxGeometry(2.2, 52, 2.2), yel, x, 26, z);
      addMesh(new THREE.BoxGeometry(60, 1.6, 1.6), yel, x + 14 * Math.cos(ry), 52, z - 14 * Math.sin(ry), ry);
      addMesh(new THREE.BoxGeometry(5, 4, 4), lmMat('#ececec'), x, 49, z, ry);
    };
    crane(cx - sx * 0.25, cz - sz * 0.2, 0.4);
    crane(cx + sx * 0.25, cz + sz * 0.25, 2.4);
    avoid.push({ x: cx, z: cz, r: Math.max(sx, sz) / 2 + 10, special: true });
  }

  // (the Overseas Passenger Terminal is now traced from the 1988 photo, in geodata BUILDINGS)

  // (no invented buildings: only what is traced from the 1993 photo, plus the dated landmarks above)

  // --- trees, placed where the 1993 photo shows them -------------------------
  {
    const groups = [
      // [u0, u1, v0, v1, count, kind] in aerial px
      [950, 1240, 1480, 1630, 26, 'street'], // verges at the Jervois / Cable St junction
      [1780, 2290, 1505, 1690, Y.frankKitts ? 40 : 0, 'park'], // Frank Kitts Park
      [1300, 1450, 1590, 1820, 10, 'park'], // lawn beside the lagoon
      [1400, 1620, 1120, 1440, 6, 'street'], // Civic Square
      [4350, 4925, 1050, 1550, 60, 'park'], // Parliament grounds
      [3600, 3800, 1680, 1760, 6, 'street'] // Customhouse Quay plaza
    ];
    const park = [];
    const street = [];
    for (const [u0, u1, v0, v1, n, kind] of groups) {
      for (let k = 0, tries = 0; k < n && tries < n * 20; tries++) {
        const [x, z] = PX(u0 + rand() * (u1 - u0), v0 + rand() * (v1 - v0));
        if (!onLand(x, z) || T.distTo(x, z) < W / 2 + (kind === 'park' ? 7 : 4.5)) continue;
        if (avoid.some((a) => Math.hypot(a.x - x, a.z - z) < a.r)) continue;
        (kind === 'park' ? park : street).push([x, z, 0.8 + rand() * 0.4, fkDeck && pointInPoly(x, z, fkDeck.poly) ? fkDeck.h : 0]);
        k++;
      }
    }
    plantTrees(scene, park, [pohutukawaGeometry, pohutukawaGeometry, cabbageTreeGeometry], rand);
    plantTrees(scene, street, [streetTreeGeometry, streetTreeGeometry], rand);
  }

  // --- street lights along the circuit ------------------------------------
  {
    const spots = [];
    for (let d = 10; d < T.length; d += 38) {
      const i = Math.floor(d / T.ds);
      const n = T.normals[i];
      const p = T.samples[i];
      const lat = -(W / 2 + 2.2);
      const x = p.x + n.x * lat;
      const z = p.z + n.z * lat;
      if (onLand(x, z) && T.distTo(x, z) > W / 2 + 1.5) spots.push([x, z, Math.atan2(n.x, n.z)]);
    }
    const poleG = new THREE.CylinderGeometry(0.12, 0.16, 9, 6);
    const armG = new THREE.BoxGeometry(0.15, 0.15, 3);
    armG.translate(0, 0, 1.5);
    const mat = lmMat('#6f747a', 0.5, 0.6);
    const poles = new THREE.InstancedMesh(poleG, mat, spots.length);
    const arms = new THREE.InstancedMesh(armG, mat, spots.length);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const one = new THREE.Vector3(1, 1, 1);
    spots.forEach(([x, z, r], k) => {
      m4.compose(new THREE.Vector3(x, 4.5, z), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r), one);
      poles.setMatrixAt(k, m4);
      m4.compose(new THREE.Vector3(x, 9, z), q, one);
      arms.setMatrixAt(k, m4);
    });
    scene.add(poles, arms);
  }

  // show / hide the 1993 photo on the ground (plain ground colour instead)
  out.setPhoto = (on) => {
    for (const m of photo.mats) {
      m.map = on ? photo.map : null;
      m.color.set(on ? '#e4e2dc' : '#a29d92');
      m.needsUpdate = true;
    }
  };

  // --- spectators ------------------------------------------------------------
  out.crowd = buildCrowd(scene, T, year, rand, { onLand, fkDeck, avoid });

  out.sceneryEnd = scene.children.length;
  return out;
}
