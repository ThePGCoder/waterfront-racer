// src/lib/game/scenery.js  [codebase: waterfront-racer]
// Builds the world: road, kerbs, barriers, fences, ground, harbour, buildings,
// 1990s waterfront landmarks, trees, hills, start gantry.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TRACK_WIDTH as W, SAMPLES, J, LANE, onLand, pointInPoly, EAST_LAND, NORTH_SHORE_X } from './track.js';
import { AERIAL, AERIAL_BOUNDS, WATER } from './geodata.js';
import { buildTracedCity } from './citybuild.js';
import { makeWater, makeRockWall, plantTrees, streetTreeGeometry, pohutukawaGeometry, cabbageTreeGeometry, makeSky } from './nature.js';

const S = AERIAL.metresPerPx;
const PX = (u, v) => [(v - AERIAL.v0) * S, -(u - AERIAL.u0) * S];
const insideAerial = (x, z) => x >= AERIAL_BOUNDS.minX && x <= AERIAL_BOUNDS.maxX && z >= AERIAL_BOUNDS.minZ && z <= AERIAL_BOUNDS.maxZ;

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

/** Building facade: one 6 m × 4 m bay. Pixel (0..3,0..3) is plain wall (used for roofs). */
const windowTex = () =>
  canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#3d4a56';
    g.fillRect(8, 18, 48, 30);
    g.fillStyle = 'rgba(160,190,210,0.35)';
    g.fillRect(8, 18, 20, 30);
    g.fillStyle = '#d8d8d8';
    g.fillRect(31, 18, 2, 30);
  });

const glassTex = () =>
  canvasTex(64, 64, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, w, h);
    grd.addColorStop(0, '#9fb7c4');
    grd.addColorStop(1, '#54707f');
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, w, h);
    g.fillStyle = grd;
    g.fillRect(4, 10, 56, 50);
    g.fillStyle = 'rgba(255,255,255,0.25)';
    g.fillRect(4, 10, 56, 4);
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
const BAY_W = 6;
const BAY_H = 4;
function buildingBox(w, h, d, x, z, rotY, color, y0 = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  // face order: +x, −x, +y, −y, +z, −z (4 verts each)
  for (let f = 0; f < 6; f++) {
    for (let v = 0; v < 4; v++) {
      const k = f * 4 + v;
      if (f === 2 || f === 3) {
        uv.setXY(k, 0.02, 0.02); // roof / floor: plain wall pixel
      } else {
        const faceW = f < 2 ? d : w;
        uv.setXY(k, uv.getX(k) * (faceW / BAY_W), uv.getY(k) * (h / BAY_H));
      }
    }
  }
  g.translate(0, h / 2 + y0, 0);
  g.rotateY(rotY);
  g.translate(x, 0, z);
  const col = new THREE.Color(color);
  const colors = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < g.attributes.position.count; i++) {
    // slightly darker towards the ground floor for a bit of grime
    const shade = 0.82 + 0.18 * Math.min(1, (g.attributes.position.getY(i) - y0) / 12);
    colors[i * 3] = col.r * shade;
    colors[i * 3 + 1] = col.g * shade;
    colors[i * 3 + 2] = col.b * shade;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

const PALETTE_CONCRETE = ['#d9d1c1', '#c9c2b4', '#e6e0d2', '#b8b0a2', '#cfc6b0', '#a89f91', '#e8dcc4'];
const PALETTE_BRICK = ['#9c5b44', '#8a4f3c', '#a8664b', '#7d4a3a'];
const PALETTE_PASTEL = ['#c9d7d2', '#d9c9b4', '#e2d4c0', '#b9c6cf', '#d6cfa8'];
const PALETTE_GLASS = ['#9fb3bd', '#7f97a3', '#b2c0b4', '#8d8f9a', '#5d6f7a', '#a59a83'];

// ---------- main builder ----------------------------------------------------
export function buildScenery(scene, T, year = 1996) {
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

  // --- sky, harbour, the 1993 aerial as ground, land beyond the photo ------
  out.sky = makeSky(scene);
  out.water = makeWater(scene, new THREE.Vector3(-160, 260, 120));
  const layer = (color, n) =>
    new THREE.MeshStandardMaterial({ color, roughness: 1, polygonOffset: n > 0, polygonOffsetFactor: -n, polygonOffsetUnits: -n * 4 });
  {
    const B = AERIAL_BOUNDS;
    const loader = new THREE.TextureLoader();
    const map = loader.load('/aerial/wellington-1993.jpg');
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const mask = loader.load('/aerial/wellington-1993-landmask.png');
    // world → photo: column u = -z/S + u0 (north), row v = x/S + v0 (east)
    const uvOf = (x, z) => [(-z / S + AERIAL.u0) / AERIAL.width, 1 - (x / S + AERIAL.v0) / AERIAL.height];
    const c = [
      [B.minX, B.minZ],
      [B.maxX, B.minZ],
      [B.maxX, B.maxZ],
      [B.minX, B.maxZ]
    ];
    const pos = [];
    const uv = [];
    for (const k of [0, 3, 2, 0, 2, 1]) {
      pos.push(c[k][0], -0.05, c[k][1]);
      uv.push(...uvOf(c[k][0], c[k][1]));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    if (g.attributes.normal.getY(0) < 0) {
      g.index = null;
      const p = g.attributes.position.array;
      for (let i = 0; i < p.length; i += 9) for (let k = 0; k < 3; k++) [p[i + 3 + k], p[i + 6 + k]] = [p[i + 6 + k], p[i + 3 + k]];
      const u = g.attributes.uv.array;
      for (let i = 0; i < u.length; i += 6) for (let k = 0; k < 2; k++) [u[i + 2 + k], u[i + 4 + k]] = [u[i + 4 + k], u[i + 2 + k]];
      g.computeVertexNormals();
    }
    const ground = new THREE.Mesh(
      g,
      new THREE.MeshStandardMaterial({ map, alphaMap: mask, alphaTest: 0.5, roughness: 1, color: '#e4e2dc' })
    );
    ground.receiveShadow = true;
    scene.add(ground);

    // land outside the photo (neutral urban ground)
    const outer = layer('#a29d92', 0);
    const R = 6000;
    for (const poly of [
      [[-R, -R], [B.minX, -R], [B.minX, R], [-R, R]], // west
      [[B.minX, B.maxZ], [R, B.maxZ], [R, R], [B.minX, R]], // south
      [[B.minX, -R], [NORTH_SHORE_X, -R], [NORTH_SHORE_X, B.minZ], [B.minX, B.minZ]], // north
      EAST_LAND.map(([x, z]) => [x, Math.min(z, B.maxZ)]) // east (Te Papa / Clyde Quay)
    ])
      scene.add(flatShape(poly, -0.07, outer));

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
    [`NISSAN MOBIL 500`, '#ffffff', '#c3002f'],
    ['NISSAN MOTOR SPORT', '#c3002f', '#ffffff'],
    ['Mobil', '#ffffff', '#0b3c9e'],
    ['UNISYS', '#c8102e', '#ffffff'],
    ['SHARP', '#ffffff', '#c8102e'],
    ['SONY', '#111111', '#ffffff'],
    ['BRIDGESTONE', '#111111', '#e60012'],
    ['DUNLOP', '#ffd200', '#111111'],
    ['YOKOHAMA', '#ffffff', '#d7000f'],
    ['Castrol', '#007a3d', '#ffffff'],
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
  const dunlop = T.corners.find((c) => c.name === 'Dunlop Bridge');
  if (dunlop) {
    const c = T.tangents[dunlop.sample].z < 0 ? 1 : -1; // northbound: right (+) is the harbour side
    bridgeAt(dunlop.sample, c * (W / 2 + 3), -c * (2 * LANE + W / 2 + 3), 5.6, '#2a2a2a', [c * (W / 2 + 1.5), -c * LANE, -c * (2 * LANE + W / 2 + 1.5)], ['DUNLOP', '#ffd200', '#111111']);
  }

  // big hoardings on scaffolding behind the fence on the start straight (cf. 1990 start photo)
  {
    const BOARDS = [
      ['UNISYS', '#c8102e', '#ffffff'],
      ['SHARP  SHARP', '#ffffff', '#c8102e'],
      ['NISSAN', '#ffffff', '#c3002f'],
      ['SONY', '#111111', '#ffffff']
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
    const clearOrNull = (pts, radius = 0) => {
      const out = keepClear(pts, radius);
      const ring = radius ? Array.from({ length: 8 }, (_, k) => [out[0][0] + radius * Math.cos((k * Math.PI) / 4), out[0][1] + radius * Math.sin((k * Math.PI) / 4)]) : out;
      for (let i = 0; i < ring.length; i++) {
        const [ax, az] = ring[i];
        const [bx, bz] = ring[(i + 1) % ring.length];
        const L = Math.hypot(bx - ax, bz - az);
        for (let d = 0; d <= L; d += 1) if (T.distTo(ax + ((bx - ax) * d) / L, az + ((bz - az) * d) / L) < W / 2 + 1) return null;
      }
      // circuit passing right through the middle
      for (let i = 0; i < T.samples.length; i += 4) if (pointInPoly(T.samples[i].x, T.samples[i].z, ring)) return null;
      return out;
    };
    clearOrNull.nudge = keepClear;
    const city = buildTracedCity(scene, year, face, clearOrNull);
    avoid.push(...city.avoid);

    // BP House: the green-and-gold BP shield on the roof, facing the harbour and the circuit
    const bp = city.byName.get('BP House');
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
          c.fillText('BP', w / 2, h * 0.46);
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
    avoid.push({ x: cx, z: cz, r: 70 });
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
    avoid.push({ x: cx, z: cz, r: Math.max(sx, sz) / 2 + 10 });
  }

  // Overseas Passenger Terminal on Clyde Quay Wharf (beyond the photo)
  addMesh(new THREE.BoxGeometry(28, 12, 150), lmMat('#e6e6e0'), 611, 6, 120);
  addMesh(new THREE.ConeGeometry(15, 12, 4), lmMat('#7a6d62'), 611, 18, 120, Math.PI / 4);
  avoid.push({ x: 611, z: 120, r: 80 });

  // Parliament grounds at the north end: the Beehive and the Old Government Buildings
  {
    const [bx, bz] = PX(4835, 1100);
    const r = 85 * S;
    const ring = lmMat('#d9d4c8');
    for (let k = 0; k < 10; k++) {
      const rr = r * (1 - k * 0.035);
      addMesh(new THREE.CylinderGeometry(rr, rr, 3.6, 32), k % 2 ? ring : lmMat('#7e8a90', 0.4, 0.3), bx, 1.8 + k * 3.6, bz);
    }
    addMesh(new THREE.CylinderGeometry(r * 0.55, r * 0.64, 6, 32), lmMat('#8e7c63'), bx, 39, bz);
    avoid.push({ x: bx, z: bz, r: r + 10 });
    const ogb = [PX(4000, 1300), PX(4400, 1300), PX(4400, 1600), PX(4000, 1600)];
    const ox = (ogb[0][0] + ogb[2][0]) / 2;
    const oz = (ogb[0][1] + ogb[2][1]) / 2;
    addMesh(new THREE.BoxGeometry(Math.abs(ogb[2][0] - ogb[0][0]) * 0.8, 16, Math.abs(ogb[2][1] - ogb[0][1]) * 0.8), lmMat('#e3d9c2'), ox, 8, oz);
    addMesh(new THREE.ConeGeometry(Math.abs(ogb[2][0] - ogb[0][0]) * 0.55, 6, 4), lmMat('#a14f3f'), ox, 19, oz, Math.PI / 4);
    avoid.push({ x: ox, z: oz, r: 80 });
  }

  // --- procedural city blocks ----------------------------------------------
  const solidGeos = [];
  const glassGeos = [];

  // Outside the 1993 photo only — inside it, the traced buildings and the photo itself stand in.
  const jqRot = 0.17;
  const CELL = 30;
  for (let gx = -1500; gx <= 1500; gx += CELL) {
    for (let gz = -1700; gz <= 1300; gz += CELL) {
      const jx = gx + (rand() - 0.5) * 8;
      const jz = gz + (rand() - 0.5) * 8;
      const x = jx * Math.cos(-jqRot) - jz * Math.sin(-jqRot);
      const z = jx * Math.sin(-jqRot) + jz * Math.cos(-jqRot);
      if (insideAerial(x, z) || !onLand(x, z)) continue;
      const w = 14 + rand() * 12;
      const d = 14 + rand() * 12;
      // whole footprint (half-diagonal) must clear the barriers + footpath
      if (T.distTo(x, z) < W / 2 + 6 + Math.hypot(w, d) / 2) continue;
      if (pointInPoly(x, z, T.loopPoly)) continue;
      if (avoid.some((a) => Math.hypot(a.x - x, a.z - z) < a.r)) continue;
      if (rand() < 0.12) continue; // the odd carpark / gap
      // CBD is north-west; Te Aro south; height falls off with distance
      const cbd = Math.max(0, 1 - Math.hypot(x + 250, z + 350) / 900);
      const dist = Math.hypot(x, z + 200);
      if (dist > 1700) continue;
      let h = 7 + rand() * 12 + cbd * cbd * (20 + rand() * 55);
      if (dist > 800) h *= 0.6;
      const glass = cbd > 0.4 && rand() < 0.45;
      const color = glass
        ? pick(PALETTE_GLASS)
        : pick(rand() < 0.3 ? PALETTE_BRICK : rand() < 0.5 ? PALETTE_PASTEL : PALETTE_CONCRETE);
      (glass ? glassGeos : solidGeos).push(buildingBox(w, h, d, x, z, jqRot + (rand() - 0.5) * 0.05, color));
      // occasional podium + set-back tower
      if (h > 40 && rand() < 0.5) {
        const geo = buildingBox(w * 0.7, h * 0.25, d * 0.7, x, z, jqRot, color, h);
        (glass ? glassGeos : solidGeos).push(geo);
      }
    }
  }
  const winT = windowTex();
  const glsT = glassTex();
  for (const [geos, tex, rough, metal] of [
    [solidGeos, winT, 0.9, 0.0],
    [glassGeos, glsT, 0.35, 0.35]
  ]) {
    if (!geos.length) continue;
    const merged = mergeGeometries(geos, false);
    const mesh = new THREE.Mesh(
      merged,
      new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, roughness: rough, metalness: metal })
    );
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    geos.forEach((g) => g.dispose());
  }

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
        (kind === 'park' ? park : street).push([x, z, 0.8 + rand() * 0.4]);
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

  // --- hills around the harbour -------------------------------------------
  {
    const hillMat = new THREE.MeshStandardMaterial({ color: '#56703f', flatShading: true, roughness: 1 });
    const hill = (x, z, r, h, seg = 10) => {
      const g = new THREE.ConeGeometry(r, h, seg, 4);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        if (p.getY(i) > -h / 2 + 0.1 && p.getY(i) < h / 2 - 0.1) {
          p.setX(i, p.getX(i) * (0.85 + rand() * 0.3));
          p.setZ(i, p.getZ(i) * (0.85 + rand() * 0.3));
          p.setY(i, p.getY(i) + (rand() - 0.5) * h * 0.08);
        }
      }
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, hillMat);
      m.position.set(x, h / 2 - 2, z);
      m.scale.y = 0.7;
      scene.add(m);
    };
    hill(1150, 1000, 520, 196); // Mt Victoria (SE of the waterfront)
    hill(1700, 1700, 700, 240);
    hill(-1350, -250, 750, 260); // Kelburn (behind the CBD)
    hill(-1100, 1400, 650, 220); // Brooklyn / Aro Valley
    hill(-1200, -1500, 700, 280); // Tinakori / Wadestown
    hill(200, 2100, 900, 300);
    // across the harbour: Hutt hills to the north-east, Miramar to the east
    hill(4200, -4200, 1800, 420, 14);
    hill(1200, -6200, 2000, 450, 14);
    hill(-2600, -3600, 1600, 400, 12);
    hill(3600, 1200, 1200, 200, 12);
  }

  out.sceneryEnd = scene.children.length;
  return out;
}
