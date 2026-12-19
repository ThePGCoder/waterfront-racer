// src/lib/game/crowd.js  [codebase: waterfront-racer]
// Spectators: a couple of rows behind the fences all round the circuit (thicker at the
// start and the corners), and along the edge of the raised Frank Kitts Park deck.
// Original varied, instanced human meshes with cell-level LOD, independent
// clothes/skin/hair and subtle movement. Returns { time } for frame updates.
import * as THREE from 'three';
import { TRACK_WIDTH as W, pointInPoly } from './track.js';
import { activeBuildings } from './waterfrontLandmarks.js';
import { addSpectators } from './spectators.js';

const MAX = 6500;

export function buildCrowd(scene, T, year, rand, { onLand, fkDeck, avoid = [] }) {
  const spots = []; // [x, y, z, yaw, seated?]
  const footprints=activeBuildings(year);
  const inBuilding = (x, z) =>
    footprints.some((b) => (!b.from || year >= b.from) && (!b.until || year <= b.until) && (b.pts ? pointInPoly(x, z, b.pts) : Math.hypot(x - b.oct[0], z - b.oct[1]) < b.oct[2] + 1.5)) ||
    avoid.some((a) => a.special && Math.hypot(a.x - x, a.z - z) < a.r);
  const nearCorner = (d) => T.corners.some((c) => Math.abs(c.sample * T.ds - d) < 55);
  const onDeck = (x, z) => fkDeck && pointInPoly(x, z, fkDeck.poly);
  const parkHeight = (x,z) => onDeck(x,z) ? (fkDeck.heightAt?.(x,z)??fkDeck.h) : 0;
  const parkClear = (x,z) => !onDeck(x,z) || (fkDeck.seatHeight?.(x,z)==null && !(fkDeck.blocked??[]).some(p=>Math.hypot(x-p.x,z-p.z)<p.r));

  // --- main grandstand on the start straight (like the 1991 photo: open blue-and-white tiers
  // behind the fence, packed). Built on whichever side of the straight has room.
  const STAND = { d0: 18, d1: 98, tiers: 9, rise: 0.48, depth: 0.85 };
  const lat0 = W / 2 + 3.2;
  const room = (side) => {
    let bad = 0;
    for (let d = STAND.d0; d <= STAND.d1; d += 4) {
      const i = Math.floor(d / T.ds) % T.samples.length;
      const p = T.samples[i];
      const n = T.normals[i];
      for (const l of [lat0, lat0 + STAND.tiers * STAND.depth]) {
        const x = p.x + n.x * side * l;
        const z = p.z + n.z * side * l;
        if (!onLand(x, z) || inBuilding(x, z) || T.distTo(x, z) < W / 2 + 2.5) bad++;
      }
    }
    return bad;
  };
  const standSide = room(1) <= room(-1) ? 1 : -1;
  {
    const steps = [];
    const seats = [];
    for (let d = STAND.d0; d < STAND.d1; d += 2) {
      const i = Math.floor(d / T.ds) % T.samples.length;
      const p = T.samples[i];
      const n = T.normals[i];
      const t = T.tangents[i];
      const yaw = Math.atan2(t.x, t.z);
      for (let k = 0; k < STAND.tiers; k++) {
        const l = standSide * (lat0 + (k + 0.5) * STAND.depth);
        const x = p.x + n.x * l;
        const z = p.z + n.z * l;
        if (!onLand(x, z) || inBuilding(x, z) || T.distTo(x, z) < W / 2 + 2.5) continue;
        const h = (k + 1) * STAND.rise;
        steps.push([x, h, z, yaw]);
        seats.push([x, h, z, yaw, k]);
        // spectators: two to a 2 m step, a few empty seats
        for (const a of [-0.5, 0.5]) {
          if (rand() > 0.9) continue;
          const sx = x + t.x * (a + (rand() - 0.5) * 0.3) - n.x * standSide * 0.1;
          const sz = z + t.z * (a + (rand() - 0.5) * 0.3) - n.z * standSide * 0.1;
          if(!onLand(sx,sz) || inBuilding(sx,sz) || T.distTo(sx,sz)<W/2+1.6)continue;
          spots.push([sx, h, sz, Math.atan2(p.x - sx, p.z - sz) + (rand() - 0.5) * 0.35, true]);
        }
      }
    }
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    // stepped concrete/scaffold body: each piece runs from the ground to its tier
    const stepG = new THREE.BoxGeometry(2.04, 1, STAND.depth + 0.02);
    stepG.translate(0, -0.5, 0);
    const body = new THREE.InstancedMesh(stepG, new THREE.MeshStandardMaterial({ color: '#c9ccd0', roughness: 0.85 }), steps.length);
    steps.forEach(([x, h, z, yaw], k) => body.setMatrixAt(k, m4.compose(new THREE.Vector3(x, h, z), q.setFromAxisAngle(up, yaw), new THREE.Vector3(1, h, 1))));
    body.castShadow = body.receiveShadow = true;
    scene.add(body);
    // seat rows: blue with a white band every third tier
    const seatG = new THREE.BoxGeometry(2.0, 0.13, 0.42);
    const seatM = new THREE.InstancedMesh(seatG, new THREE.MeshStandardMaterial({ roughness: 0.6 }), seats.length);
    const c = new THREE.Color();
    seats.forEach(([x, h, z, yaw, k], j) => {
      const back = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)).multiplyScalar(standSide * 0.10);
      seatM.setMatrixAt(j, m4.compose(new THREE.Vector3(x + back.x, h + 0.37, z + back.z), q.setFromAxisAngle(up, yaw), new THREE.Vector3(1, 1, 1)));
      seatM.setColorAt(j, c.set(k % 3 === 2 ? '#e9ecef' : '#1f4fa3'));
    });
    seatM.receiveShadow = true;
    const brackets = new THREE.InstancedMesh(new THREE.BoxGeometry(1.70,.30,.14), new THREE.MeshStandardMaterial({color:'#757e86',roughness:.84}),seats.length);
    seats.forEach(([x,h,z,yaw],j)=>{
      const back=new THREE.Vector3(Math.cos(yaw),0,-Math.sin(yaw)).multiplyScalar(standSide*.10);
      brackets.setMatrixAt(j,m4.compose(new THREE.Vector3(x+back.x,h+.15,z+back.z),q.setFromAxisAngle(up,yaw),new THREE.Vector3(1,1,1)));
    });
    scene.add(brackets,seatM);
    // back rail and sponsor boards along the top
    const rail = new THREE.InstancedMesh(new THREE.BoxGeometry(2.04, 1.1, 0.08), new THREE.MeshStandardMaterial({ color: '#1d2f66', roughness: 0.5 }), Math.ceil((STAND.d1 - STAND.d0) / 2));
    let r = 0;
    for (let d = STAND.d0; d < STAND.d1; d += 2) {
      const i = Math.floor(d / T.ds) % T.samples.length;
      const p = T.samples[i];
      const n = T.normals[i];
      const t = T.tangents[i];
      const l = standSide * (lat0 + STAND.tiers * STAND.depth + 0.05);
      const x = p.x + n.x * l;
      const z = p.z + n.z * l;
      if (!onLand(x, z) || inBuilding(x, z)) continue;
      rail.setMatrixAt(r++, m4.compose(new THREE.Vector3(x, STAND.tiers * STAND.rise + 0.55, z), q.setFromAxisAngle(up, Math.atan2(t.x, t.z)), new THREE.Vector3(1, 1, 1)));
    }
    rail.count = r;
    scene.add(rail);
  }

  // behind the fences
  for (let d = 0; d < T.length; d += 1.05) {
    const i = Math.floor(d / T.ds) % T.samples.length;
    const p = T.samples[i];
    const n = T.normals[i];
    const t = T.tangents[i];
    const dense = d < 140 || d > T.length - 60 ? 0.92 : nearCorner(d) ? 0.8 : 0.42;
    for (const side of [-1, 1])
      for (let row = 0; row < 3; row++) {
        if (side === standSide && d > STAND.d0 - 2 && d < STAND.d1 + 2) continue; // the grandstand is there
        if (rand() > dense * (row === 2 ? 0.45 : 1)) continue;
        const lat = side * (W / 2 + 2.1 + row * 0.85 + rand() * 0.35);
        const along = (rand() - 0.5) * 0.7;
        const x = p.x + n.x * lat + t.x * along;
        const z = p.z + n.z * lat + t.z * along;
        if (!onLand(x, z) || T.distTo(x, z) < W / 2 + 1.6 || inBuilding(x, z)) continue;
        if(!parkClear(x,z))continue;
        const y = parkHeight(x,z);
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
          if (!pointInPoly(x,z,ring) || !onLand(x,z) || T.distTo(x, z) > 45 || T.distTo(x,z)<W/2+1.6 || inBuilding(x,z)) continue; // only the edges that overlook the circuit
          if(!parkClear(x,z))continue;
          spots.push([x, parkHeight(x,z), z, Math.atan2(T.samples[i].x - x, T.samples[i].z - z) + (rand() - 0.5) * 0.6]);
        }
      }
    }
  }
  if(fkDeck?.seatSlots)spots.push(...fkDeck.seatSlots.filter(([x,,z])=>onLand(x,z)&&T.distTo(x,z)>W/2+2.2));
  while (spots.length > MAX) spots.splice(Math.floor(rand() * spots.length), 1);
  if (!spots.length) return { time: { value: 0 } };

  return addSpectators(scene,spots,rand);
}
