// src/lib/game/audio.js  [codebase: waterfront-racer]
// Synthesised engine sounds per car (Web Audio, no samples):
//   m3      — S14 2.3 L four, rev-happy, raspy induction, crackles on lift
//   skyline (Kanto Thunder R) — twin-turbo straight six, smooth howl, turbo whistle + blow-off flutter
//   sierra (Dagenham Cyclone) — 2.0 L turbo four, lumpy and loud, big whistle, anti-lag bangs
// Plus tyre squeal, wall scrape, impacts, and positional AI engines.

// Each engine is one clean additive tone: `orders` gives the strength of each engine order in
// half-orders of crank speed (index 1 = ½ order rumble, 2 = 1st order, … the firing frequency is
// cyl/2 orders). Shaped per engine, then lightly saturated — no buzzy saw/square stacks.
export const ENGINE_PROFILES = {
  m3: {
    cyl: 4, idle: 1100, redline: 8800, gears: [17, 27, 38, 50, 64],
    // four: strong 2nd order (firing), crisp upper orders for the rasp
    orders: { 1: 0.12, 2: 0.18, 4: 1, 6: 0.22, 8: 0.5, 10: 0.12, 12: 0.26, 16: 0.12, 20: 0.06 },
    drive: 1.35, bright: 1.2, noise: 0.06, turbo: null, pops: 0.25
  },
  skyline: {
    cyl: 6, idle: 1000, redline: 8000, gears: [19, 30, 42, 55, 72],
    // straight six: 3rd order firing, smooth, a silky 6th and 9th
    orders: { 2: 0.08, 6: 1, 9: 0.18, 12: 0.45, 18: 0.2, 24: 0.08 },
    drive: 1.15, bright: 1.0, noise: 0.04,
    turbo: { lo: 2400, hi: 5600, level: 0.03, bov: 'flutter' }, pops: 0.08
  },
  sierra: {
    cyl: 4, idle: 1200, redline: 7500, gears: [18, 29, 41, 54, 72],
    // turbo four: deeper, more ½ and 1st order lump, fewer highs (the turbo damps the exhaust)
    orders: { 1: 0.22, 2: 0.3, 3: 0.1, 4: 1, 6: 0.3, 8: 0.35, 12: 0.12, 16: 0.05 },
    drive: 1.6, bright: 0.85, noise: 0.08,
    turbo: { lo: 1700, hi: 4200, level: 0.045, bov: 'pssh' }, pops: 0.7
  }
};

function noiseBuffer(ac, seconds = 2) {
  const b = ac.createBuffer(1, ac.sampleRate * seconds, ac.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

function shaperCurve(k) {
  const n = 1024;
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    c[i] = Math.tanh(k * x) / Math.tanh(k);
  }
  return c;
}

class EngineVoice {
  constructor(ac, noise, profileId, dest) {
    this.ac = ac;
    this.noise = noise;
    this.p = ENGINE_PROFILES[profileId];
    this.gear = 1;
    this.rpm = this.p.idle;
    this.shiftCut = 0;
    this.boost = 0;
    this.prevThrottle = 0;
    this.popUntil = 0;
    this.nextPop = 0;

    const out = (this.out = ac.createGain());
    out.gain.value = 0;
    this.pan = ac.createStereoPanner();
    out.connect(this.pan).connect(dest);

    const mix = ac.createGain();
    const shaper = ac.createWaveShaper();
    shaper.curve = shaperCurve(this.p.drive);
    shaper.oversample = '2x';
    this.lp = ac.createBiquadFilter();
    this.lp.type = 'lowpass';
    this.lp.Q.value = 0.75; // gentle roll-off, no whistling resonance
    // a resonant body/exhaust peak
    this.body = ac.createBiquadFilter();
    this.body.type = 'peaking';
    this.body.gain.value = 3;
    this.body.Q.value = 0.9;
    mix.connect(shaper).connect(this.lp).connect(this.body).connect(out);

    // one periodic wave holding the engine's order spectrum; two voices a few cents apart
    // (left and right banks of the exhaust) give it body without any harshness
    const N = 32;
    const real = new Float32Array(N);
    const imag = new Float32Array(N);
    for (const [k, a] of Object.entries(this.p.orders)) if (k < N) imag[k] = a;
    const wave = ac.createPeriodicWave(real, imag);
    const osc = (detune, level) => {
      const o = ac.createOscillator();
      o.setPeriodicWave(wave);
      o.detune.value = detune;
      const g = ac.createGain();
      g.gain.value = level;
      o.connect(g).connect(mix);
      o.start();
      return o;
    };
    this.voices = [osc(-4, 0.5), osc(5, 0.42)];

    // exhaust / induction noise, follows firing frequency
    const n = ac.createBufferSource();
    n.buffer = noise;
    n.loop = true;
    this.nBand = ac.createBiquadFilter();
    this.nBand.type = 'bandpass';
    this.nBand.Q.value = 1.2;
    this.nGain = ac.createGain();
    this.nGain.gain.value = 0;
    n.connect(this.nBand).connect(this.nGain).connect(mix);
    n.start();

    if (this.p.turbo) {
      this.tOsc = ac.createOscillator();
      this.tOsc.type = 'sine';
      this.tGain = ac.createGain();
      this.tGain.gain.value = 0;
      this.tOsc.connect(this.tGain).connect(out);
      this.tOsc.start();
    }
  }

  /** speed m/s, throttle 0..1, boost 0..1 (turbo spool), level 0..1, pan -1..1 */
  update(dt, speed, throttle, boost, level, pan = 0, wheelspin = 0, burnout = false) {
    const p = this.p;
    const t = this.ac.currentTime;
    const v = Math.abs(speed);

    // gearbox
    if (this.shiftCut > 0) this.shiftCut -= dt;
    const top = p.gears[this.gear - 1];
    let target;
    if (v < 3) target = p.idle + throttle * p.redline * 0.55;
    else target = Math.max(p.idle, (p.redline * v) / top);
    if (burnout) {
      this.gear = 1;
    } else if (target > p.redline * 0.97 && this.gear < p.gears.length) {
      this.gear++;
      this.shiftCut = 0.13;
    } else if (this.gear > 1 && v < p.gears[this.gear - 2] * 0.62) {
      this.gear--;
      this.shiftCut = 0.08;
    }
    if (v >= 3) target = Math.max(p.idle, (p.redline * v) / p.gears[this.gear - 1]);
    if (wheelspin > 0) target = Math.max(target, p.redline * Math.min(1.02, 0.56 + wheelspin / 55) * throttle);
    this.rpm += (Math.min(target, p.redline * 1.02) - this.rpm) * Math.min(1, dt * (target > this.rpm ? 9 : 6));
    const r = this.rpm / p.redline;

    const fire = (this.rpm / 60) * (p.cyl / 2);
    const half = this.rpm / 60 / 2; // the wave's fundamental is ½ order of crank speed
    for (const o of this.voices) o.frequency.setTargetAtTime(half, t, 0.02);
    this.nBand.frequency.setTargetAtTime(fire * 3, t, 0.03);
    this.nGain.gain.setTargetAtTime(p.noise * (0.3 + throttle), t, 0.05);
    const load = this.shiftCut > 0 ? 0.25 : 0.4 + 0.6 * throttle;
    this.lp.frequency.setTargetAtTime((700 + r * 4200 * (0.5 + 0.5 * throttle)) * p.bright, t, 0.05);
    this.body.frequency.setTargetAtTime(180 + r * 420, t, 0.05);
    this.out.gain.setTargetAtTime(level * (0.55 + 0.45 * r) * load, t, 0.03);
    this.pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), t, 0.05);

    // turbo whistle + blow-off
    if (p.turbo) {
      this.boost = boost;
      this.tOsc.frequency.setTargetAtTime(p.turbo.lo + (p.turbo.hi - p.turbo.lo) * boost * r, t, 0.08);
      this.tGain.gain.setTargetAtTime(level * p.turbo.level * boost * (0.3 + r), t, 0.06);
      if (this.prevThrottle > 0.5 && throttle < 0.2 && boost > 0.45) this.blowOff(level);
    }
    // overrun crackle / anti-lag bangs
    if (this.prevThrottle > 0.5 && throttle < 0.2 && r > 0.45 && p.pops > 0) this.popUntil = t + 0.4 + p.pops * 0.6;
    if (t < this.popUntil && t > this.nextPop) {
      this.pop(level * p.pops);
      this.nextPop = t + 0.04 + Math.random() * (0.18 - p.pops * 0.08);
    }
    this.prevThrottle = throttle;
  }

  _burst(level, dur, setup) {
    const ac = this.ac;
    const src = ac.createBufferSource();
    src.buffer = this.noise;
    const g = ac.createGain();
    const t = ac.currentTime;
    g.gain.setValueAtTime(level, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const chainEnd = setup(src, g, t);
    chainEnd.connect(this.out);
    src.start(t, Math.random(), dur + 0.05);
  }

  blowOff(level) {
    const flutter = this.p.turbo.bov === 'flutter';
    this._burst(level * (flutter ? 0.5 : 0.7), flutter ? 0.45 : 0.32, (src, g, t) => {
      const f = this.ac.createBiquadFilter();
      f.type = flutter ? 'bandpass' : 'highpass';
      f.frequency.value = flutter ? 1300 : 2600;
      src.connect(f).connect(g);
      if (flutter) {
        // "stu-tu-tu" compressor surge: chop the burst with an LFO
        const lfo = this.ac.createOscillator();
        lfo.type = 'square';
        lfo.frequency.value = 24;
        const depth = this.ac.createGain();
        depth.gain.value = 0.5;
        const chop = this.ac.createGain();
        chop.gain.value = 0.5;
        lfo.connect(depth).connect(chop.gain);
        lfo.start(t);
        lfo.stop(t + 0.5);
        g.connect(chop);
        return chop;
      }
      return g;
    });
  }

  pop(level) {
    this._burst(level * (0.6 + Math.random() * 0.6), 0.05 + Math.random() * 0.05, (src, g) => {
      const f = this.ac.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 500 + Math.random() * 900;
      src.connect(f).connect(g);
      return g;
    });
  }

  dispose() {
    try {
      this.voices.forEach((o) => o.stop());
      this.tOsc?.stop();
    } catch {}
    this.out.disconnect();
  }
}

export class AudioEngine {
  constructor(playerModel, aiModels) {
    const ac = (this.ac = new AudioContext());
    this.noise = noiseBuffer(ac);
    this.master = ac.createGain();
    this.master.gain.value = 0.55;
    const comp = ac.createDynamicsCompressor();
    this.master.connect(comp).connect(ac.destination);

    this.player = new EngineVoice(ac, this.noise, playerModel, this.master);
    this.ais = aiModels.map((m) => new EngineVoice(ac, this.noise, m, this.master));

    // tyre squeal
    const sq = ac.createBufferSource();
    sq.buffer = this.noise;
    sq.loop = true;
    const sqF = ac.createBiquadFilter();
    sqF.type = 'bandpass';
    sqF.frequency.value = 1150;
    sqF.Q.value = 14; // narrow: a tonal squeal rather than hiss
    this.squeal = ac.createGain();
    this.squeal.gain.value = 0;
    sq.connect(sqF).connect(this.squeal).connect(this.master);
    sq.start();
    // wall scrape
    const sc = ac.createBufferSource();
    sc.buffer = this.noise;
    sc.loop = true;
    const scF = ac.createBiquadFilter();
    scF.type = 'bandpass';
    scF.frequency.value = 2400;
    scF.Q.value = 0.8;
    this.scrape = ac.createGain();
    this.scrape.gain.value = 0;
    sc.connect(scF).connect(this.scrape).connect(this.master);
    sc.start();
  }

  get gear() {
    return this.player.gear;
  }
  get rpm() {
    return this.player.rpm;
  }
  get redline() {
    return this.player.p.redline;
  }

  setMuted(m) {
    this.muted = m;
    this.master.gain.setTargetAtTime(m ? 0 : 0.55 * (this.volume ?? 1), this.ac.currentTime, 0.05);
  }

  /** overall level 0..1 (e.g. fade right down after the flag), eased over `secs` */
  setVolume(v, secs = 1) {
    this.volume = v;
    if (!this.muted) this.master.gain.setTargetAtTime(0.55 * v, this.ac.currentTime, secs / 3);
  }

  resume() {
    if (this.ac.state === 'suspended') this.ac.resume();
  }

  update(dt, { player, ais, listener }) {
    const t = this.ac.currentTime;
    this.player.update(dt, player.speed, player.throttle, player.boost, 0.5, 0, player.wheelspin ?? 0, player.burnout ?? false);
    const sq = Math.max(0, Math.min(1, Math.max((player.slip - 1.6) / 6, (player.wheelspin ?? 0) / 14)));
    this.squeal.gain.setTargetAtTime(sq * 0.16, t, 0.06);
    this.scrape.gain.setTargetAtTime(player.scraping ? Math.min(0.15, Math.abs(player.speed) * 0.005) : 0, t, 0.04);
    if (player.hit > 3) this.impact(Math.min(1, player.hit / 20));

    // AI engines, positioned relative to the listener
    const fx = Math.sin(listener.h);
    const fz = Math.cos(listener.h);
    ais.forEach((a, k) => {
      const dx = a.x - listener.x;
      const dz = a.z - listener.z;
      const d = Math.hypot(dx, dz);
      const level = 0.45 / (1 + (d / 14) ** 2);
      const side = (dx * -fz + dz * fx) / Math.max(d, 1); // + = right of the player
      this.ais[k].update(dt, a.v, a.throttle, a.boost ?? a.throttle, level, side);
    });
  }

  impact(strength) {
    const ac = this.ac;
    const src = ac.createBufferSource();
    src.buffer = this.noise;
    const f = ac.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 260;
    const g = ac.createGain();
    const t = ac.currentTime;
    g.gain.setValueAtTime(0.9 * strength, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random(), 0.4);
  }

  close() {
    this.player.dispose();
    this.ais.forEach((v) => v.dispose());
    this.ac.close();
  }
}
