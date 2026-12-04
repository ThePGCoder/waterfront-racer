// src/lib/game/nature.js  [codebase: waterfront-racer]
// Harbour water (reflective, animated), rock seawall, and pōhutukawa trees.
import * as THREE from 'three';
import { Water } from 'three/examples/jsm/objects/Water.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Tileable normal map from summed integer-frequency waves (no external image needed). */
function waterNormals(size = 256) {
  const waves = [];
  let seed = 7;
  const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 28; i++) {
    const kx = Math.round((r() - 0.5) * 24) || 1;
    const ky = Math.round((r() - 0.5) * 24) || 1;
    const amp = 1 / Math.sqrt(kx * kx + ky * ky);
    waves.push({ kx, ky, amp, ph: r() * Math.PI * 2 });
  }
  const H = new Float32Array(size * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let h = 0;
      for (const w of waves) h += w.amp * Math.sin(((w.kx * x + w.ky * y) / size) * Math.PI * 2 + w.ph);
      H[y * size + x] = h;
    }
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  const at = (x, y) => H[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * 2.2;
      const dy = (at(x, y + 1) - at(x, y - 1)) * 2.2;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      img.data[i] = (-dx / len) * 127 + 128;
      img.data[i + 1] = (-dy / len) * 127 + 128;
      img.data[i + 2] = (1 / len) * 127 + 128;
      img.data[i + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function makeWater(scene, sunDir) {
  const water = new Water(new THREE.PlaneGeometry(60000, 60000), {
    textureWidth: 512,
    textureHeight: 512,
    waterNormals: waterNormals(),
    sunDirection: sunDir.clone().normalize(),
    sunColor: 0xfff1d8,
    waterColor: 0x1b5566,
    distortionScale: 1.6,
    fog: !!scene.fog,
    alpha: 1
  });
  // Wellington harbour is more green-blue than mirror: tone down sky reflection
  water.material.fragmentShader = water.material.fragmentShader
    .replace('float rf0 = 0.3;', 'float rf0 = 0.06;')
    .replace('reflectionSample * 0.9', 'reflectionSample * vec3(0.55, 0.68, 0.75)')
    .replace('sunColor * diffuseLight * 0.3 + scatter', 'sunColor * diffuseLight * 0.25 + scatter * 1.6 + waterColor * 0.6');
  water.material.needsUpdate = true;
  water.rotation.x = -Math.PI / 2;
  water.position.y = -1.5;
  water.material.uniforms.size.value = 6; // smaller ripples
  scene.add(water);
  return water;
}

/** Rip-rap (rock armour) along coast segments [[x0,z0],[x1,z1]], pushed seaward. */
export function makeRockWall(scene, segments, rand, onLand, keep = () => true) {
  const geo = new THREE.DodecahedronGeometry(1, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setXYZ(i, pos.getX(i) * (0.8 + rand() * 0.4), pos.getY(i) * (0.7 + rand() * 0.3), pos.getZ(i) * (0.8 + rand() * 0.4));
  geo.computeVertexNormals();
  const spots = [];
  for (const [[x0, z0], [x1, z1]] of segments) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    if (len < 0.5) continue;
    let nx = (z1 - z0) / len;
    let nz = -(x1 - x0) / len;
    const mx = (x0 + x1) / 2;
    const mz = (z0 + z1) / 2;
    if (onLand(mx + nx * 3, mz + nz * 3)) {
      nx = -nx;
      nz = -nz;
    }
    for (let d = 0; d < len; d += 1.6) {
      const t = d / len;
      for (const row of [0.5, 1.8, 3.1]) {
        const x = x0 + (x1 - x0) * t + nx * (row + rand() * 0.6);
        const z = z0 + (z1 - z0) * t + nz * (row + rand() * 0.6);
        if (keep(x, z)) spots.push([x, -0.45 - row * 0.4 + rand() * 0.2, z, 0.7 + rand() * 0.7]);
      }
    }
  }
  if (!spots.length) return null;
  const mesh = new THREE.InstancedMesh(
    geo,
    new THREE.MeshStandardMaterial({ color: '#7d7b74', roughness: 0.95, flatShading: true }),
    spots.length
  );
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const sc = new THREE.Vector3();
  const col = new THREE.Color();
  spots.forEach(([x, y, z, s], k) => {
    q.setFromEuler(e.set(rand() * 3, rand() * 3, rand() * 3));
    m4.compose(new THREE.Vector3(x, y, z), q, sc.set(s * 1.1, s * 0.8, s));
    mesh.setMatrixAt(k, m4);
    const g = 0.75 + rand() * 0.35;
    mesh.setColorAt(k, col.setRGB(g, g * 0.98, g * 0.92));
  });
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

// ---------------------------------------------------------------------------
// Trees: each variant is one merged geometry with vertex colours.
// ---------------------------------------------------------------------------
function colourise(geo, base, rand, vary = 0.12, shadeY = null) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const p = g.attributes.position;
  const c = new Float32Array(p.count * 3);
  const col = new THREE.Color(base);
  for (let i = 0; i < p.count; i += 3) {
    const v = 1 - vary + rand() * vary * 2;
    for (let k = 0; k < 3; k++) {
      const y = p.getY(i + k);
      const shade = shadeY ? 0.65 + 0.35 * Math.min(1, Math.max(0, (y - shadeY[0]) / (shadeY[1] - shadeY[0]))) : 1;
      c[(i + k) * 3] = col.r * v * shade;
      c[(i + k) * 3 + 1] = col.g * v * shade;
      c[(i + k) * 3 + 2] = col.b * v * shade;
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.deleteAttribute('uv');
  return g;
}

function blob(r, rand, detail = 1) {
  const g = new THREE.IcosahedronGeometry(r, detail);
  const p = g.attributes.position;
  // consistent displacement per unique vertex position
  const cache = new Map();
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    if (!cache.has(key)) cache.set(key, 0.78 + rand() * 0.44);
    const s = cache.get(key);
    p.setXYZ(i, p.getX(i) * s, p.getY(i) * s * 0.8, p.getZ(i) * s);
  }
  g.computeVertexNormals();
  return g;
}

/** Pōhutukawa: multi-trunk, wide dark-green dome. ~10 m across. */
export function pohutukawaGeometry(rand) {
  const parts = [];
  const trunkCol = '#4d3b2c';
  // spreading trunks
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + rand();
    const len = 3 + rand() * 1.2;
    const t = new THREE.CylinderGeometry(0.16, 0.32, len, 6);
    t.translate(0, len / 2, 0);
    t.rotateZ(0.45 + rand() * 0.25);
    t.rotateY(a);
    parts.push(colourise(t, trunkCol, rand, 0.1));
  }
  // canopy blobs in a low dome
  const n = 9 + Math.floor(rand() * 4);
  for (let k = 0; k < n; k++) {
    const a = rand() * Math.PI * 2;
    const rr = k === 0 ? 0 : 1.6 + rand() * 2.4;
    const r = 1.8 + rand() * 1.1;
    const b = blob(r, rand);
    b.scale(1.2, 0.75, 1.2);
    b.translate(Math.cos(a) * rr, 3.4 + (k === 0 ? 1.2 : rand() * 1.1) - rr * 0.12, Math.sin(a) * rr);
    parts.push(colourise(b, rand() < 0.5 ? '#2f5a2a' : '#3a6631', rand, 0.16, [2.2, 5.5]));
  }
  // a few red flower clusters (it is December, after all)
  for (let k = 0; k < 6; k++) {
    const a = rand() * Math.PI * 2;
    const rr = 1 + rand() * 3;
    const f = blob(0.45, rand, 0);
    f.translate(Math.cos(a) * rr, 4.6 + rand() * 0.8, Math.sin(a) * rr);
    parts.push(colourise(f, '#b3202a', rand, 0.15));
  }
  return mergeGeometries(parts, false);
}

/** Street tree (plane/ash style): single trunk, rounder lighter canopy. */
export function streetTreeGeometry(rand) {
  const parts = [];
  const t = new THREE.CylinderGeometry(0.14, 0.24, 4.2, 6);
  t.translate(0, 2.1, 0);
  parts.push(colourise(t, '#5b4a3a', rand, 0.1));
  for (let k = 0; k < 6; k++) {
    const a = rand() * Math.PI * 2;
    const rr = k === 0 ? 0 : 0.9 + rand() * 1.2;
    const b = blob(1.3 + rand() * 0.7, rand);
    b.translate(Math.cos(a) * rr, 4.8 + rand() * 1.4, Math.sin(a) * rr);
    parts.push(colourise(b, '#4f7a3a', rand, 0.15, [3.6, 7]));
  }
  return mergeGeometries(parts, false);
}

/** Cabbage tree (tī kōuka): slim forked trunk with spiky tufts. */
export function cabbageTreeGeometry(rand) {
  const parts = [];
  const t = new THREE.CylinderGeometry(0.1, 0.16, 3, 5);
  t.translate(0, 1.5, 0);
  parts.push(colourise(t, '#6b5a48', rand, 0.1));
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2 + rand();
    const br = new THREE.CylinderGeometry(0.06, 0.09, 1.6, 5);
    br.translate(0, 0.8, 0);
    br.rotateZ(0.5);
    br.rotateY(a);
    br.translate(0, 3, 0);
    parts.push(colourise(br, '#6b5a48', rand, 0.1));
    // tuft of narrow leaves
    const tip = new THREE.Vector3(Math.cos(-a) * 0.75, 4.35, Math.sin(-a) * 0.75);
    for (let l = 0; l < 14; l++) {
      const leaf = new THREE.ConeGeometry(0.05, 1.1, 3);
      leaf.translate(0, 0.55, 0);
      leaf.rotateZ((rand() - 0.5) * 2.4);
      leaf.rotateY(rand() * Math.PI * 2);
      leaf.translate(tip.x, tip.y, tip.z);
      parts.push(colourise(leaf, '#6f8a3c', rand, 0.2));
    }
  }
  return mergeGeometries(parts, false);
}

/** Place a list of [x, z, scale] using a few geometry variants as instanced meshes. */
export function plantTrees(scene, spots, makers, rand) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true });
  const variants = makers.map((mk) => mk(rand));
  const buckets = variants.map(() => []);
  for (const s of spots) buckets[Math.floor(rand() * variants.length)].push(s);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const sc = new THREE.Vector3();
  variants.forEach((geo, v) => {
    const list = buckets[v];
    if (!list.length) return;
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach(([x, z, s, y = 0], k) => {
      q.setFromAxisAngle(up, rand() * Math.PI * 2);
      m4.compose(new THREE.Vector3(x, y, z), q, sc.set(s, s * (0.9 + rand() * 0.2), s));
      mesh.setMatrixAt(k, m4);
    });
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
  });
}

/** Gradient sky dome (also gives the water something blue to reflect). */
export function makeSky(scene) {
  const geo = new THREE.SphereGeometry(40000, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color('#4f86c6') },
      horizon: { value: new THREE.Color('#cfe0ea') },
      bottom: { value: new THREE.Color('#9fb6c4') }
    },
    vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 bottom; varying vec3 vP;
      void main(){ float h = vP.y; vec3 c = h > 0.0 ? mix(horizon, top, pow(min(1.0, h * 2.2), 0.7)) : mix(horizon, bottom, min(1.0, -h * 6.0));
      gl_FragColor = vec4(c, 1.0); }`
  });
  const sky = new THREE.Mesh(geo, mat);
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  scene.add(sky);
  return sky;
}
