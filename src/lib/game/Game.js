// src/lib/game/Game.js  [codebase: waterfront-racer]
// Owns the renderer, the loop, cameras, input, race state and engine audio.
import * as THREE from 'three';
import { buildScenery } from './scenery.js';
import { makeCarMesh, animateWheels, PlayerCar, CAR_LIVERIES } from './car.js';
import { AICar } from './ai.js';
import { length, pointAt, headingAt, samples, SAMPLES, CORNERS, lateral } from './track.js';

export const LAPS = 3;
const GRID_SLOT = (k) => ({ dist: -10 - k * 8, off: k % 2 ? 3 : -3 });
const PLAYER_SLOT = 4; // start mid-grid

export class Game {
  constructor(canvas, onHud) {
    this.canvas = canvas;
    this.onHud = onHud;
    this.keys = new Set();
    this.camMode = 0;
    this.muted = false;
    this.idle = true; // sitting on the grid until startRace()

    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true }));
    r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;

    const scene = (this.scene = new THREE.Scene());
    scene.background = new THREE.Color('#a9c4d6');
    scene.fog = new THREE.Fog('#b4c9d6', 350, 2800);

    this.camera = new THREE.PerspectiveCamera(62, 1, 0.3, 9000);

    scene.add(new THREE.HemisphereLight('#dce9f5', '#5f5a4c', 1.25));
    const sun = (this.sun = new THREE.DirectionalLight('#fff1d8', 2.4));
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = sc.bottom = -90;
    sc.right = sc.top = 90;
    sc.near = 10;
    sc.far = 600;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.6;
    scene.add(sun, sun.target);
    this.sunOffset = new THREE.Vector3(-160, 260, 120); // afternoon sun from the north-west

    const world = buildScenery(scene);
    this.gantryLights = world.gantryLights;

    // cars
    this.player = new PlayerCar();
    this.playerMesh = makeCarMesh(CAR_LIVERIES[0]);
    scene.add(this.playerMesh);
    this.ais = [];
    this.aiMeshes = [];
    for (let k = 1; k < CAR_LIVERIES.length; k++) {
      const mesh = makeCarMesh(CAR_LIVERIES[k]);
      scene.add(mesh);
      this.aiMeshes.push(mesh);
    }

    this.resetRace();
    this._bindInput();
    this._resize = () => this.resize();
    window.addEventListener('resize', this._resize);
    this.resize();

    this.clock = new THREE.Clock();
    this.hudTimer = 0;
    this._raf = requestAnimationFrame(this._loop);
  }

  // ---------------------------------------------------------------- race ---
  resetRace() {
    const slots = [];
    for (let k = 0; k < CAR_LIVERIES.length; k++) slots.push(GRID_SLOT(k));
    const ps = slots[PLAYER_SLOT];
    const p = pointAt(ps.dist, ps.off);
    this.player.place(p.x, p.z, headingAt(ps.dist));
    this.player.dist = ps.dist;

    const aiSlots = slots.filter((_, k) => k !== PLAYER_SLOT);
    this.ais = aiSlots.map(
      (s, k) => new AICar({ dist: s.dist, off: s.off, skill: 0.9 + 0.08 * ((aiSlots.length - k) / aiSlots.length) })
    );
    for (const ai of this.ais) ai.update(0.0001, false, []);

    this.state = 'countdown';
    this.countdown = 4.2; // 5 lights over ~3 s, then lights out
    this.raceTime = 0;
    this.lapStart = 0;
    this.lapTimes = [];
    this.bestLap = this.bestLap ?? null;
    this.finishOrder = [];
    this.lapsDone = { player: 0 };
    this.ais.forEach((_, k) => (this.lapsDone[k] = 0));
    this.message = '';
  }

  startRace() {
    this.idle = false;
    this._ensureAudio();
    this.resetRace();
  }

  _bindInput() {
    this._kd = (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      this.keys.add(e.key.toLowerCase());
      const k = e.key.toLowerCase();
      if (k === 'c') this.camMode = (this.camMode + 1) % 3;
      if (k === 'r') this.player.resetToTrack();
      if (k === 'enter' && this.state === 'finished') this.resetRace();
      if (k === 'm') this.toggleMute();
      this._ensureAudio();
    };
    this._ku = (e) => this.keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', this._kd);
    window.addEventListener('keyup', this._ku);
  }

  _input() {
    const k = this.keys;
    const up = k.has('arrowup') || k.has('w');
    const down = k.has('arrowdown') || k.has('s');
    const left = k.has('arrowleft') || k.has('a');
    const right = k.has('arrowright') || k.has('d');
    const inp = {
      throttle: up ? 1 : 0,
      brake: down ? 1 : 0,
      steer: (right ? 1 : 0) - (left ? 1 : 0),
      handbrake: k.has(' ')
    };
    // gamepad (first connected)
    const gp = navigator.getGamepads?.()[0];
    if (gp) {
      const ax = gp.axes[0] ?? 0;
      if (Math.abs(ax) > 0.12) inp.steer = ax;
      inp.throttle = Math.max(inp.throttle, gp.buttons[7]?.value ?? 0);
      inp.brake = Math.max(inp.brake, gp.buttons[6]?.value ?? 0);
      inp.handbrake = inp.handbrake || gp.buttons[0]?.pressed;
    }
    return inp;
  }

  // --------------------------------------------------------------- audio ---
  _ensureAudio() {
    if (this.audio) return;
    try {
      const ac = new AudioContext();
      const gain = ac.createGain();
      gain.gain.value = this.muted ? 0 : 0.06;
      const filter = ac.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      const o1 = ac.createOscillator();
      o1.type = 'sawtooth';
      const o2 = ac.createOscillator();
      o2.type = 'square';
      o1.connect(filter);
      o2.connect(filter);
      filter.connect(gain).connect(ac.destination);
      o1.start();
      o2.start();
      this.audio = { ac, gain, o1, o2, filter };
    } catch {
      this.audio = null;
    }
  }
  toggleMute() {
    this.muted = !this.muted;
    if (this.audio) this.audio.gain.gain.value = this.muted ? 0 : 0.06;
  }
  _updateAudio(speed, throttle) {
    if (!this.audio) return;
    // fake 5-speed gearbox
    const v = Math.abs(speed);
    const gears = [0, 14, 24, 35, 47, 70];
    let g = 1;
    while (g < 5 && v > gears[g]) g++;
    const lo = gears[g - 1];
    const hi = gears[g];
    const rpm = 0.25 + 0.75 * Math.min(1, (v - lo) / (hi - lo));
    const f = 55 + rpm * 120 + g * 6;
    const t = this.audio.ac.currentTime;
    this.audio.o1.frequency.setTargetAtTime(f, t, 0.03);
    this.audio.o2.frequency.setTargetAtTime(f * 0.5, t, 0.03);
    this.audio.filter.frequency.setTargetAtTime(500 + throttle * 1400, t, 0.05);
    this.gear = g;
  }

  // ---------------------------------------------------------------- loop ---
  _loop = () => {
    this._raf = requestAnimationFrame(this._loop);
    const dt = Math.min(this.clock.getDelta(), 1 / 30);
    this.step(dt);
    this.renderer.render(this.scene, this.camera);
  };

  step(dt) {
    const inp = this._input();
    const racing = this.state !== 'countdown';

    // countdown lights
    if (this.state === 'countdown') {
      if (!this.idle) this.countdown -= dt;
      const lit = Math.min(5, Math.floor((4.2 - this.countdown) / 0.6));
      this.gantryLights.forEach((m, k) => m.emissive.set(k < lit && this.countdown > 0.6 ? '#ff1a1a' : '#000000'));
      this.lightsLit = this.countdown > 0.6 ? lit : 0;
      this.message = '';
      if (this.countdown <= 0.6) {
        this.state = 'racing';
        this.raceTime = 0;
        this.lapStart = 0;
        this.message = 'GO!';
        this.msgTimer = 1.2;
      }
    }
    if (this.msgTimer > 0 && (this.msgTimer -= dt) <= 0) this.message = '';

    // player (frozen on the grid until lights out)
    if (racing) this.player.update(dt, inp);
    else this.player.steer = inp.steer * 0.5; // wiggle the wheels on the grid

    // AI
    const allCars = () => [
      { dist: this.player.dist, off: this._playerOff(), v: this.player.speed },
      ...this.ais.map((a) => ({ dist: a.dist, off: a.off, v: a.v }))
    ];
    const cars = allCars();
    this.ais.forEach((ai, k) => {
      const others = cars.filter((_, j) => j !== k + 1);
      ai.update(dt, racing, others);
    });

    this._collisions();

    // laps & timing
    if (racing) this.raceTime += dt;
    const pl = Math.floor(this.player.dist / length);
    if (this.state === 'racing' && pl > this.lapsDone.player && this.player.dist > 0) {
      this.lapsDone.player = pl;
      const lt = this.raceTime - this.lapStart;
      this.lapStart = this.raceTime;
      this.lapTimes.push(lt);
      if (this.bestLap === null || lt < this.bestLap) this.bestLap = lt;
      if (pl >= LAPS) {
        this.finishOrder.push('player');
        this.state = 'finished';
        this.finalPos = this._position();
        this.message = `FINISHED P${this.finalPos}`;
        this.msgTimer = 0;
      } else {
        this.message = pl === LAPS - 1 ? 'FINAL LAP' : `LAP ${pl + 1}`;
        this.msgTimer = 1.5;
      }
    }
    this.ais.forEach((ai, k) => {
      const l = Math.floor(ai.dist / length);
      if (l > this.lapsDone[k] && ai.dist > 0) {
        this.lapsDone[k] = l;
        if (l >= LAPS && !this.finishOrder.includes(k)) this.finishOrder.push(k);
      }
    });

    // meshes
    const pm = this.playerMesh;
    pm.position.set(this.player.x, 0, this.player.z);
    pm.rotation.y = this.player.h;
    pm.rotation.z = -this.player.steer * Math.min(1, Math.abs(this.player.speed) / 40) * 0.05; // body roll
    animateWheels(pm, this.player.speed, this.player.steer, dt);
    this.ais.forEach((ai, k) => {
      const m = this.aiMeshes[k];
      m.position.set(ai.x, 0, ai.z);
      m.rotation.y = ai.h;
      animateWheels(m, ai.v, ai.steer, dt);
    });

    this._updateCamera(dt);
    this._updateAudio(this.player.speed, inp.throttle);

    // keep the shadow camera on the player
    this.sun.position.set(this.player.x, 0, this.player.z).add(this.sunOffset);
    this.sun.target.position.set(this.player.x, 0, this.player.z);

    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.hudTimer = 1 / 15;
      this._emitHud();
    }
  }

  _playerOff() {
    return lateral(this.player.x, this.player.z, this.player.idx);
  }

  _collisions() {
    const P = this.player;
    const R = 2.1;
    for (const ai of this.ais) {
      const dx = P.x - ai.x;
      const dz = P.z - ai.z;
      const d = Math.hypot(dx, dz);
      if (d < R * 2 && d > 0.001) {
        const nx = dx / d;
        const nz = dz / d;
        const push = R * 2 - d;
        P.x += nx * push * 0.7;
        P.z += nz * push * 0.7;
        // relative velocity along the normal
        const avx = Math.sin(ai.h) * ai.v;
        const avz = Math.cos(ai.h) * ai.v;
        const rel = (P.vx - avx) * nx + (P.vz - avz) * nz;
        if (rel < 0) {
          P.vx -= nx * rel * 1.2;
          P.vz -= nz * rel * 1.2;
          // the AI gets shoved sideways and loses a little speed
          ai.v *= 0.97;
          ai.off += Math.sign(ai.off - this._playerOff() || 1) * push * 0.4;
        }
      }
    }
    // AI vs AI: don't overlap
    for (let a = 0; a < this.ais.length; a++)
      for (let b = a + 1; b < this.ais.length; b++) {
        const A = this.ais[a];
        const B = this.ais[b];
        if (Math.hypot(A.x - B.x, A.z - B.z) < 4) {
          const back = A.dist < B.dist ? A : B;
          back.v *= 0.98;
          back.dist -= 0.05;
        }
      }
  }

  _position() {
    const me = this.player.dist;
    return 1 + this.ais.filter((a) => a.dist > me).length;
  }

  _updateCamera(dt) {
    const P = this.player;
    const fx = Math.sin(P.h);
    const fz = Math.cos(P.h);
    const cam = this.camera;
    if (!this._camPos) this._camPos = new THREE.Vector3(P.x - fx * 9, 4, P.z - fz * 9);
    const shake = P.lastHit > 2 ? Math.min(0.6, P.lastHit * 0.04) : 0;
    let desired, look;
    if (this.camMode === 0) {
      // chase
      desired = new THREE.Vector3(P.x - fx * 8.5, 3.4, P.z - fz * 8.5);
      look = new THREE.Vector3(P.x + fx * 5, 1.1, P.z + fz * 5);
      this._camPos.lerp(desired, 1 - Math.exp(-dt * 7));
    } else if (this.camMode === 1) {
      // bonnet
      desired = new THREE.Vector3(P.x + fx * 0.6, 1.35, P.z + fz * 0.6);
      look = new THREE.Vector3(P.x + fx * 20, 1.0, P.z + fz * 20);
      this._camPos.copy(desired);
    } else {
      // TV helicopter
      desired = new THREE.Vector3(P.x - fx * 30 + 25, 45, P.z - fz * 30 + 25);
      look = new THREE.Vector3(P.x + fx * 10, 0, P.z + fz * 10);
      this._camPos.lerp(desired, 1 - Math.exp(-dt * 2));
    }
    cam.position.copy(this._camPos);
    if (shake) cam.position.add(new THREE.Vector3((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake, 0));
    cam.lookAt(look);
    const fov = this.camMode === 1 ? 70 : 62 + Math.min(10, Math.abs(P.speed) * 0.12);
    if (Math.abs(cam.fov - fov) > 0.1) {
      cam.fov += (fov - cam.fov) * Math.min(1, dt * 3);
      cam.updateProjectionMatrix();
    }
  }

  _emitHud() {
    const P = this.player;
    // nearest named corner behind us
    let corner = CORNERS[0]?.name ?? '';
    for (const c of CORNERS) if (c.sample <= P.idx) corner = c.name;
    const lap = Math.min(LAPS, Math.max(1, this.lapsDone.player + 1));
    this.onHud?.({
      speed: Math.round(Math.abs(P.speed) * 3.6),
      gear: this.gear ?? 1,
      lap,
      laps: LAPS,
      lapTime: this.state === 'countdown' ? 0 : this.raceTime - this.lapStart,
      lastLap: this.lapTimes.at(-1) ?? null,
      bestLap: this.bestLap,
      position: this.state === 'finished' ? this.finalPos : this._position(),
      cars: this.ais.length + 1,
      state: this.state,
      message: this.message,
      lights: this.state === 'countdown' && !this.idle ? this.lightsLit ?? 0 : -1,
      corner,
      camMode: this.camMode,
      muted: this.muted,
      map: [
        { x: P.x, z: P.z, color: CAR_LIVERIES[0].body, me: true },
        ...this.ais.map((a, k) => ({ x: a.x, z: a.z, color: CAR_LIVERIES[k + 1].body }))
      ]
    });
  }

  resize() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  destroy() {
    cancelAnimationFrame(this._raf);
    window.removeEventListener('resize', this._resize);
    window.removeEventListener('keydown', this._kd);
    window.removeEventListener('keyup', this._ku);
    this.audio?.ac.close();
    this.renderer.dispose();
  }
}

/** Track outline for the minimap (subsampled). */
export function trackOutline(step = 8) {
  const pts = [];
  for (let i = 0; i < SAMPLES; i += step) pts.push([samples[i].x, samples[i].z]);
  return pts;
}
