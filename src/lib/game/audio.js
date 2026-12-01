// src/lib/game/audio.js  [codebase: waterfront-racer]
// Synthesised engine sounds per car (Web Audio, no samples):
//   m3      — S14 2.3 L four, rev-happy, raspy induction, crackles on lift
//   skyline — RB26 twin-turbo straight six, smooth howl, turbo whistle + blow-off flutter
//   sierra  — YB 2.0 L turbo four, lumpy and loud, big whistle, anti-lag bangs
// Plus tyre squeal, wall scrape, impacts, and positional AI engines.

export const ENGINE_PROFILES = {
  m3: {
    cyl: 4, idle: 1100, redline: 8800, gears: [17, 27, 38, 50, 64],
    mix: { saw: 0.55, sub: 0.35, hi: 0.3 }, drive: 3.2, bright: 1.25, noise: 0.22,
    turbo: null, pops: 0.35
  },
  skyline: {
    cyl: 6, idle: 1000, redline: 8000, gears: [19, 30, 42, 55, 72],
    mix: { saw: 0.5, sub: 0.15, hi: 0.4 }, drive: 1.8, bright: 1.0, noise: 0.12,
    turbo: { lo: 2400, hi: 5600, level: 0.035, bov: 'flutter' }, pops: 0.1
  },
  sierra: {
    cyl: 4, idle: 1200, redline: 7500, gears: [18, 29, 41, 54, 72],
    mix: { saw: 0.6, sub: 0.5, hi: 0.15 }, drive: 4.2, bright: 0.85, noise: 0.28,
    turbo: { lo: 1700, hi: 4200, level: 0.055, bov: 'pssh' }, pops: 1.0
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
    this.lp.Q.value = 2.5;
    // a resonant body/exhaust peak
    this.body = ac.createBiquadFilter();
    this.body.type = 'peaking';
    this.body.gain.value = 6;
    this.body.Q.value = 1.4;
    mix.connect(shaper).connect(this.lp).connect(this.body).connect(out);

    const osc = (type, level) => {
      const o = ac.createOscillator();
      o.type = type;
      const g = ac.createGain();
      g.gain.value = level;
      o.connect(g).connect(mix);
      o.start();
      return o;
    };
    this.oSaw = osc('sawtooth', this.p.mix.saw);
    this.oSub = osc('square', this.p.mix.sub);
    this.oHi = osc('triangle', this.p.mix.hi);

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
  update(dt, speed, throttle, boost, level, pan = 0) {
    const p = this.p;
    const t = this.ac.currentTime;
    const v = Math.abs(speed);

    // gearbox
    if (this.shiftCut > 0) this.shiftCut -= dt;
    const top = p.gears[this.gear - 1];
    let target;
    if (v < 3) target = p.idle + throttle * p.redline * 0.55;
    else target = Math.max(p.idle, (p.redline * v) / top);
    if (target > p.redline * 0.97 && this.gear < p.gears.length) {
      this.gear++;
      this.shiftCut = 0.13;
    } else if (this.gear > 1 && v < p.gears[this.gear - 2] * 0.62) {
      this.gear--;
      this.shiftCut = 0.08;
    }
    if (v >= 3) target = Math.max(p.idle, (p.redline * v) / p.gears[this.gear - 1]);
    this.rpm += (Math.min(target, p.redline * 1.02) - this.rpm) * Math.min(1, dt * (target > this.rpm ? 9 : 6));
    const r = this.rpm / p.redline;

    const fire = (this.rpm / 60) * (p.cyl / 2);
    this.oSaw.frequency.setTargetAtTime(fire, t, 0.015);
    this.oSub.frequency.setTargetAtTime(fire * 0.5, t, 0.015);
    this.oHi.frequency.setTargetAtTime(fire * (p.cyl === 6 ? 1.5 : 2), t, 0.015);
    this.nBand.frequency.setTargetAtTime(fire * 3, t, 0.03);
    this.nGain.gain.setTargetAtTime(p.noise * (0.3 + throttle), t, 0.05);
    const load = this.shiftCut > 0 ? 0.25 : 0.4 + 0.6 * throttle;
    this.lp.frequency.setTargetAtTime((500 + r * 3800 * (0.45 + 0.55 * throttle)) * p.bright, t, 0.04);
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
      this.oSaw.stop();
      this.oSub.stop();
      this.oHi.stop();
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
    sqF.frequency.value = 1100;
    sqF.Q.value = 6;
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
    this.master.gain.setTargetAtTime(m ? 0 : 0.55, this.ac.currentTime, 0.05);
  }

  resume() {
    if (this.ac.state === 'suspended') this.ac.resume();
  }

  update(dt, { player, ais, listener }) {
    const t = this.ac.currentTime;
    this.player.update(dt, player.speed, player.throttle, player.boost, 0.5);
    const sq = Math.max(0, Math.min(1, (player.slip - 2.5) / 7));
    this.squeal.gain.setTargetAtTime(sq * 0.12, t, 0.05);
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
