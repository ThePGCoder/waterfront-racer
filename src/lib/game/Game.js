// src/lib/game/Game.js  [codebase: waterfront-racer]
// Owns the renderer, loop, cameras, input, race state and audio.
// new Game(canvas, onHud, { year, model }) — model: 'm3' | 'skyline' | 'sierra'
import * as THREE from 'three';
import { buildScenery } from './scenery.js';
import { animateWheels, PlayerCar, LIVERIES, MODELS } from './car.js';
import { makeCar } from './carmodels.js';
import { AICar } from './ai.js';
import { AudioEngine } from './audio.js';
import { Track, layoutForYear, SAMPLES } from './track.js';
import { DamageFX, makeDeformable, repair } from './damage.js';
import { SkidMarks } from './skids.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

export const LAPS = 3;
const GRID_SLOT = (k) => ({ dist: -10 - k * 8, off: k % 2 ? 3 : -3 });
const PLAYER_SLOT = 3;

export class Game {
  /**
   * opts: year, model, terrain, plus race settings from the Controls page —
   * layout (circuit key, else the one used that year), laps, damage, collisions, mirror, skids
   */
  constructor(canvas, onHud, { year = 1990, model = 'm3', terrain = null, layout = null, laps = LAPS, damage = true, collisions = true, mirror = true, skids = true } = {}) {
    this.opts = { damage, collisions, mirror, skids };
    this.laps = Math.max(1, Math.min(20, laps | 0 || LAPS));
    this.canvas = canvas;
    this.onHud = onHud;
    this.year = year;
    this.modelId = model;
    this.keys = new Set();
    this.camMode = 0;
    this.free = { on: false, pos: new THREE.Vector3(), yaw: 0, pitch: 0, speed: 40 };
    this.photoOn = true;
    this.muted = false;
    // mouse look: yaw/pitch offsets around the car, zoom distance
    this.look = { yaw: 0, pitch: 0, zoom: 1, dragging: false, idle: 99, lx: 0, ly: 0 };
    this.shakeAmp = 0;
    this.T = new Track(layout ?? layoutForYear(year));

    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true }));
    r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;

    const scene = (this.scene = new THREE.Scene());
    scene.background = new THREE.Color('#a9c4d6');
    // aerial perspective: distant hills and the far side of the harbour fade into haze
    scene.fog = new THREE.Fog('#c3d4de', 700, 26000);
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.3, 45000);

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

    const world = buildScenery(scene, this.T, year, terrain);
    this.gantryLights = world.gantryLights;
    this.world = world;
    this.water = world.water;
    this.sky = world.sky;
    this.sceneryStart = world.sceneryStart;
    this.sceneryEnd = world.sceneryEnd;

    // cars: player gets the lead livery of their model, AI gets the rest
    this.playerLivery = LIVERIES.find((l) => l.model === model);
    this.aiLiveries = LIVERIES.filter((l) => l !== this.playerLivery);
    this.player = new PlayerCar(this.T, model);
    this.playerMesh = makeCar(this.playerLivery);
    scene.add(this.playerMesh);
    this.aiMeshes = this.aiLiveries.map((l) => {
      const m = makeCar(l);
      scene.add(m);
      return m;
    });

    for (const m of [this.playerMesh, ...this.aiMeshes]) makeDeformable(m);
    this.fx = new DamageFX(scene);
    this.skids = new SkidMarks(scene);
    // rear-view mirror: a second camera looking back from the cabin roof
    this.mirrorCam = new THREE.PerspectiveCamera(42, 3.2, 0.5, 3000);
    this.crowd = world.crowd;

    // ambient occlusion: contact shading under cars, at the foot of walls and buildings (O toggles)
    this.composer = new EffectComposer(r, new THREE.WebGLRenderTarget(1, 1, { samples: 4, type: THREE.HalfFloatType }));
    this.composer.addPass(new RenderPass(scene, this.camera));
    this.ao = new GTAOPass(scene, this.camera, 1, 1);
    this.ao.updateGtaoMaterial({ radius: 1.6, distanceExponent: 1.5, thickness: 1.5, scale: 1.2, samples: 12 });
    this.ao.blendIntensity = 0.9;
    this.composer.addPass(this.ao);
    this.composer.addPass(new OutputPass());
    this.useAO = true;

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
    for (const m of [this.playerMesh, ...(this.aiMeshes ?? [])]) if (m) repair(m);
    this.skids?.clear();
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
      if (k === 'c' && !this.free.on) this.camMode = (this.camMode + 1) % 3;
      if (k === 'r') this.player.resetToTrack();
      if (k === 'enter' && this.state === 'finished') this.resetRace();
      if (k === 'm') this.toggleMute();
      if (k === 'o') this.useAO = !this.useAO;
      if (k === 'p') {
        this.photoOn = !this.photoOn;
        this.world.setPhoto?.(this.photoOn);
      }
      if (k === 'f') this.toggleFreeCam();
      this.audio?.resume();
    };
    this._ku = (e) => this.keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', this._kd);
    window.addEventListener('keyup', this._ku);

    // drag (any mouse button) to orbit, wheel to zoom, double-click to recentre
    const L = this.look;
    this._pd = (e) => {
      L.dragging = true;
      L.lx = e.clientX;
      L.ly = e.clientY;
      this.canvas.setPointerCapture?.(e.pointerId);
      this.audio?.resume();
    };
    this._pm = (e) => {
      if (!L.dragging) return;
      if (this.free.on) {
        this.free.yaw -= (e.clientX - L.lx) * 0.005;
        this.free.pitch = Math.max(-1.5, Math.min(1.5, this.free.pitch - (e.clientY - L.ly) * 0.005));
        L.lx = e.clientX;
        L.ly = e.clientY;
        return;
      }
      L.yaw -= (e.clientX - L.lx) * 0.006;
      L.pitch = Math.max(-0.25, Math.min(1.2, L.pitch + (e.clientY - L.ly) * 0.004));
      L.lx = e.clientX;
      L.ly = e.clientY;
      L.idle = 0;
    };
    this._pu = () => {
      L.dragging = false;
      L.idle = 0;
    };
    this._wh = (e) => {
      e.preventDefault();
      if (this.free.on) {
        this.free.speed = Math.max(3, Math.min(400, this.free.speed * (e.deltaY > 0 ? 0.85 : 1.18)));
        return;
      }
      L.zoom = Math.max(0.5, Math.min(14, L.zoom * (e.deltaY > 0 ? 1.12 : 0.89)));
    };
    this._dbl = () => {
      L.yaw = 0;
      L.pitch = 0;
      L.zoom = 1;
    };
    this._ctx = (e) => e.preventDefault();
    const c = this.canvas;
    c.addEventListener('pointerdown', this._pd);
    c.addEventListener('pointermove', this._pm);
    c.addEventListener('pointerup', this._pu);
    c.addEventListener('pointercancel', this._pu);
    c.addEventListener('wheel', this._wh, { passive: false });
    c.addEventListener('dblclick', this._dbl);
    c.addEventListener('contextmenu', this._ctx);
    c.style.touchAction = 'none';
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
    if (this.free.on) this._freeStep(dt);
    else this.step(dt);
    if (this.useAO) this.composer.render(dt);
    else this.renderer.render(this.scene, this.camera);
    if (this.opts.mirror && !this.free.on && this.camMode !== 2) this._renderMirror();
  };

  /** Rear-view mirror strip, top centre (the HUD draws its frame at the same place). */
  _renderMirror() {
    const r = this.renderer;
    const W = this.canvas.clientWidth;
    const H = this.canvas.clientHeight;
    const mw = Math.round(Math.min(W * 0.3, 420));
    const mh = Math.round(mw / 3.2);
    const top = 12;
    const P = this.player;
    const cam = this.mirrorCam;
    const fx = Math.sin(P.h);
    const fz = Math.cos(P.h);
    cam.position.set(P.x + fx * 0.2, 1.35, P.z + fz * 0.2);
    cam.lookAt(P.x - fx * 30, 0.9, P.z - fz * 30);
    cam.aspect = mw / mh;
    cam.updateProjectionMatrix();
    this.playerMesh.visible = false;
    r.setScissorTest(true);
    r.setScissor((W - mw) / 2, H - top - mh, mw, mh);
    r.setViewport((W - mw) / 2, H - top - mh, mw, mh);
    r.render(this.scene, cam);
    r.setScissorTest(false);
    r.setViewport(0, 0, W, H);
    this.playerMesh.visible = true;
  }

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
    this._collisions(dt);

    // laps & timing
    if (racing) this.raceTime += dt;
    const pl = Math.floor(this.player.dist / T.length);
    if (this.state === 'racing' && pl > this.lapsDone.player && this.player.dist > 0) {
      this.lapsDone.player = pl;
      const lt = this.raceTime - this.lapStart;
      this.lapStart = this.raceTime;
      this.lapTimes.push(lt);
      if (this.bestLap === null || lt < this.bestLap) this.bestLap = lt;
      if (pl >= this.laps) {
        this.state = 'finished';
        this.finalPos = this._position();
        this.message = `FINISHED P${this.finalPos}`;
        this.msgTimer = 0;
      } else {
        this.message = pl === this.laps - 1 ? 'FINAL LAP' : `LAP ${pl + 1}`;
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
    if (this.opts.skids) {
      const P = this.player;
      const spinning = inp.throttle > 0.9 && Math.abs(P.speed) < 9 && racing; // launch wheelspin
      this.skids.track('p', P.x, P.z, P.h, (P.slip > 3.2 && Math.abs(P.speed) > 6) || (inp.handbrake && Math.abs(P.speed) > 5) || spinning);
    }
    this.ais.forEach((ai, k) => {
      const m = this.aiMeshes[k];
      m.position.set(ai.x, 0, ai.z);
      m.rotation.y = ai.h;
      animateWheels(m, ai.v, ai.steer, dt);
    });

    // crash damage
    const im = this.player.impact;
    if (im && !this.opts.damage) this.player.impact = null;
    else if (im) {
      const pt = new THREE.Vector3(this.player.x + im.nx * 0.95, 0.55, this.player.z + im.nz * 0.95);
      this.fx.hit(pm, pt, new THREE.Vector3(-im.nx, 0, -im.nz), im.speed);
      this.player.impact = null;
    }
    this.player.damage = pm.userData.damage ?? 0;
    this.ais.forEach((ai, k) => (ai.damage = this.aiMeshes[k].userData.damage ?? 0));
    this.fx.setViewport(this.renderer.domElement.height, this.camera.fov);
    this.fx.update(dt, [pm, ...this.aiMeshes]);
    if (this.crowd) this.crowd.time.value += dt;

    this._updateCamera(dt);
    // shadows cover more ground when the camera is pulled back
    const ext = 90 * Math.max(1, Math.min(4, this.look.zoom * (this.camMode === 2 ? 2 : 0.8)));
    const sc = this.sun.shadow.camera;
    if (Math.abs(sc.right - ext) > 1) {
      sc.left = sc.bottom = -ext;
      sc.right = sc.top = ext;
      sc.far = 400 + ext * 2;
      sc.updateProjectionMatrix();
    }
    if (this.water) this.water.material.uniforms.time.value += dt * 0.5;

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
    this.sky?.position.copy(this.camera.position);

    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.hudTimer = 1 / 15;
      this._emitHud();
    }
  }

  _collisions(dt) {
    const P = this.player;
    const R = 2.1;
    // collisions off: the player drives through the field like a ghost
    for (const ai of this.opts.collisions ? this.ais : []) {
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
          const k = this.ais.indexOf(ai);
          const mid = new THREE.Vector3((P.x + ai.x) / 2, 0.55, (P.z + ai.z) / 2);
          if (this.opts.damage) {
            this.fx.hit(this.playerMesh, mid, new THREE.Vector3(nx, 0, nz), Math.abs(rel));
            this.fx.hit(this.aiMeshes[k], mid, new THREE.Vector3(-nx, 0, -nz), Math.abs(rel));
          }
          ai.v *= 0.97;
          const pOff = this.T.lateral(P.x, P.z, P.idx);
          ai.off += Math.sign(ai.off - pOff || 1) * push * 0.4;
        }
      }
    }
    // AI vs AI: the car behind matches speed and eases sideways — no position jumps
    for (let a = 0; a < this.ais.length; a++)
      for (let b = a + 1; b < this.ais.length; b++) {
        const A = this.ais[a];
        const B = this.ais[b];
        if (Math.hypot(A.x - B.x, A.z - B.z) < 4.6) {
          const back = A.dist < B.dist ? A : B;
          const front = back === A ? B : A;
          back.v = Math.min(back.v, front.v * 0.995);
          back.off += Math.sign(back.off - front.off || 1) * dt * Math.min(1.5, 0.1 + back.v * 0.06);
        }
      }
  }

  _position() {
    return 1 + this.ais.filter((a) => a.dist > this.player.dist).length;
  }

  /** Free camera: fly anywhere to look at the city. The race is paused meanwhile. */
  toggleFreeCam() {
    const F = this.free;
    F.on = !F.on;
    if (F.on) {
      const c = this.camera;
      F.pos.copy(c.position);
      const d = c.getWorldDirection(new THREE.Vector3());
      F.yaw = Math.atan2(d.x, d.z);
      F.pitch = Math.asin(Math.max(-1, Math.min(1, d.y)));
      this.audio?.ac.suspend();
      this.message = 'FREE CAM';
    } else {
      this.audio?.resume();
      this.message = '';
      this.clock.getDelta();
    }
    this._emitHud();
  }

  _freeStep(dt) {
    const F = this.free;
    const k = this.keys;
    const fwd = new THREE.Vector3(Math.sin(F.yaw) * Math.cos(F.pitch), Math.sin(F.pitch), Math.cos(F.yaw) * Math.cos(F.pitch));
    const right = new THREE.Vector3(-Math.cos(F.yaw), 0, Math.sin(F.yaw));
    const v = new THREE.Vector3();
    if (k.has('w') || k.has('arrowup')) v.add(fwd);
    if (k.has('s') || k.has('arrowdown')) v.sub(fwd);
    if (k.has('d') || k.has('arrowright')) v.add(right);
    if (k.has('a') || k.has('arrowleft')) v.sub(right);
    if (k.has('e') || k.has(' ') || k.has('pageup')) v.y += 1;
    if (k.has('q') || k.has('pagedown')) v.y -= 1;
    const boost = k.has('shift') ? 4 : 1;
    if (v.lengthSq() > 0) F.pos.addScaledVector(v.normalize(), F.speed * boost * dt);
    F.pos.y = Math.max(this.world.groundY(F.pos.x, F.pos.z) + 0.8, Math.min(2500, F.pos.y));
    const cam = this.camera;
    cam.position.copy(F.pos);
    cam.lookAt(F.pos.clone().add(fwd));
    if (cam.fov !== 62 || cam.near !== 0.3) {
      cam.fov = 62;
      cam.near = 0.3;
      cam.updateProjectionMatrix();
    }
    this._setGlass(true);
    // keep the world alive: water, crowd, smoke
    if (this.water) this.water.material.uniforms.time.value += dt * 0.6;
    if (this.crowd) this.crowd.time.value += dt;
    this.fx.update(dt, [this.playerMesh, ...this.aiMeshes]);
    this.fx.setViewport(this.renderer.domElement.height, cam.fov);
  }

  _setGlass(visible) {
    if (this._glassVisible === visible) return;
    this._glassVisible = visible;
    this.playerMesh.traverse((m) => {
      if (m.userData.glass) m.visible = visible;
    });
  }

  _updateCamera(dt) {
    const P = this.player;
    const L = this.look;
    const cam = this.camera;
    // released: drift back behind the car after a moment
    L.idle += dt;
    if (!L.dragging && L.idle > 1.2) {
      const k = 1 - Math.exp(-dt * 2.5);
      L.yaw -= Math.atan2(Math.sin(L.yaw), Math.cos(L.yaw)) * k;
      L.pitch -= L.pitch * k;
    }
    // impact shake decays smoothly
    if (P.lastHit > 3) this.shakeAmp = Math.max(this.shakeAmp, Math.min(0.35, P.lastHit * 0.02));
    this.shakeAmp *= Math.exp(-dt * 7);

    const h = P.h + L.yaw;
    const fx = Math.sin(h);
    const fz = Math.cos(h);
    if (!this._camPos) this._camPos = new THREE.Vector3(P.x - fx * 9, 4, P.z - fz * 9);
    let look;
    const inCar = this.camMode === 1;
    this._setGlass(!inCar); // the car's own tinted glass would darken the view from the seat
    const near = inCar ? 0.05 : 0.3;
    if (cam.near !== near) {
      cam.near = near;
      cam.updateProjectionMatrix();
    }
    if (inCar) {
      // driver's seat: mouse looks around from the driver's eye point
      const pm = this.playerMesh;
      pm.updateMatrixWorld();
      const eye = pm.userData.eye ?? new THREE.Vector3(0, 1.18, 0.2);
      this._camPos.copy(eye).applyMatrix4(pm.matrixWorld);
      const dir = new THREE.Vector3(Math.sin(L.yaw), -L.pitch * 0.4 - 0.03, Math.cos(L.yaw)).normalize();
      look = this._camPos.clone().add(dir.applyQuaternion(pm.quaternion).multiplyScalar(20));
    } else {
      const heli = this.camMode === 2;
      const dist = (heli ? 48 : 8.2) * L.zoom;
      const el = (heli ? 0.85 : 0.33) + L.pitch;
      const desired = new THREE.Vector3(
        P.x - fx * Math.cos(el) * dist,
        Math.max(0.8, Math.sin(el) * dist + 0.8),
        P.z - fz * Math.cos(el) * dist
      );
      // follow tightly while orbiting so the drag feels direct
      const rate = L.dragging || L.idle < 0.3 ? 20 : heli ? 2.5 : 7;
      this._camPos.lerp(desired, 1 - Math.exp(-dt * rate));
      look = new THREE.Vector3(P.x + Math.sin(P.h) * (heli ? 8 : 3), 1.0, P.z + Math.cos(P.h) * (heli ? 8 : 3));
    }
    cam.position.copy(this._camPos);
    if (this.shakeAmp > 0.01) {
      const t = performance.now() * 0.05;
      cam.position.x += Math.sin(t * 1.7) * this.shakeAmp;
      cam.position.y += Math.sin(t * 2.3) * this.shakeAmp * 0.6;
    }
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
      lap: Math.min(this.laps, Math.max(1, this.lapsDone.player + 1)),
      laps: this.laps,
      raceTime: this.raceTime,
      mirror: this.opts.mirror && !this.free.on && this.camMode !== 2,
      layout: this.T.key,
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
    const pr = this.renderer.getPixelRatio();
    this.composer?.setPixelRatio(pr);
    this.composer?.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  destroy() {
    cancelAnimationFrame(this._raf);
    window.removeEventListener('resize', this._resize);
    window.removeEventListener('keydown', this._kd);
    window.removeEventListener('keyup', this._ku);
    const c = this.canvas;
    c.removeEventListener('pointerdown', this._pd);
    c.removeEventListener('pointermove', this._pm);
    c.removeEventListener('pointerup', this._pu);
    c.removeEventListener('pointercancel', this._pu);
    c.removeEventListener('wheel', this._wh);
    c.removeEventListener('dblclick', this._dbl);
    c.removeEventListener('contextmenu', this._ctx);
    this.audio?.close();
    this.fx?.dispose();
    this.composer?.dispose();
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
