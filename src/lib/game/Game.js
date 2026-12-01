// src/lib/game/Game.js  [codebase: waterfront-racer]
// Owns the renderer, loop, cameras, input, race state and audio.
// new Game(canvas, onHud, { year, model }) — model: 'm3' | 'skyline' | 'sierra'
import * as THREE from 'three';
import { buildScenery } from './scenery.js';
import { makeCarMesh, animateWheels, PlayerCar, LIVERIES, MODELS } from './car.js';
import { AICar } from './ai.js';
import { AudioEngine } from './audio.js';
import { Track, layoutForYear, SAMPLES } from './track.js';

export const LAPS = 3;
const GRID_SLOT = (k) => ({ dist: -10 - k * 8, off: k % 2 ? 3 : -3 });
const PLAYER_SLOT = 3;

export class Game {
  constructor(canvas, onHud, { year = 1990, model = 'm3' } = {}) {
    this.canvas = canvas;
    this.onHud = onHud;
    this.year = year;
    this.modelId = model;
    this.keys = new Set();
    this.camMode = 0;
    this.muted = false;
    this.T = new Track(layoutForYear(year));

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
    this.sunOffset = new THREE.Vector3(-160, 260, 120);

    const world = buildScenery(scene, this.T, year);
    this.gantryLights = world.gantryLights;

    // cars: player gets the lead livery of their model, AI gets the rest
    this.playerLivery = LIVERIES.find((l) => l.model === model);
    this.aiLiveries = LIVERIES.filter((l) => l !== this.playerLivery);
    this.player = new PlayerCar(this.T, model);
    this.playerMesh = makeCarMesh(this.playerLivery);
    scene.add(this.playerMesh);
    this.aiMeshes = this.aiLiveries.map((l) => {
      const m = makeCarMesh(l);
      scene.add(m);
      return m;
    });

    this.resetRace();
    this._bindInput();
    this._resize = () => this.resize();
    window.addEventListener('resize', this._resize);
    this.resize();

    try {
      this.audio = new AudioEngine(model, this.aiLiveries.map((l) => l.model));
    } catch {
      this.audio = null;
    }

    this.clock = new THREE.Clock();
    this.hudTimer = 0;
    this._raf = requestAnimationFrame(this._loop);
  }

  // ---------------------------------------------------------------- race ---
  resetRace() {
    const T = this.T;
    // player in PLAYER_SLOT, AI fill the others in livery order
    const order = [0, 1, 2, 3, 4, 5];
    const ps = GRID_SLOT(PLAYER_SLOT);
    const p = T.pointAt(ps.dist, ps.off);
    this.player.place(p.x, p.z, T.headingAt(ps.dist));
    this.player.dist = ps.dist;
    const aiSlots = order.filter((k) => k !== PLAYER_SLOT).map(GRID_SLOT);
    this.ais = this.aiLiveries.map(
      (l, k) =>
        new AICar(T, {
          dist: aiSlots[k].dist,
          off: aiSlots[k].off,
          model: l.model,
          skill: 0.9 + 0.08 * ((aiSlots.length - k) / aiSlots.length)
        })
    );
    for (const ai of this.ais) ai.update(0.0001, false, []);

    this.state = 'countdown';
    this.countdown = 4.2;
    this.raceTime = 0;
    this.lapStart = 0;
    this.lapTimes = [];
    this.bestLap = this.bestLap ?? null;
    this.lapsDone = { player: 0 };
    this.ais.forEach((_, k) => (this.lapsDone[k] = 0));
    this.message = '';
    this.lightsLit = 0;
  }

  _bindInput() {
    this._kd = (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      const k = e.key.toLowerCase();
      this.keys.add(k);
      if (k === 'c') this.camMode = (this.camMode + 1) % 3;
      if (k === 'r') this.player.resetToTrack();
      if (k === 'enter' && this.state === 'finished') this.resetRace();
      if (k === 'm') this.toggleMute();
      this.audio?.resume();
    };
    this._ku = (e) => this.keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', this._kd);
    window.addEventListener('keyup', this._ku);
  }

  _input() {
    const k = this.keys;
    const inp = {
      throttle: k.has('arrowup') || k.has('w') ? 1 : 0,
      brake: k.has('arrowdown') || k.has('s') ? 1 : 0,
      steer: (k.has('arrowright') || k.has('d') ? 1 : 0) - (k.has('arrowleft') || k.has('a') ? 1 : 0),
      handbrake: k.has(' ')
    };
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

  toggleMute() {
    this.muted = !this.muted;
    this.audio?.setMuted(this.muted);
  }

  // ---------------------------------------------------------------- loop ---
  _loop = () => {
    this._raf = requestAnimationFrame(this._loop);
    const dt = Math.min(this.clock.getDelta(), 1 / 30);
    this.step(dt);
    this.renderer.render(this.scene, this.camera);
  };

  step(dt) {
    const T = this.T;
    const inp = this._input();
    const racing = this.state !== 'countdown';

    if (this.state === 'countdown') {
      this.countdown -= dt;
      const lit = Math.min(5, Math.floor((4.2 - this.countdown) / 0.6));
      this.lightsLit = this.countdown > 0.6 ? lit : 0;
      this.gantryLights.forEach((m, k) => m.emissive.set(k < this.lightsLit ? '#ff1a1a' : '#000000'));
      if (this.countdown <= 0.6) {
        this.state = 'racing';
        this.raceTime = 0;
        this.lapStart = 0;
        this.message = 'GO!';
        this.msgTimer = 1.2;
      }
    }
    if (this.msgTimer > 0 && (this.msgTimer -= dt) <= 0) this.message = '';

    if (racing) this.player.update(dt, inp);
    else {
      this.player.steer = inp.steer * 0.5;
      this.player.throttle = inp.throttle; // rev on the grid
    }

    const cars = [
      { dist: this.player.dist, off: T.lateral(this.player.x, this.player.z, this.player.idx), v: this.player.speed },
      ...this.ais.map((a) => ({ dist: a.dist, off: a.off, v: a.v }))
    ];
    this.ais.forEach((ai, k) => ai.update(dt, racing, cars.filter((_, j) => j !== k + 1)));
    this._collisions();

    // laps & timing
    if (racing) this.raceTime += dt;
    const pl = Math.floor(this.player.dist / T.length);
    if (this.state === 'racing' && pl > this.lapsDone.player && this.player.dist > 0) {
      this.lapsDone.player = pl;
      const lt = this.raceTime - this.lapStart;
      this.lapStart = this.raceTime;
      this.lapTimes.push(lt);
      if (this.bestLap === null || lt < this.bestLap) this.bestLap = lt;
      if (pl >= LAPS) {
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
      const l = Math.floor(ai.dist / T.length);
      if (l > this.lapsDone[k] && ai.dist > 0) this.lapsDone[k] = l;
    });

    // meshes
    const pm = this.playerMesh;
    pm.position.set(this.player.x, 0, this.player.z);
    pm.rotation.y = this.player.h;
    pm.rotation.z = -this.player.steer * Math.min(1, Math.abs(this.player.speed) / 40) * 0.05;
    animateWheels(pm, this.player.speed, this.player.steer, dt);
    this.ais.forEach((ai, k) => {
      const m = this.aiMeshes[k];
      m.position.set(ai.x, 0, ai.z);
      m.rotation.y = ai.h;
      animateWheels(m, ai.v, ai.steer, dt);
    });

    this._updateCamera(dt);

    this.audio?.update(dt, {
      player: {
        speed: this.player.speed,
        throttle: this.player.throttle,
        boost: this.player.boost,
        slip: this.player.slip,
        scraping: this.player.scraping,
        hit: this.player.lastHit
      },
      ais: this.ais.map((a) => ({ x: a.x, z: a.z, v: a.v, throttle: racing ? a.throttle : 0 })),
      listener: { x: this.player.x, z: this.player.z, h: this.player.h }
    });

    this.sun.position.set(this.player.x, 0, this.player.z).add(this.sunOffset);
    this.sun.target.position.set(this.player.x, 0, this.player.z);

    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.hudTimer = 1 / 15;
      this._emitHud();
    }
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
        const avx = Math.sin(ai.h) * ai.v;
        const avz = Math.cos(ai.h) * ai.v;
        const rel = (P.vx - avx) * nx + (P.vz - avz) * nz;
        if (rel < 0) {
          P.vx -= nx * rel * 1.2;
          P.vz -= nz * rel * 1.2;
          P.lastHit = Math.max(P.lastHit, Math.abs(rel));
          ai.v *= 0.97;
          const pOff = this.T.lateral(P.x, P.z, P.idx);
          ai.off += Math.sign(ai.off - pOff || 1) * push * 0.4;
        }
      }
    }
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
    return 1 + this.ais.filter((a) => a.dist > this.player.dist).length;
  }

  _updateCamera(dt) {
    const P = this.player;
    const fx = Math.sin(P.h);
    const fz = Math.cos(P.h);
    const cam = this.camera;
    if (!this._camPos) this._camPos = new THREE.Vector3(P.x - fx * 9, 4, P.z - fz * 9);
    const shake = P.lastHit > 2 ? Math.min(0.6, P.lastHit * 0.04) : 0;
    let look;
    if (this.camMode === 0) {
      this._camPos.lerp(new THREE.Vector3(P.x - fx * 8.5, 3.3, P.z - fz * 8.5), 1 - Math.exp(-dt * 7));
      look = new THREE.Vector3(P.x + fx * 5, 1.1, P.z + fz * 5);
    } else if (this.camMode === 1) {
      this._camPos.set(P.x + fx * 0.2, 1.22, P.z + fz * 0.2);
      look = new THREE.Vector3(P.x + fx * 20, 1.0, P.z + fz * 20);
    } else {
      this._camPos.lerp(new THREE.Vector3(P.x - fx * 30 + 25, 45, P.z - fz * 30 + 25), 1 - Math.exp(-dt * 2));
      look = new THREE.Vector3(P.x + fx * 10, 0, P.z + fz * 10);
    }
    cam.position.copy(this._camPos);
    if (shake) cam.position.add(new THREE.Vector3((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake, 0));
    cam.lookAt(look);
    const fov = this.camMode === 1 ? 72 : 62 + Math.min(10, Math.abs(P.speed) * 0.12);
    if (Math.abs(cam.fov - fov) > 0.1) {
      cam.fov += (fov - cam.fov) * Math.min(1, dt * 3);
      cam.updateProjectionMatrix();
    }
  }

  _emitHud() {
    const P = this.player;
    let corner = this.T.corners[0]?.name ?? '';
    for (const c of this.T.corners) if (c.sample <= P.idx) corner = c.name;
    this.onHud?.({
      speed: Math.round(Math.abs(P.speed) * 3.6),
      gear: this.audio?.gear ?? 1,
      rpm: Math.round(this.audio?.rpm ?? 0),
      redline: this.audio?.redline ?? 8000,
      boost: MODELS[this.modelId].turbo ? P.boost : null,
      lap: Math.min(LAPS, Math.max(1, this.lapsDone.player + 1)),
      laps: LAPS,
      lapTime: this.state === 'countdown' ? 0 : this.raceTime - this.lapStart,
      lastLap: this.lapTimes.at(-1) ?? null,
      bestLap: this.bestLap,
      position: this.state === 'finished' ? this.finalPos : this._position(),
      cars: this.ais.length + 1,
      state: this.state,
      message: this.message,
      lights: this.state === 'countdown' ? this.lightsLit : -1,
      corner,
      track: `${this.T.name} · ${this.year}`,
      car: this.playerLivery.name,
      map: [
        { x: P.x, z: P.z, color: this.playerLivery.top, me: true },
        ...this.ais.map((a, k) => ({ x: a.x, z: a.z, color: this.aiLiveries[k].top }))
      ]
    });
  }

  outline(step = 6) {
    const pts = [];
    for (let i = 0; i < SAMPLES; i += step) pts.push([this.T.samples[i].x, this.T.samples[i].z]);
    return pts;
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
    this.audio?.close();
    this.scene.traverse((o) => {
      o.geometry?.dispose();
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      mats.forEach((m) => {
        m.map?.dispose();
        m.dispose();
      });
    });
    this.renderer.dispose();
  }
}
