// src/lib/game/scenery.js  [codebase: waterfront-racer]
// Builds the world: road, kerbs, barriers, fences, ground, harbour, buildings,
// 1990s waterfront landmarks, trees, hills, start gantry.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TRACK_WIDTH as W, SAMPLES, jq, JQ_ROT, onLand, pointInPoly, COASTLINE } from './track.js';
import { mansardBuilding, bandedBrickBuilding, modernBlock } from './heritage.js';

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

  // --- harbour & land -----------------------------------------------------
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(12000, 12000),
    new THREE.MeshStandardMaterial({ color: '#2f5566', roughness: 0.25, metalness: 0.1 })
  );
  water.rotation.x = -Math.PI / 2;
  water.position.y = -1.6;
  scene.add(water);

  const land = flatShape(COASTLINE, -0.06, new THREE.MeshStandardMaterial({ color: '#8f8c84', roughness: 1 }));
  scene.add(land);
  // wharf edge (vertical face along the coastline)
  {
    const pos = [];
    for (let i = 0; i < COASTLINE.length - 4; i++) {
      const [x0, z0] = COASTLINE[i];
      const [x1, z1] = COASTLINE[i + 1];
      pos.push(x0, -0.06, z0, x1, -0.06, z1, x0, -1.7, z0, x1, -0.06, z1, x1, -1.7, z1, x0, -1.7, z0);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    scene.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#5b554c', side: THREE.DoubleSide })));
  }

  // grass inside the circuit (Frank Kitts Park etc.)
  // ground layers use polygonOffset so they never z-fight with the land plane
  const layer = (color, n) =>
    new THREE.MeshStandardMaterial({ color, roughness: 1, polygonOffset: true, polygonOffsetFactor: -n, polygonOffsetUnits: -n * 4 });
  const grassMat = layer('#5f8a45', 1);
  const carparkMat = layer('#6e6d69', 1);
  const innerGrass = layer('#5f8a45', 2);
  const innerCarpark = layer('#6e6d69', 2);
  // Waterfront strip between Jervois Quay and the harbour: Frank Kitts Park from 1990, carparks before
  const WATERFRONT = [
    jq(30, 8),
    [34, -250],
    [52, -170],
    [80, -110],
    [108, -55],
    [118, -20],
    [150, -5],
    [158, 40],
    [166, 50],
    [170, 104],
    [450, 96],
    [450, 290],
    [200, 290],
    jq(560, 8)
  ];
  scene.add(flatShape(WATERFRONT, -0.04, Y.frankKitts ? grassMat : carparkMat));
  scene.add(flatShape(T.loopPoly, -0.03, Y.frankKitts || T.id === 'original' ? innerGrass : innerCarpark));
  // Civic Square paving
  if (Y.civicSquare) {
    const c = jq(270, -60);
    const sq = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 55),
      layer('#b5a58c', 3)
    );
    sq.rotation.x = -Math.PI / 2;
    sq.position.set(c[0], -0.02, c[1]);
    sq.receiveShadow = true;
    scene.add(sq);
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
  function bridge(s, latFrom, latTo, h, color, banner) {
    bridgeAt(Math.floor(T.distOfJq(s) / T.ds), latFrom, latTo, h, color, banner);
  }
  function bridgeAt(i, latFrom, latTo, h, color, banner) {
    const p = T.samples[i];
    const n = T.normals[i];
    const t = T.tangents[i];
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.8 });
    const span = Math.abs(latTo - latFrom);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(span, 0.9, 5), mat);
    deck.position.y = h;
    deck.castShadow = true;
    g.add(deck);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(span, 1.1, 0.15), mat);
    rail.position.set(0, h + 1, 2.4);
    g.add(rail);
    const rail2 = rail.clone();
    rail2.position.z = -2.4;
    g.add(rail2);
    const lo = Math.min(latFrom, latTo) + 1;
    const hi = Math.max(latFrom, latTo) - 1;
    for (const l of [-29.5, -W / 2 - 3, W / 2 + 3, 29.5].filter((l) => l > lo && l < hi)) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(1.2, h, 1.2), mat);
      pier.position.set(-(l - (latFrom + latTo) / 2), h / 2, 0);
      g.add(pier);
    }
    if (banner) {
      const bm = new THREE.MeshBasicMaterial({ map: bannerTex(...banner) });
      for (const z of [2.55, -2.55]) {
        const b = new THREE.Mesh(new THREE.PlaneGeometry(span * 0.9, 1.6), bm);
        b.position.set(0, h + 0.1, z);
        if (z < 0) b.rotation.y = Math.PI;
        g.add(b);
      }
    }
    const mid = (latFrom + latTo) / 2;
    g.position.set(p.x + n.x * mid, 0, p.z + n.z * mid);
    g.rotation.y = Math.atan2(t.x, t.z);
    scene.add(g);
  }
  bridge(182, -40, 26, 6.2, '#9a9286'); // Harris St footbridge
  if (Y.cityToSea) bridge(236, -48, 46, 6.8, '#c8b48a'); // City to Sea bridge (1994)
  const dunlop = T.corners.find((c) => c.name === 'Dunlop Bridge');
  if (dunlop) bridgeAt(dunlop.sample, -31, 10, 5.6, '#2a2a2a', ['DUNLOP', '#ffd200', '#111111']);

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
      const lat = W / 2 + 3.2; // city side on the start straight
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

  // --- landmarks (approximate 1990s waterfront) ---------------------------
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
  const jqRot = JQ_ROT;

  // Key buildings on the city side of the start straight (from the 1990 start photo)
  {
    const face = Math.atan2(0.866, -0.5); // local +z toward the harbour
    const place = (grp, s, depth) => {
      const [x, z] = jq(s, -(30 + depth / 2));
      grp.position.set(x, 0, z);
      grp.rotation.y = face;
      scene.add(grp);
      avoid.push({ x, z, r: grp.userData.width / 2 + 8 });
    };
    place(mansardBuilding({ cols: 9, floors: 4 }), 98, 18);
    place(bandedBrickBuilding({ cols: 7, floors: 6 }), 128, 16);
    place(modernBlock({ cols: 8, floors: 7 }), 156, 18);
    place(bandedBrickBuilding({ cols: 6, floors: 5 }), 62, 16);
    place(modernBlock({ cols: 6, floors: 9 }), 32, 18);
  }

  // Michael Fowler Centre — brick octagon beside Jervois Quay
  {
    const [x, z] = jq(352, -42);
    addMesh(new THREE.CylinderGeometry(24, 28, 14, 8), lmMat('#8b5641'), x, 7, z, Math.PI / 8);
    addMesh(new THREE.CylinderGeometry(14, 24, 7, 8), lmMat('#6d6a64'), x, 17.5, z, Math.PI / 8);
    avoid.push({ x, z, r: 38 });
  }
  // Town Hall
  {
    const [x, z] = jq(318, -100);
    addMesh(new THREE.BoxGeometry(34, 20, 26), lmMat('#d9cfb5'), x, 10, z, jqRot);
    addMesh(new THREE.BoxGeometry(6, 30, 6), lmMat('#d9cfb5'), x - 14, 15, z - 6, jqRot);
    avoid.push({ x, z, r: 30 });
  }
  // Central Library (1991) — older library block before that
  if (!Y.library) {
    const [x, z] = jq(232, -112);
    addMesh(new THREE.BoxGeometry(50, 16, 30), lmMat('#a8a090'), x, 8, z, jqRot);
    avoid.push({ x, z, r: 40 });
  } else {
    const [x, z] = jq(232, -112);
    addMesh(new THREE.BoxGeometry(64, 20, 34), lmMat('#cfc8bd'), x, 10, z, jqRot);
    // nikau palm columns along the front
    const col = new THREE.CylinderGeometry(0.5, 0.7, 13, 8);
    const crown = new THREE.ConeGeometry(3.2, 2.2, 8);
    for (let k = -3; k <= 3; k++) {
      const [cx, cz] = jq(232 + k * 9, -88);
      addMesh(col, lmMat('#c7c0a6', 0.6, 0.4), cx, 6.5, cz);
      addMesh(crown, lmMat('#8d8a6a', 0.6, 0.5), cx, 13.5, cz);
    }
    avoid.push({ x, z, r: 45 });
  }
  avoid.push({ x: jq(270, -60)[0], z: jq(270, -60)[1], r: 38 }); // Civic Square

  // Queens Wharf Events Centre (opened 1995)
  if (Y.arena) {
    const x = 0, z = -292;
    addMesh(new THREE.BoxGeometry(56, 15, 40), lmMat('#dfe3e6'), x, 7.5, z, 0.35);
    addMesh(new THREE.CylinderGeometry(26, 26, 40, 16, 1, false, 0, Math.PI), lmMat('#9aa7b0', 0.5, 0.5), x, 15, z, 0.35).rotation.set(0, 0.35, Math.PI / 2);
  }
  // Academy of Fine Arts, gold dome
  {
    const x = -92, z = -300;
    addMesh(new THREE.BoxGeometry(18, 9, 14), lmMat('#e8e1cf'), x, 4.5, z, 0.5);
    addMesh(new THREE.SphereGeometry(4.5, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), lmMat('#d4a72c', 0.3, 0.9), x, 9, z);
  }
  // Harbour board sheds along the waterfront
  {
    const shed = (x, z, ry, l = 44) => {
      addMesh(new THREE.BoxGeometry(16, 8, l), lmMat('#c9b48e'), x, 4, z, ry);
      // gable roof: triangular prism along the shed's T.length
      const rg = new THREE.CylinderGeometry(9.2, 9.2, l, 3, 1);
      rg.rotateX(-Math.PI / 2); // prism axis along z, apex up
      rg.scale(1, 0.45, 1);
      addMesh(rg, lmMat('#7a7b78', 0.6, 0.3), x, 8 + 4.1 * 0.45 * 0.5, z, ry);
    };
    shed(108, 112, 0.05); // Shed 22
    avoid.push({ x: 108, z: 112, r: 28 });
    shed(-140, -380, 1.1, 50); // Queens Wharf sheds
    shed(-90, -420, 1.1, 40);
  }
  // Pre-Te Papa: harbour board warehouses and yards on the site
  if (!Y.tePapa) {
    const wh = lmMat('#9a5a44');
    for (const [x, z, l] of [
      [300, 222, 70],
      [370, 205, 50],
      [305, 268, 60]
    ]) {
      addMesh(new THREE.BoxGeometry(l, 12, 18), wh, x, 6, z, 0.03);
      const rg = new THREE.CylinderGeometry(10.4, 10.4, l, 3, 1);
      rg.rotateZ(Math.PI / 2);
      rg.rotateX(Math.PI);
      rg.scale(1, 0.35, 1);
      addMesh(rg, lmMat('#6f706c', 0.6, 0.3), x, 12 + 1.8, z, 0.03);
      avoid.push({ x, z, r: l / 2 + 6 });
    }
  }
  // Te Papa — under construction 1993–98
  else {
    const cx = 318, cz = 225;
    const dirt = new THREE.Mesh(new THREE.PlaneGeometry(170, 140), layer('#8b7a5c', 3));
    dirt.rotation.x = -Math.PI / 2;
    dirt.position.set(cx, -0.01, cz);
    dirt.receiveShadow = true;
    scene.add(dirt);
    const conc = lmMat('#b8b4aa');
    for (let fl = 0; fl < 4; fl++) {
      const w = 130 - fl * 22;
      addMesh(new THREE.BoxGeometry(w, 0.6, 90 - fl * 12), conc, cx, 5 + fl * 5.5, cz);
    }
    const colG = new THREE.BoxGeometry(0.8, 22, 0.8);
    for (let a = -60; a <= 60; a += 15)
      for (let b = -40; b <= 40; b += 20) if (rand() > 0.15) addMesh(colG, conc, cx + a, 11, cz + b);
    // tower cranes
    const crane = (x, z, ry) => {
      const yel = lmMat('#e0b31b', 0.6, 0.4);
      addMesh(new THREE.BoxGeometry(2.2, 52, 2.2), yel, x, 26, z);
      const jib = addMesh(new THREE.BoxGeometry(60, 1.6, 1.6), yel, x + 14 * Math.cos(ry), 52, z - 14 * Math.sin(ry), ry);
      jib.castShadow = true;
      addMesh(new THREE.BoxGeometry(5, 4, 4), lmMat('#ececec'), x, 49, z, ry);
    };
    crane(285, 200, 0.4);
    crane(360, 255, 2.4);
    // site hoarding
    const hoard = lmMat('#2d5f8a');
    addMesh(new THREE.BoxGeometry(170, 2.4, 0.3), hoard, cx, 1.2, cz - 70);
    addMesh(new THREE.BoxGeometry(170, 2.4, 0.3), hoard, cx, 1.2, cz + 70);
    avoid.push({ x: cx, z: cz, r: 95 });
  }
  // Hikitia, the old floating crane, at Taranaki St wharf
  {
    const x = 186, z = 78;
    addMesh(new THREE.BoxGeometry(11, 4, 50), lmMat('#2c3e50'), x, -0.6, z);
    addMesh(new THREE.BoxGeometry(9, 4, 12), lmMat('#e8e4da'), x, 3, z + 14);
    addMesh(new THREE.BoxGeometry(2.4, 24, 2.4), lmMat('#b03a2e'), x, 12, z - 8);
    const boom = addMesh(new THREE.BoxGeometry(1.6, 1.6, 38), lmMat('#b03a2e'), x, 26, z - 20);
    boom.rotation.x = 0.35;
  }
  // a couple of moored vessels
  addMesh(new THREE.BoxGeometry(14, 6, 70), lmMat('#8c1c1c'), 330, -0.4, 60, 1.52);
  addMesh(new THREE.BoxGeometry(12, 5, 24), lmMat('#f0f0f0'), 335, 4, 60, 1.52);
  addMesh(new THREE.BoxGeometry(9, 4, 40), lmMat('#1b3a5c'), 120, -0.4, -260, 0.5);
  // Overseas Passenger Terminal, Clyde Quay
  {
    addMesh(new THREE.BoxGeometry(30, 12, 90), lmMat('#e6e6e0'), 640, 6, 40, 0.15);
    addMesh(new THREE.ConeGeometry(16, 14, 4), lmMat('#7a6d62'), 640, 19, 40, Math.PI / 4);
  }

  // CBD towers (1990s skyline, approximate)
  const towers = [
    Y.majestic && { x: -430, z: -170, w: 30, d: 30, h: 116, c: '#8796a0', glass: true }, // Majestic Centre (1991)
    { x: -380, z: -420, w: 34, d: 34, h: 103, c: '#3b3330', glass: true }, // BNZ Centre
    { x: -330, z: -560, w: 26, d: 30, h: 90, c: '#5e6e74', glass: true }, // State Insurance
    { x: -300, z: -260, w: 28, d: 28, h: 84, c: '#b9b2a2', glass: false },
    { x: -260, z: -120, w: 26, d: 34, h: 70, c: '#a59a83', glass: true },
    { x: -500, z: -330, w: 30, d: 30, h: 95, c: '#7f97a3', glass: true },
    { x: -250, z: 30, w: 24, d: 30, h: 58, c: '#d9d1c1', glass: false },
    { x: -560, z: -80, w: 28, d: 28, h: 78, c: '#9fb3bd', glass: true },
    { x: -240, z: -360, w: 26, d: 26, h: 66, c: '#c9c2b4', glass: false }
  ];

  // --- procedural city blocks ----------------------------------------------
  const solidGeos = [];
  const glassGeos = [];
  for (const t of towers.filter(Boolean)) {
    if (T.distTo(t.x, t.z) < 30) continue;
    (t.glass ? glassGeos : solidGeos).push(buildingBox(t.w, t.h, t.d, t.x, t.z, jqRot, t.c));
    avoid.push({ x: t.x, z: t.z, r: Math.max(t.w, t.d) * 0.9 });
  }

  const CELL = 30;
  for (let gx = -1000; gx <= 900; gx += CELL) {
    for (let gz = -900; gz <= 1000; gz += CELL) {
      // rotate grid to Jervois Quay alignment for the CBD feel
      const jx = gx + (rand() - 0.5) * 8;
      const jz = gz + (rand() - 0.5) * 8;
      const x = jx * Math.cos(-jqRot) - jz * Math.sin(-jqRot);
      const z = jx * Math.sin(-jqRot) + jz * Math.cos(-jqRot);
      if (!onLand(x, z)) continue;
      if (T.distTo(x, z) < 24) continue;
      if (pointInPoly(x, z, T.loopPoly)) continue;
      if (z < -240 && x > -200) continue; // open wharf area
      // nothing between Jervois Quay and the harbour (waterfront strip)
      if ((x + 160) * 0.866 + (z + 270) * -0.5 > 8 && z < 290) continue;
      if (x > 440 && z < 230) continue; // Chaffers / OPT area
      if (avoid.some((a) => Math.hypot(a.x - x, a.z - z) < a.r)) continue;
      if (rand() < 0.12) continue; // the odd carpark / gap
      // CBD is north-west; Te Aro south; height falls off with distance
      const cbd = Math.max(0, 1 - Math.hypot(x + 380, z + 250) / 650);
      const dist = Math.hypot(x, z);
      if (dist > 1300) continue;
      let h = 7 + rand() * 12 + cbd * cbd * (20 + rand() * 55);
      if (dist > 800) h *= 0.6;
      const w = 14 + rand() * 12;
      const d = 14 + rand() * 12;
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

  // --- trees (pōhutukawa in Frank Kitts Park, along Cable St) --------------
  {
    const spots = [];
    for (let k = 0; k < 1400 && spots.length < 170; k++) {
      const x = -40 + rand() * 200;
      const z = -240 + rand() * 330;
      if (!Y.frankKitts || !onLand(x, z) || !pointInPoly(x, z, WATERFRONT)) continue;
      if (T.distTo(x, z) < 11) continue;
      spots.push([x, z, 0.8 + rand() * 0.6]);
    }
    for (let d = 0; d < T.length; d += 22) {
      const i = Math.floor(d / T.ds);
      const p = T.samples[i];
      if (p.z < 250) continue; // Cable St only
      const n = T.normals[i];
      const lat = -(W / 2 + 4.5);
      spots.push([p.x + n.x * lat, p.z + n.z * lat, 0.7]);
    }
    const trunkG = new THREE.CylinderGeometry(0.35, 0.5, 3, 6);
    const crownG = new THREE.IcosahedronGeometry(3.2, 0);
    const trunks = new THREE.InstancedMesh(trunkG, lmMat('#5a4636'), spots.length);
    const crowns = new THREE.InstancedMesh(crownG, new THREE.MeshStandardMaterial({ color: '#3f6b35', flatShading: true }), spots.length);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const sc = new THREE.Vector3();
    spots.forEach(([x, z, s], k) => {
      m4.compose(new THREE.Vector3(x, 1.5 * s, z), q, sc.set(s, s, s));
      trunks.setMatrixAt(k, m4);
      m4.compose(new THREE.Vector3(x, 4.2 * s, z), q, sc.set(s * 1.3, s * 0.85, s * 1.3));
      crowns.setMatrixAt(k, m4);
    });
    crowns.castShadow = trunks.castShadow = true;
    scene.add(trunks, crowns);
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
    hill(1050, 650, 520, 230); // Mt Victoria
    hill(1500, 1200, 700, 260);
    hill(-1400, -300, 750, 260); // Kelburn
    hill(-1300, 700, 650, 220); // Brooklyn / Aro Valley hills
    hill(-1200, -1200, 700, 280); // Tinakori / Wadestown
    hill(200, 1700, 900, 300);
    // across the harbour (Eastbourne / Hutt hills)
    hill(3500, -3000, 1800, 420, 14);
    hill(500, -4200, 2000, 450, 14);
    hill(-2600, -3400, 1600, 400, 12);
  }

  return out;
}
