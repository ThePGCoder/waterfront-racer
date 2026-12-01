// src/lib/game/ai.js  [codebase: waterfront-racer]
// Rail-following AI: each car drives a distance along the spline with a
// speed profile from track curvature (per car model), plus a racing line.
import * as THREE from 'three';
import { SAMPLES, TRACK_WIDTH } from './track.js';
import { MODELS } from './car.js';

const cache = new WeakMap();

/** Speed profile + racing line for a track/model pair (memoised). */
function planFor(T, modelId) {
  let perTrack = cache.get(T);
  if (!perTrack) cache.set(T, (perTrack = {}));
  if (perTrack[modelId]) return perTrack[modelId];
  const m = MODELS[modelId];
  const aLat = m.maxLat * 0.86;
  const aBrake = m.brake * 0.6;
  const aAcc = m.accel * 0.55;
  const vMax = m.vmax * 0.95;
  const v = new Float32Array(SAMPLES);
  for (let i = 0; i < SAMPLES; i++) {
    const k = Math.abs(T.curvature[i]);
    v[i] = Math.min(vMax, k > 1e-5 ? Math.sqrt(aLat / k) : vMax);
  }
  for (let pass = 0; pass < 2; pass++) {
    for (let n = SAMPLES * 2; n > 0; n--) {
      const i = n % SAMPLES;
      v[i] = Math.min(v[i], Math.sqrt(v[(i + 1) % SAMPLES] ** 2 + 2 * aBrake * T.ds));
    }
    for (let n = 0; n < SAMPLES * 2; n++) {
      const i = n % SAMPLES;
      const j = (i + 1) % SAMPLES;
      v[j] = Math.min(v[j], Math.sqrt(v[i] ** 2 + 2 * aAcc * T.ds));
    }
  }
  if (!perTrack.line) {
    const raw = new Float32Array(SAMPLES);
    const maxOff = TRACK_WIDTH / 2 - 1.6;
    for (let i = 0; i < SAMPLES; i++) raw[i] = Math.max(-maxOff, Math.min(maxOff, T.curvature[i] * 260));
    const line = new Float32Array(SAMPLES);
    const R = 45;
    for (let i = 0; i < SAMPLES; i++) {
      let s = 0;
      for (let k = -R; k <= R; k++) s += raw[(i + k + SAMPLES) % SAMPLES];
      line[i] = s / (2 * R + 1);
    }
    perTrack.line = line;
  }
  perTrack[modelId] = { speed: v, line: perTrack.line, accel: aAcc, brake: aBrake * 1.6 };
  return perTrack[modelId];
}

export class AICar {
  constructor(T, { dist, off, skill, model }) {
    this.T = T;
    this.model = model;
    this.plan = planFor(T, model);
    this.dist = dist;
    this.off = off;
    this.skill = skill;
    this.v = 0;
    this.x = this.z = this.h = 0;
    this.steer = 0;
    this.throttle = 0;
    this._p = new THREE.Vector3();
  }

  update(dt, racing, others) {
    const T = this.T;
    const P = this.plan;
    const i = T.sampleAt(this.dist);
    let target = P.speed[i];
    for (let k = 1; k < 60; k += 6) target = Math.min(target, P.speed[(i + k) % SAMPLES] + k * 0.25);
    target *= this.skill;
    if (!racing) target = 0;

    let wantOff = P.line[(i + 25) % SAMPLES];
    for (const o of others) {
      let gap = o.dist - this.dist;
      if (gap < -T.length / 2) gap += T.length;
      if (gap > T.length / 2) gap -= T.length;
      if (gap > 0 && gap < 18 && Math.abs(o.off - this.off) < 2.6) {
        const side = o.off > 0 ? -1 : 1;
        wantOff = o.off + side * 3.4;
        if (gap < 7) target = Math.min(target, (o.v ?? target) * 0.97);
      }
    }
    const lim = TRACK_WIDTH / 2 - 1.4;
    wantOff = Math.max(-lim, Math.min(lim, wantOff));

    const prevV = this.v;
    if (target > this.v) this.v = Math.min(target, this.v + P.accel * 1.25 * (1 - this.v / 75) * dt);
    else this.v = Math.max(target, this.v - P.brake * dt);
    this.v = Math.max(0, this.v);
    this.throttle = this.v > prevV + 0.001 ? 1 : 0;

    const prevOff = this.off;
    this.off += (wantOff - this.off) * Math.min(1, dt * 2);
    this.dist += this.v * dt;

    T.pointAt(this.dist, this.off, this._p);
    this.x = this._p.x;
    this.z = this._p.z;
    const sideVel = (this.off - prevOff) / Math.max(dt, 1e-4);
    this.h = T.headingAt(this.dist) - Math.atan2(sideVel, Math.max(this.v, 1));
    this.steer = Math.max(-0.4, Math.min(0.4, T.curvature[i] * 3 + sideVel * 0.05));
  }
}
