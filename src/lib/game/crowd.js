// src/lib/game/crowd.js  [codebase: waterfront-racer]
// Spectators: a couple of rows behind the fences all round the circuit (thicker at the
// start and the corners), and along the edge of the raised Frank Kitts Park deck.
// Two instanced meshes (body tinted by shirt colour, head by skin tone) with a little
// shader bob so the crowd isn't frozen. Returns { time } — a uniform to advance each frame.
import * as THREE from 'three';
import { TRACK_WIDTH as W, pointInPoly } from './track.js';
import { BUILDINGS } from './geodata.js';

const MAX = 4200;
const SHIRTS = ['#f2f2ee', '#1d3f94', '#c8102e', '#111111', '#ffd200', '#2f6b3a', '#7a7f87', '#e86a1c', '#5aa9e6', '#8a2a5a', '#d9c7a0', '#3a3a5a'];
const SKIN = ['#f1c9a5', '#e0ac85', '#c68863', '#8d5a3b', '#f5d6bd', '#b97a57'];

export function buildCrowd(scene, T, year, rand, { onLand, fkDeck, avoid = [] }) {
  const spots = []; // [x, y, z, yaw]
  const inBuilding = (x, z) =>
    BUILDINGS.some((b) => (!b.until || year <= b.until) && (b.pts ? pointInPoly(x, z, b.pts) : Math.hypot(x - b.oct[0], z - b.oct[1]) < b.oct[2] + 1.5)) ||
    avoid.some((a) => a.special && Math.hypot(a.x - x, a.z - z) < a.r);
  const nearCorner = (d) => T.corners.some((c) => Math.abs(c.sample * T.ds - d) < 55);
  const onDeck = (x, z) => fkDeck && pointInPoly(x, z, fkDeck.poly);

  // behind the fences
  for (let d = 0; d < T.length; d += 1.05) {
    const i = Math.floor(d / T.ds) % T.samples.length;
    const p = T.samples[i];
    const n = T.normals[i];
    const t = T.tangents[i];
    const dense = d < 140 || d > T.length - 60 ? 0.92 : nearCorner(d) ? 0.8 : 0.42;
    for (const side of [-1, 1])
      for (let row = 0; row < 3; row++) {
        if (rand() > dense * (row === 2 ? 0.45 : 1)) continue;
        const lat = side * (W / 2 + 2.1 + row * 0.85 + rand() * 0.35);
        const along = (rand() - 0.5) * 0.7;
        const x = p.x + n.x * lat + t.x * along;
        const z = p.z + n.z * lat + t.z * along;
        if (!onLand(x, z) || T.distTo(x, z) < W / 2 + 1.6 || inBuilding(x, z)) continue;
        const y = onDeck(x, z) ? fkDeck.h : 0;
        spots.push([x, y, z, Math.atan2(p.x - x, p.z - z) + (rand() - 0.5) * 0.8]);
      }
  }
  // along the top of the Frank Kitts Park walls, looking down on the promenade
  if (fkDeck) {
    const ring = fkDeck.poly;
    for (let k = 0; k < ring.length; k++) {
      const [x0, z0] = ring[k];
      const [x1, z1] = ring[(k + 1) % ring.length];
      const L = Math.hypot(x1 - x0, z1 - z0);
      for (let d = 0; d < L; d += 0.9) {
        for (const inset of [1.0, 1.9, 3.2]) {
          if (rand() > (inset > 3 ? 0.35 : 0.75)) continue;
          // step inwards (towards the deck's inside) from the edge
          const ex = x0 + ((x1 - x0) * d) / L;
          const ez = z0 + ((z1 - z0) * d) / L;
          let nx = -(z1 - z0) / L;
          let nz = (x1 - x0) / L;
          if (!pointInPoly(ex + nx * 2, ez + nz * 2, ring)) {
            nx = -nx;
            nz = -nz;
          }
          const x = ex + nx * inset;
          const z = ez + nz * inset;
          const i = T.nearestGlobal(x, z);
          if (T.distTo(x, z) > 45) continue; // only the edges that overlook the circuit
          spots.push([x, fkDeck.h, z, Math.atan2(T.samples[i].x - x, T.samples[i].z - z) + (rand() - 0.5) * 0.6]);
        }
      }
    }
  }
  while (spots.length > MAX) spots.splice(Math.floor(rand() * spots.length), 1);
  if (!spots.length) return { time: { value: 0 } };

  // geometry: body (trousers darker via vertex colour), head
  const bodyG = new THREE.CylinderGeometry(0.16, 0.2, 1.42, 5, 1, false);
  bodyG.translate(0, 0.71, 0);
  const P = bodyG.attributes.position;
  const col = [];
  for (let i = 0; i < P.count; i++) {
    const c = P.getY(i) < 0.75 ? 0.28 : 1;
    col.push(c, c, c);
  }
  bodyG.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const headG = new THREE.IcosahedronGeometry(0.12, 0);
  headG.translate(0, 1.56, 0);

  const time = { value: 0 };
  const bob = (m) => {
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = time;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float ph = float(gl_InstanceID) * 1.7313;
          transformed.y += 0.05 * max(0.0, sin(uTime * (1.6 + mod(ph, 2.3)) + ph));`
        );
    };
    m.customProgramCacheKey = () => 'crowd-bob';
    return m;
  };
  const bodies = new THREE.InstancedMesh(bodyG, bob(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 })), spots.length);
  const heads = new THREE.InstancedMesh(headG, bob(new THREE.MeshStandardMaterial({ roughness: 0.8 })), spots.length);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const sc = new THREE.Vector3();
  const c = new THREE.Color();
  spots.forEach(([x, y, z, yaw], k) => {
    const s = 0.9 + rand() * 0.2;
    m4.compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(up, yaw), sc.set(s, s, s));
    bodies.setMatrixAt(k, m4);
    heads.setMatrixAt(k, m4);
    bodies.setColorAt(k, c.set(SHIRTS[Math.floor(rand() * SHIRTS.length)]));
    heads.setColorAt(k, c.set(SKIN[Math.floor(rand() * SKIN.length)]));
  });
  bodies.castShadow = true;
  bodies.receiveShadow = true;
  // instanced meshes spread over the whole circuit: never frustum-cull them as one blob
  bodies.frustumCulled = false;
  heads.frustumCulled = false;
  scene.add(bodies, heads);
  return { time, count: spots.length };
}
