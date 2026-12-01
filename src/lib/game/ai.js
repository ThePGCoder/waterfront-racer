// src/lib/game/ai.js  [codebase: waterfront-racer]
// Rail-following AI: each car drives a distance along the spline with a
// speed profile built from track curvature, plus a lateral racing line.
import * as THREE from 'three';
import { SAMPLES, curvature, ds, length, pointAt, headingAt, TRACK_WIDTH } from './track.js';

const A_LAT = 14.5; // AI cornering grip (m/s²) — a bit under the player's
const A_BRAKE = 14;
const A_ACC = 8;
const V_MAX = 63;

// --- speed profile ---------------------------------------------------------
export const speedProfile = new Float32Array(SAMPLES);
for (let i = 0; i < SAMPLES; i++) {
  const k = Math.abs(curvature[i]);
  speedProfile[i] = Math.min(V_MAX, k > 1e-5 ? Math.sqrt(A_LAT / k) : V_MAX);
}
for (let pass = 0; pass < 2; pass++) {
  // braking: look backwards from each corner
  for (let n = SAMPLES * 2; n > 0; n--) {
    const i = n % SAMPLES;
    const j = (i + 1) % SAMPLES;
    speedProfile[i] = Math.min(speedProfile[i], Math.sqrt(speedProfile[j] ** 2 + 2 * A_BRAKE * ds));
  }
  // acceleration out of corners
  for (let n = 0; n < SAMPLES * 2; n++) {
    const i = n % SAMPLES;
    const j = (i + 1) % SAMPLES;
    speedProfile[j] = Math.min(speedProfile[j], Math.sqrt(speedProfile[i] ** 2 + 2 * A_ACC * ds));
  }
}

// --- racing line: hug the inside of corners, smoothed ----------------------
export const racingLine = new Float32Array(SAMPLES);
{
  const raw = new Float32Array(SAMPLES);
  const maxOff = TRACK_WIDTH / 2 - 1.6;
  for (let i = 0; i < SAMPLES; i++) raw[i] = Math.max(-maxOff, Math.min(maxOff, curvature[i] * 260));
  const R = 45;
  for (let i = 0; i < SAMPLES; i++) {
    let s = 0;
    for (let k = -R; k <= R; k++) s += raw[(i + k + SAMPLES) % SAMPLES];
    racingLine[i] = s / (2 * R + 1);
  }
}

const sampleAt = (d) => Math.floor((((d % length) + length) % length) / ds) % SAMPLES;

export class AICar {
  constructor({ dist, off, skill }) {
    this.dist = dist;
    this.off = off;
    this.extraOff = off; // starts on its grid slot, drifts to the racing line
    this.skill = skill;
    this.v = 0;
    this.x = 0;
    this.z = 0;
    this.h = 0;
    this.steer = 0;
    this.blocked = 0;
    this._p = new THREE.Vector3();
  }

  /** others: [{dist, off}] of every other car (player included). */
  update(dt, racing, others) {
    const i = sampleAt(this.dist);
    // look ahead for the slowest point we must respect
    let target = speedProfile[i];
    for (let k = 1; k < 60; k += 6) target = Math.min(target, speedProfile[(i + k) % SAMPLES] + k * 0.25);
    target *= this.skill;
    if (!racing) target = 0;

    // simple traffic handling: someone just ahead in our lane?
    let wantOff = racingLine[(i + 25) % SAMPLES];
    for (const o of others) {
      let gap = o.dist - this.dist;
      if (gap < -length / 2) gap += length;
      if (gap > length / 2) gap -= length;
      if (gap > 0 && gap < 18 && Math.abs(o.off - this.off) < 2.6) {
        // try to go around on the other side, otherwise follow
        const side = o.off > 0 ? -1 : 1;
        wantOff = o.off + side * 3.4;
        if (gap < 7) target = Math.min(target, (o.v ?? target) * 0.97);
      }
    }
    const lim = TRACK_WIDTH / 2 - 1.4;
    wantOff = Math.max(-lim, Math.min(lim, wantOff));

    const acc = target > this.v ? A_ACC * (1 - this.v / 70) * 1.25 : -A_BRAKE * 1.2;
    this.v = Math.max(0, this.v + acc * dt);
    if (this.v > target && acc < 0) this.v = Math.max(this.v, target);

    const prevOff = this.off;
    this.off += (wantOff - this.off) * Math.min(1, dt * 2);
    this.dist += this.v * dt;

    pointAt(this.dist, this.off, this._p);
    this.x = this._p.x;
    this.z = this._p.z;
    // heading follows the tangent, tilted by sideways motion
    const sideVel = (this.off - prevOff) / Math.max(dt, 1e-4);
    this.h = headingAt(this.dist) - Math.atan2(sideVel, Math.max(this.v, 1));
    this.steer = Math.max(-0.4, Math.min(0.4, curvature[i] * 3 + sideVel * 0.05));
  }
}
