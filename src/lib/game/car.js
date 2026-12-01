// src/lib/game/car.js  [codebase: waterfront-racer]
// Low-poly 90s touring car model + simple arcade physics for the player.
import * as THREE from 'three';
import { TRACK_WIDTH, nearestLocal, nearestGlobal, lateral, normals, samples, tangents, ds, SAMPLES } from './track.js';

export const CAR_LIVERIES = [
  { name: 'Commodore #05', body: '#c8102e', stripe: '#ffffff', number: '05' },
  { name: 'Falcon #17', body: '#f4f4f4', stripe: '#d71920', number: '17' },
  { name: 'M3 #2', body: '#ffffff', stripe: '#1c69d4', number: '2' },
  { name: 'Commodore #015', body: '#111111', stripe: '#ffd200', number: '015' },
  { name: 'Falcon #35', body: '#0b2a6b', stripe: '#ffd200', number: '35' },
  { name: 'Sierra #6', body: '#2e8b57', stripe: '#ffffff', number: '6' }
];

function numberTex(num, bg = '#ffffff', fg = '#111111') {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = bg;
  g.beginPath();
  g.arc(32, 32, 30, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = fg;
  g.font = 'bold 30px Arial Black, Arial';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(num, 32, 34);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Build a car mesh. Local forward is +z, origin at ground under the car's centre. */
export function makeCarMesh(livery) {
  const car = new THREE.Group();
  const body = new THREE.MeshStandardMaterial({ color: livery.body, roughness: 0.35, metalness: 0.3 });
  const stripe = new THREE.MeshStandardMaterial({ color: livery.stripe, roughness: 0.4, metalness: 0.2 });
  const dark = new THREE.MeshStandardMaterial({ color: '#15181c', roughness: 0.3, metalness: 0.5 });
  const glass = new THREE.MeshStandardMaterial({ color: '#1e2a33', roughness: 0.1, metalness: 0.8 });
  const tyre = new THREE.MeshStandardMaterial({ color: '#121212', roughness: 0.9 });
  const rim = new THREE.MeshStandardMaterial({ color: '#c9c9c9', roughness: 0.3, metalness: 0.8 });
  const light = new THREE.MeshStandardMaterial({ color: '#fff7d6', emissive: '#555040' });
  const tail = new THREE.MeshStandardMaterial({ color: '#7a0000', emissive: '#300000' });

  const add = (geo, mat, x, y, z) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    car.add(m);
    return m;
  };
  // lower body
  add(new THREE.BoxGeometry(1.86, 0.62, 4.7), body, 0, 0.58, 0);
  // bonnet slope + boot
  const bonnet = add(new THREE.BoxGeometry(1.8, 0.2, 1.5), body, 0, 0.92, 1.45);
  bonnet.rotation.x = 0.06;
  add(new THREE.BoxGeometry(1.8, 0.22, 1.0), body, 0, 0.95, -1.75);
  // cabin
  add(new THREE.BoxGeometry(1.58, 0.55, 2.1), body, 0, 1.15, -0.25);
  const ws = add(new THREE.BoxGeometry(1.5, 0.5, 0.06), glass, 0, 1.13, 0.86);
  ws.rotation.x = -0.75;
  const rw = add(new THREE.BoxGeometry(1.5, 0.48, 0.06), glass, 0, 1.13, -1.36);
  rw.rotation.x = 0.8;
  add(new THREE.BoxGeometry(1.6, 0.36, 1.5), glass, 0, 1.12, -0.25).scale.set(1.001, 1, 1);
  add(new THREE.BoxGeometry(1.62, 0.12, 2.0), body, 0, 1.38, -0.25); // roof
  // stripes
  add(new THREE.BoxGeometry(0.42, 0.02, 4.72), stripe, 0, 1.06, 0).scale.set(1, 1, 0.995);
  add(new THREE.BoxGeometry(1.88, 0.16, 4.72), stripe, 0, 0.62, 0);
  // front splitter + rear wing
  add(new THREE.BoxGeometry(1.9, 0.08, 0.4), dark, 0, 0.3, 2.35);
  add(new THREE.BoxGeometry(1.75, 0.06, 0.38), dark, 0, 1.36, -2.1);
  add(new THREE.BoxGeometry(0.06, 0.3, 0.3), dark, -0.75, 1.2, -2.1);
  add(new THREE.BoxGeometry(0.06, 0.3, 0.3), dark, 0.75, 1.2, -2.1);
  // lights
  add(new THREE.BoxGeometry(0.5, 0.15, 0.04), light, -0.6, 0.8, 2.36);
  add(new THREE.BoxGeometry(0.5, 0.15, 0.04), light, 0.6, 0.8, 2.36);
  add(new THREE.BoxGeometry(0.55, 0.14, 0.04), tail, -0.6, 0.82, -2.36);
  add(new THREE.BoxGeometry(0.55, 0.14, 0.04), tail, 0.6, 0.82, -2.36);
  // door numbers
  const numMat = new THREE.MeshBasicMaterial({ map: numberTex(livery.number), transparent: true });
  const nL = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.7), numMat);
  nL.position.set(0.94, 0.72, -0.15);
  nL.rotation.y = Math.PI / 2;
  car.add(nL);
  const nR = nL.clone();
  nR.position.x = -0.94;
  nR.rotation.y = -Math.PI / 2;
  car.add(nR);
  const nT = nL.clone();
  nT.position.set(0, 1.445, -0.25);
  nT.rotation.set(-Math.PI / 2, 0, Math.PI);
  car.add(nT);

  // wheels
  const wheelG = new THREE.CylinderGeometry(0.34, 0.34, 0.26, 16);
  wheelG.rotateZ(Math.PI / 2);
  const rimG = new THREE.CylinderGeometry(0.2, 0.2, 0.27, 10);
  rimG.rotateZ(Math.PI / 2);
  const wheels = [];
  for (const [x, z, front] of [
    [-0.82, 1.42, true],
    [0.82, 1.42, true],
    [-0.82, -1.38, false],
    [0.82, -1.38, false]
  ]) {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.34, z);
    const w = new THREE.Mesh(wheelG, tyre);
    w.castShadow = true;
    const r = new THREE.Mesh(rimG, rim);
    w.add(r);
    pivot.add(w);
    car.add(pivot);
    wheels.push({ pivot, wheel: w, front });
  }
  car.userData.wheels = wheels;
  return car;
}

/** Spin/steer the wheel meshes. */
export function animateWheels(mesh, speed, steer, dt) {
  for (const w of mesh.userData.wheels) {
    w.wheel.rotation.x += (speed / 0.34) * dt;
    if (w.front) w.pivot.rotation.y = -steer;
  }
}

// ---------------------------------------------------------------------------
// Arcade physics. Heading h: forward = (sin h, cos h) in x/z.
// ---------------------------------------------------------------------------
const WHEELBASE = 2.75;
const MAX_SPEED = 66; // m/s ≈ 238 km/h
const ENGINE = 15; // m/s² at low speed
const BRAKE = 24;
const MAX_LAT = 15.5; // m/s² cornering limit (~1.6 g on slicks)
const HALF_W = 0.95;

export class PlayerCar {
  constructor() {
    this.x = 0;
    this.z = 0;
    this.h = 0;
    this.vx = 0;
    this.vz = 0;
    this.steer = 0;
    this.idx = 0;
    this.dist = 0; // continuous distance along track (for laps)
    this.speed = 0;
    this.lastHit = 0; // impact strength, for camera shake / sound
  }

  place(x, z, h) {
    this.x = x;
    this.z = z;
    this.h = h;
    this.vx = this.vz = 0;
    this.steer = 0;
    this.idx = nearestGlobal(x, z);
  }

  /** Put the car back on the racing line at its current track position. */
  resetToTrack() {
    const p = samples[this.idx];
    const t = tangents[this.idx];
    this.x = p.x;
    this.z = p.z;
    this.h = Math.atan2(t.x, t.z);
    this.vx = this.vz = 0;
  }

  update(dt, input) {
    const fx = Math.sin(this.h);
    const fz = Math.cos(this.h);
    const rx = -fz; // right vector
    const rz = fx;
    let vf = this.vx * fx + this.vz * fz;
    let vl = this.vx * rx + this.vz * rz;

    // steering — less lock at speed
    const lock = 0.6 / (1 + Math.abs(vf) / 22);
    const target = input.steer * lock;
    this.steer += (target - this.steer) * Math.min(1, dt * 10);

    // engine / brakes
    if (input.throttle > 0) vf += ENGINE * input.throttle * (1 - Math.max(0, vf) / MAX_SPEED) * dt;
    if (input.brake > 0) {
      if (vf > 0.5) vf -= BRAKE * input.brake * dt;
      else vf = Math.max(-12, vf - 7 * input.brake * dt); // reverse
    }
    // drag + rolling resistance
    vf -= vf * Math.abs(vf) * 0.00045 * dt * 60;
    if (input.throttle === 0 && input.brake === 0) vf -= Math.sign(vf) * Math.min(Math.abs(vf), 1.6 * dt);

    // yaw with understeer limit
    let yaw = (vf / WHEELBASE) * Math.tan(this.steer);
    const latLimit = (input.handbrake ? MAX_LAT * 1.4 : MAX_LAT) / Math.max(1, Math.abs(vf));
    yaw = Math.max(-latLimit, Math.min(latLimit, yaw));
    this.h -= yaw * dt; // + steer = turn right = heading decreases

    // lateral grip (handbrake lets the rear step out)
    const grip = input.handbrake ? 1.8 : 9;
    vl *= Math.exp(-grip * dt);
    if (input.handbrake) vf -= Math.sign(vf) * Math.min(Math.abs(vf), 6 * dt);

    const nfx = Math.sin(this.h);
    const nfz = Math.cos(this.h);
    this.vx = nfx * vf + -nfz * vl;
    this.vz = nfz * vf + nfx * vl;

    this.x += this.vx * dt;
    this.z += this.vz * dt;

    // track progress
    const prev = this.idx;
    this.idx = nearestLocal(this.x, this.z, this.idx, 40);
    let di = this.idx - prev;
    if (di > SAMPLES / 2) di -= SAMPLES;
    if (di < -SAMPLES / 2) di += SAMPLES;
    this.dist += di * ds;

    // concrete walls
    this.lastHit = 0;
    const lat = lateral(this.x, this.z, this.idx);
    const lim = TRACK_WIDTH / 2 + 0.4 - HALF_W;
    if (Math.abs(lat) > lim) {
      const s = Math.sign(lat);
      const n = normals[this.idx];
      const push = (Math.abs(lat) - lim) * s;
      this.x -= n.x * push;
      this.z -= n.z * push;
      const vn = this.vx * n.x + this.vz * n.z;
      if (vn * s > 0) {
        this.lastHit = Math.abs(vn);
        this.vx -= n.x * vn * 1.35;
        this.vz -= n.z * vn * 1.35;
        const scrub = Math.max(0.55, 1 - Math.abs(vn) * 0.03);
        this.vx *= scrub;
        this.vz *= scrub;
      }
      // scraping along the wall
      this.vx *= 1 - 0.6 * dt;
      this.vz *= 1 - 0.6 * dt;
    }

    this.speed = this.vx * Math.sin(this.h) + this.vz * Math.cos(this.h);
  }
}
