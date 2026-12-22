// src/lib/game/Game.js  [codebase: waterfront-racer]
// Owns the renderer, loop, cameras, input, race state and audio.
// new Game(canvas, onHud, { year, model }) — model: 'm3' | 'skyline' | 'sierra'
import * as THREE from 'three';
import { buildScenery } from './scenery.js';
import { animateWheels, PlayerCar, LIVERIES, MODELS } from './car.js';
import { makeCar } from './carmodels.js';
import { AICar } from './ai.js';
import { AudioEngine } from './audio.js';
import { Track, layoutForYear, SAMPLES, TRACK_WIDTH } from './track.js';
import { DamageFX, makeDeformable, repair } from './damage.js';
import { SkidMarks } from './skids.js';
import { CONDITIONS, pickConditions, startFuel, Rain, FUEL_PER_LAP_GP } from './race.js';
import { pitS, pitPosition, pitWidth, PIT_SPEED, pitServicePlan, advancePitService, makePitCrew } from './pitlane.js';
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
  constructor(canvas, onHud, { year = 1990, model = 'm3', terrain = null, layout = null, laps = LAPS, damage = true, collisions = true, mirror = true, skids = true, conditions = 'random', quality = 'high', historicGround = true, groundMode = historicGround?'historic':'reconstructed', streetGuide = false } = {}) {
    this.opts = { damage, collisions, mirror, skids, quality };
    this.condKey = pickConditions(conditions);
    this.cond = CONDITIONS[this.condKey];
    this.laps = Math.max(1, Math.min(20, laps | 0 || LAPS));
    this.canvas = canvas;
    this.onHud = onHud;
    this.year = year;
    this.modelId = model;
    this.keys = new Set();
    this.camMode = 0;
    this.free = { on: false, pos: new THREE.Vector3(), yaw: 0, pitch: 0, speed: 40 };
    this.groundMode = groundMode;
    this.streetGuide = !!streetGuide;
    this.muted = false;
    // mouse look: yaw/pitch offsets around the car, zoom distance
    this.look = { yaw: 0, pitch: 0, zoom: 1, dragging: false, idle: 99, lx: 0, ly: 0 };
    this.shakeAmp = 0;
    this.T = new Track(layout ?? layoutForYear(year));

    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true }));
    r.setPixelRatio(Math.min(window.devicePixelRatio, quality === 'low' ? 1 : quality === 'medium' ? 1.25 : 2));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = this.cond.exposure;

    const scene = (this.scene = new THREE.Scene());
    scene.background = new THREE.Color(this.cond.sky);
    // aerial perspective: distant hills and the far side of the harbour fade into haze
    // fog days use exponential fog (thick and soft); others linear haze over long distances
    scene.fog = this.cond.fogDensity
      ? new THREE.FogExp2(this.cond.fog, this.cond.fogDensity)
      : new THREE.Fog(this.cond.fog, Math.min(700, this.cond.fogFar * 0.15), this.cond.fogFar);
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.3, 45000);

    scene.add((this.hemi = new THREE.HemisphereLight('#dce9f5', '#5f5a4c', this.cond.hemi)));
    const sun = (this.sun = new THREE.DirectionalLight('#fff1d8', this.cond.sun));
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(quality === 'low' ? 1024 : 2048);
    const sc = sun.shadow.camera;
    sc.left = sc.bottom = -90;
    sc.right = sc.top = 90;
    sc.near = 10;
    sc.far = 600;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.6;
    scene.add(sun, sun.target);
    this.sunOffset = new THREE.Vector3(-160, 260, 120);

    const world = buildScenery(scene, this.T, year, terrain, true);
    if(!world.setGroundMode(this.groundMode))this.groundMode='historic';
    this.gantryLights = world.gantryLights;
    this.world = world;
    world.setStreetGuide?.(this.streetGuide);
    this.water = world.water;
    this.sky = world.sky;
    // grey the sky dome to the day's weather
    const su = world.sky?.material?.uniforms;
    if (su && this.condKey !== 'fine') {
      const fog = this.condKey === 'fog';
      const w = new THREE.Color(fog ? this.cond.fog : this.cond.sky);
      const k = fog ? 1 : this.condKey === 'overcast' ? 0.75 : 0.9; // fog: sky = fog colour, no seam
      for (const key of ['top', 'horizon', 'bottom']) su[key]?.value?.lerp?.(w, k);
    }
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
    this.mirrorCam = new THREE.PerspectiveCamera(42, 3.2, 0.5, 900);
    // the mirror is drawn into a small texture every other frame and pasted on as a HUD quad
    this.mirrorRT = new THREE.WebGLRenderTarget(16, 16, { samples: 2 });
    this.mirrorHud = new THREE.Scene();
    this.mirrorQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: this.mirrorRT.texture, toneMapped: false }));
    this.mirrorHud.add(this.mirrorQuad);
    this.mirrorOrtho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.frame = 0;
    // race day: pit box, rain
    this.pit = world.pit;
    this.pitCrew=makePitCrew(scene);
    if (this.cond.rain > 0) this.rain = new Rain(scene, this.cond.rain);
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
    // compile every shader before the first frame (no stutter as new things come into view)
    this.ready = (r.compileAsync ? r.compileAsync(scene, this.camera) : Promise.resolve())
      .catch(() => {})
      .then(() => {
        if (this._dead) return;
        this.clock.getDelta();
        this._raf = requestAnimationFrame(this._loop);
      });
  }

  // ---------------------------------------------------------------- race ---
  resetRace() {
    const T = this.T;
    for (const m of [this.playerMesh, ...(this.aiMeshes ?? [])]) if (m) repair(m);
    this.skids?.clear();
    this.fx?.clearTyreSmoke();
    this._dying = false;
    this.notice = null;
    this._cool = null;
    this.audio?.setVolume?.(1, 0.3);
    if (this.playerMesh) this.playerMesh.position.y = 0;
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
    // fuel and tyres
    const P = this.player;
    P.damage = 0;
    P.fuel = startFuel(this.laps, T.length);
    P.tyres = [1, 1, 1, 1]; // FL FR RL RR
    P.gripMul = this.cond.grip;
    this.pitStop = null;
    this._pitDone=false;
    this.pitService='all';
    this.pitCrew?.update(P,null);
    this.pitCount = 0;
    this._fuelWarned = false;
    this.ais.forEach((ai, k) => {
      ai.tyre = 1;
      ai.pace = Math.sqrt(this.cond.grip);
      // long races: the AI stop once, around half distance (staggered)
      ai.pitLap = this.laps >= 5 ? Math.max(2,Math.min(5,Math.ceil(this.laps/2)+(k%3)-1)) : null;
      ai.pitBay=[0,1,3,4,5][k%5];
      ai.pitPhase=null;
      ai.releaseAt=null;
      ai.pitTimer = 0;
      ai.pitted = false;
      ai.speedCap = null;
      ai.laneOverride = null;
    });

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
      if (k === 'enter' && (this.state === 'finished' || this.state === 'retired')) this.resetRace();
      if (k === 'm') this.toggleMute();
      if (k === 'o') this.useAO = !this.useAO;
      if (k === 'p') this.togglePause();
      if (k === 'h' && !e.repeat) {
        const next=this.groundMode==='mapbox'?'historic':'mapbox';
        if(this.world.setGroundMode(next)){
          this.groundMode=next;
          this.message=next==='mapbox'?'MAPBOX SATELLITE':'RETROLENS AERIAL';
        }else this.message='MAPBOX SATELLITE UNAVAILABLE';
        this.msgTimer=2.5;
      }
      if (k === 'g' && !e.repeat) this.toggleStreetGuide();
      if (k === 'f' && !e.repeat) this.toggleFreeCam();
      this.audio?.resume();
    };
    this._ku = (e) => this.keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', this._kd);
    window.addEventListener('keyup', this._ku);
    // sound off when the window or tab loses focus; back on when it returns (unless paused)
    this._blur = () => {
      this.keys.clear(); // don't keep accelerating with a key 'held' in another window
      this.audio?.ac.suspend();
    };
    this._focus = () => {
      if (!this.paused && !this.free.on && document.visibilityState === 'visible') this.audio?.resume();
    };
    this._vis = () => (document.hidden ? this._blur() : this._focus());
    window.addEventListener('blur', this._blur);
    window.addEventListener('focus', this._focus);
    document.addEventListener('visibilitychange', this._vis);

    // drag (any mouse button) to orbit, wheel to zoom, double-click to recentre
    const L = this.look;
    const touches = new Map();
    this._pd = (e) => {
      touches.set(e.pointerId, [e.clientX, e.clientY]);
      if (touches.size === 2) {
        const [a, b] = [...touches.values()];
        L.pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), zoom: L.zoom, speed: this.free.speed };
      }
      L.dragging = true;
      L.lx = e.clientX;
      L.ly = e.clientY;
      this.canvas.setPointerCapture?.(e.pointerId);
      this.audio?.resume();
    };
    this._pm = (e) => {
      if (!L.dragging) return;
      if (touches.has(e.pointerId)) touches.set(e.pointerId, [e.clientX, e.clientY]);
      if (touches.size === 2 && L.pinch) {
        const [a, b] = [...touches.values()];
        const r = L.pinch.d / Math.max(20, Math.hypot(a[0] - b[0], a[1] - b[1]));
        if (this.free.on) this.free.speed = Math.max(3, Math.min(400, L.pinch.speed / r));
        else L.zoom = Math.max(0.5, Math.min(400, L.pinch.zoom * r * r));
        L.idle = 0;
        return;
      }
      if (this.free.on) {
        this.free.yaw -= (e.clientX - L.lx) * 0.005;
        this.free.pitch = Math.max(-1.5, Math.min(1.5, this.free.pitch - (e.clientY - L.ly) * 0.005));
        L.lx = e.clientX;
        L.ly = e.clientY;
        return;
      }
      L.yaw -= (e.clientX - L.lx) * 0.006;
      L.pitch = Math.max(-0.25, Math.min(1.45, L.pitch + (e.clientY - L.ly) * 0.004));
      L.lx = e.clientX;
      L.ly = e.clientY;
      L.idle = 0;
    };
    this._pu = (e) => {
      touches.delete(e?.pointerId);
      if (touches.size < 2) L.pinch = null;
      if (touches.size) return;
      L.dragging = false;
      L.idle = 0;
    };
    this._wh = (e) => {
      e.preventDefault();
      if (this.free.on) {
        this.free.speed = Math.max(3, Math.min(400, this.free.speed * (e.deltaY > 0 ? 0.85 : 1.18)));
        return;
      }
      // zoom right out over the city while still driving (the car keeps its controls)
      const f = L.zoom > 3 ? 1.22 : 1.12;
      L.zoom = Math.max(0.5, Math.min(400, L.zoom * (e.deltaY > 0 ? f : 1 / f)));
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
    if (Number.isFinite(this.mobileSteer)) inp.steer = this.mobileSteer;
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

  /** pause / resume (P, or the pause button) */
  togglePause(force) {
    this.paused = force ?? !this.paused;
    if (this.paused) this.audio?.ac.suspend();
    else {
      this.audio?.resume();
      this.clock.getDelta(); // don't jump forward by the time spent paused
    }
    this._emitHud();
  }

  toggleStreetGuide() {
    this.streetGuide = !this.streetGuide;
    this.world.setStreetGuide?.(this.streetGuide);
    this._emitHud();
  }

  toggleMute() {
    this.muted = !this.muted;
    this.audio?.setMuted(this.muted);
  }

  // ---------------------------------------------------------------- loop ---
  _loop = () => {
    this._raf = requestAnimationFrame(this._loop);
    // Real time, not frame time: when the frame rate drops, the race used to run in slow motion
    // (each frame was capped at 1/30 s). Now the physics catches up in steps of at most 1/30 s.
    const real = Math.min(this.clock.getDelta(), 0.2);
    this._perf(real);
    if (this.free.on) this._freeStep(real);
    else if (this.paused) this._updateCamera(real); // paused: still free to look and zoom around
    else {
      const n = Math.min(6, Math.ceil(real / (1 / 30)));
      for (let k = 0; k < n; k++) this.step(real / n);
    }
    const dt = real;
    if (this.useAO) this.composer.render(dt);
    else this.renderer.render(this.scene, this.camera);
    if (this.opts.mirror && !this.free.on && this.camMode !== 2) this._renderMirror();
  };

  /** frame-rate watch: shown on the HUD, and graphics stepped down if it stays low */
  _perf(dt) {
    const f = (this.fpsInfo ??= { t: 0, frames: 0, fps: 60, low: 0, stepped: 0 });
    f.t += dt;
    f.frames++;
    if (f.t >= 0.5) {
      f.fps = f.frames / f.t;
      f.t = 0;
      f.frames = 0;
      f.low = f.fps < 28 ? f.low + 0.5 : 0;
      if (f.low >= 3 && f.stepped < 3 && this.state !== 'countdown') {
        f.low = 0;
        f.stepped++;
        const r = this.renderer;
        if (f.stepped === 1 && this.useAO) this.useAO = false;
        else if (r.getPixelRatio() > 1) {
          r.setPixelRatio(1);
          this.resize();
        } else this.opts.mirror = false;
        // stepped down quietly (no message)
      }
    }
  }

  /** Rear-view mirror strip, top centre (the HUD draws its frame at the same place). */
  _renderMirror() {
    const r = this.renderer;
    const W = this.canvas.clientWidth;
    const H = this.canvas.clientHeight;
    const mw = Math.round(Math.min(W * 0.3, 420));
    const mh = Math.round(mw / 3.2);
    const top = W < 700 ? 6 : 12;
    // refresh the mirror image every other frame, at reduced resolution and without re-rendering shadows
    if (this.frame++ % 2 === 0) {
      const scale = this.opts.quality === 'high' ? 1 : 0.6;
      const rw = Math.max(16, Math.round(mw * scale * r.getPixelRatio()));
      const rh = Math.max(16, Math.round(mh * scale * r.getPixelRatio()));
      if (this.mirrorRT.width !== rw || this.mirrorRT.height !== rh) this.mirrorRT.setSize(rw, rh);
      const P = this.player;
      const cam = this.mirrorCam;
      const fx = Math.sin(P.h);
      const fz = Math.cos(P.h);
      cam.position.set(P.x + fx * 0.2, 1.35, P.z + fz * 0.2);
      cam.lookAt(P.x - fx * 30, 0.9, P.z - fz * 30);
      cam.aspect = mw / mh;
      cam.updateProjectionMatrix();
      this.playerMesh.visible = false;
      const shadowAuto = r.shadowMap.autoUpdate;
      r.shadowMap.autoUpdate = false;
      r.setRenderTarget(this.mirrorRT);
      r.render(this.scene, cam);
      r.setRenderTarget(null);
      r.shadowMap.autoUpdate = shadowAuto;
      this.playerMesh.visible = true;
    }
    const auto = r.autoClear;
    r.autoClear = false;
    r.setViewport((W - mw) / 2, H - top - mh, mw, mh);
    r.render(this.mirrorHud, this.mirrorOrtho);
    r.setViewport(0, 0, W, H);
    r.autoClear = auto;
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

    if (this.state === 'finished' || this.state === 'retired') this._coolDown(dt, inp);
    else if (racing) {
      const servicing=this._pitPlayer(dt, inp);
      if(!servicing){
      const w = Math.max(0, ((this.player.damage ?? 0) - 0.6) / 0.4);
      if (w > 0) {
        // bent steering: pulls to one side and twitches
        const t = performance.now() * 0.001;
        inp.steer = Math.max(-1, Math.min(1, inp.steer + (0.12 + Math.sin(t * 5.3) * 0.1) * w));
      }
      this.player.update(dt, inp);
      this._wear(dt, inp);
      }
      this.pitCrew?.update(this.player,this.pitStop);
    } else {
      this.player.steer = inp.steer * 0.5;
      this.player.throttle = inp.throttle; // rev on the grid
    }

    const cars = [
      { dist: this.player.dist, off: T.lateral(this.player.x, this.player.z, this.player.idx), v: this.player.speed },
      ...this.ais.map((a) => ({ dist: a.dist, off: a.off, v: a.v }))
    ];
    if (this.state==='racing') this._pitAI(dt);
    for (const ai of this.ais)
      if ((ai.damage ?? 0) >= 0.999) {
        // wrecked: coast to a stop at the side of the road
        ai.speedCap = Math.max(0, (ai.v ?? 0) - 12 * dt);
        ai.laneOverride = Math.sign(ai.off || 1) * (TRACK_WIDTH / 2 - 1.3);
      }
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
    animateWheels(pm, this.player.speed, this.player.steer, dt, this.player);
    {
      // heavy damage: the body lurches and rocks on bent suspension
      const P = this.player;
      const w = Math.max(0, ((P.damage ?? 0) - 0.6) / 0.4);
      if (w > 0) {
        const t = performance.now() * 0.001;
        const sp = Math.min(1, Math.abs(P.speed) / 20);
        pm.rotation.z += (Math.sin(t * 9.1) * 0.035 + Math.sin(t * 3.7) * 0.025) * w * (0.3 + sp);
        pm.rotation.x = (Math.sin(t * 7.3) * 0.02 + Math.sin(t * 2.1) * 0.015) * w * (0.3 + sp);
        pm.position.y = Math.abs(Math.sin(t * 8.2)) * 0.05 * w * sp;
      } else pm.rotation.x = 0;
      // destroyed: engine dead, the race is over for us once we've rolled to a stop
      if ((P.damage ?? 0) >= 0.999 && this.state === 'racing') {
        if (!this._dying) {
          this._dying = true;
          this.message = 'ENGINE DEAD';
          this.msgTimer = 3;
        }
        if (Math.abs(P.speed) < 0.8) {
          this.state = 'retired';
          this.finalPos = null;
          this.message = '';
        }
      }
    }
    {
      const P = this.player;
      const sliding = this.state === 'racing' && (P.slip > 2 || P.wheelspin > 3);
      if (this.opts.skids) this.skids.track('p', P.x, P.z, P.h, sliding, 0.035, P.burnout);
      if (sliding) this.fx.tyreDust(dt, P, this.cond.rain);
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
    this.rain?.update(dt, this.camera);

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
        wheelspin: this.player.wheelspin,
        burnout: this.player.burnout,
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

  /**
   * After the flag the car drives itself: an easy cool-down roll along the circuit, pulling over
   * to the side and stopping, while the sound fades right down. (Retired: just coast to a stop.)
   */
  _coolDown(dt, inp) {
    const P = this.player;
    const T = this.T;
    const c = (this._cool ??= { t: 0 });
    c.t += dt;
    if (c.t < dt * 1.5) this.audio?.setVolume?.(0.18, 2.5);
    const side = -1; // pull over to the pit side
    const lane = c.t > 6 ? side * (TRACK_WIDTH / 2 - 2) : T.lateral(P.x, P.z, P.idx) * 0.97;
    const ahead = T.pointAt(P.dist + 14, lane);
    let want = Math.atan2(ahead.x - P.x, ahead.z - P.z) - P.h;
    want = Math.atan2(Math.sin(want), Math.cos(want));
    const cruise = this.state === 'retired' ? 0 : c.t < 6 ? 16 : Math.max(0, 16 - (c.t - 6) * 3);
    const v = P.speed;
    inp.steer = Math.max(-1, Math.min(1, -want * 2.2));
    inp.throttle = v < cruise - 1 ? 0.45 : 0;
    inp.brake = v > cruise + 1 ? Math.min(1, (v - cruise) / 10) : cruise === 0 && v > 0.3 ? 0.6 : 0;
    inp.handbrake = false;
    P.update(dt, inp);
    if (cruise === 0 && Math.abs(v) < 0.3) {
      P.vx = P.vz = 0;
    }
  }

  /** fuel burn and tyre wear for the player; grip follows the tyres and the weather */
  _wear(dt, inp) {
    const P = this.player;
    const v = Math.abs(P.speed);
    const burn = ((v * dt * FUEL_PER_LAP_GP) / 3180) * ((0.4 + 0.6 * P.throttle) / 0.82) + (0.01 + P.wheelspin * 0.0015) * dt;
    P.fuel = Math.max(0, P.fuel - burn);
    const c = this.cond.wear;
    const base = 9.4e-6 * v * dt * c;
    const sl = Math.min(P.slip ?? 0, 10) * 7e-4 * dt * c;
    const left = P.steer > 0 ? 1.3 : 0.7; // the outside tyres work harder
    const right = 2 - left;
    const front = sl * (0.5 + Math.abs(P.steer) * 2);
    const spinWear = Math.min(P.wheelspin, 28) * 0.00045 * dt * c;
    const rear = sl * (0.5 + P.throttle * 0.8 + (inp.handbrake ? 1.5 : 0)) + spinWear;
    const frontSpinWear = P.spec.awd && !P.burnout ? spinWear * 0.5 : 0;
    const T = P.tyres;
    T[0] = Math.max(0, T[0] - base - (front + frontSpinWear) * left);
    T[1] = Math.max(0, T[1] - base - (front + frontSpinWear) * right);
    T[2] = Math.max(0, T[2] - base - rear * left);
    T[3] = Math.max(0, T[3] - base - rear * right);
    const avg = (T[0] + T[1] + T[2] + T[3]) / 4;
    P.gripMul = this.cond.grip * (0.8 + 0.2 * avg);
    const perLap = (FUEL_PER_LAP_GP * this.T.length) / 3180;
    const lapsLeft = this.laps - this.lapsDone.player;
    // fuel for the distance still to run (with a small margin)
    const needed = (Math.max(0, this.laps * this.T.length - P.dist) / this.T.length) * perLap * 1.05;
    if (!this._fuelWarned && !this.pitStop && P.fuel < needed) {
      if (lapsLeft > 1 && P.fuel < perLap * 1.1) {
        this._fuelWarned = true; // another lap or more to go: time to stop
        this.notice = { text: 'LOW FUEL · PIT THIS LAP', id: (this.notice?.id ?? 0) + 1 };
      } else if (lapsLeft <= 1) {
        this._fuelWarned = true; // last lap: no stop to make, just a heads-up it'll be close
        this.notice = { text: 'FUEL LOW', id: (this.notice?.id ?? 0) + 1 };
      }
    }
  }

  setPitService(mode) {
    if(!this.pitStop&&['all','fuel','tyres'].includes(mode))this.pitService=mode;
  }
  /** Enter the separate lane, stop in the assigned yellow garage box. */
  _pitPlayer(dt,inp){
    const P=this.player,B=this.pit,T=this.T;
    const pos=pitPosition(B,T,P.dist,T.lateral(P.x,P.z,P.idx));
    const S=this.pitStop;
    if(S){
      P.clearMotion();
      const state=advancePitService(S,dt);
      P.fuel=state.fuel;P.tyres=state.tyres;
      if(state.done){
        if(S.repair){repair(this.playerMesh);P.damage=0;}
        P.gripMul=this.cond.grip*(.8+.2*P.tyres.reduce((a,b)=>a+b,0)/4);
        this.pitStop=null;this._pitDone=true;this._fuelWarned=false;this.pitCount++;
        this.message='GO GO GO!';this.msgTimer=2;
      }
      return true;
    }
    if(!pos.inLane)this._pitDone=false;
    if(pos.inBox&&P.inPit&&!this._pitDone&&Math.hypot(P.vx,P.vz)<.85&&inp.throttle<.25&&this.state==='racing'){
      const heading=T.headingAt(P.dist);
      if(Math.cos(P.h-heading)<.65)return false;
      const remaining=Math.max(0,this.laps*T.length-P.dist);
      this.pitStop=pitServicePlan({fuel:P.fuel,tyres:P.tyres,damage:Math.max(P.damage??0,this.playerMesh.userData.damage??0),remainingDistance:remaining,trackLength:T.length,perLap:FUEL_PER_LAP_GP*T.length/3180,mode:this.pitService});
      P.clearMotion();this.message='';this.msgTimer=0;
      return true;
    }
    return false;
  }
  /** AI uses assigned boxes, speed-controlled entry and exit, and repeat stops
   * for long races, without occupying the player's service stall. */
  _pitAI(dt){
    const B=this.pit,T=this.T,L=T.length;
    for(const ai of this.ais){
      ai.tyre=Math.max(.6,ai.tyre-ai.v*dt*.07*this.cond.wear/L);
      ai.pace=Math.sqrt(this.cond.grip)*(.95+.05*ai.tyre);
      if(!ai.pitLap||(ai.damage??0)>=.999)continue;
      const entry=B.entry+(ai.pitLap-1)*L, end=entry+B.length, box=entry+B.bays[ai.pitBay], d=ai.dist, toBox=box-d;
      if(d<entry-145)continue;
      if(ai.pitPhase==='service'){
        ai.pitTimer-=dt;ai.speedCap=0;ai.v=0;
        if(ai.pitTimer<=0){ai.tyre=1;ai.pitPhase='exit';}
        continue;
      }
      if(ai.pitPhase==='exit'){
        if(d>=end){ai.pitPhase=null;ai.speedCap=null;ai.laneOverride=null;ai.pitLap=ai.pitLap+4<this.laps?ai.pitLap+4:null;}
        else {const s=pitS(B,T,d),taper=s>B.length-24;ai.speedCap=taper?7.5:PIT_SPEED;ai.laneOverride=B.side*(taper?Math.min(7.8,Math.max(2.5,pitWidth(B,T,d+9)-1.35)):7.8);}
        continue;
      }
      if(d>=end){ai.pitLap=ai.pitLap+1<this.laps?ai.pitLap+1:null;ai.speedCap=null;ai.laneOverride=null;continue;}
      if(d<entry){
        ai.pitPhase='approach';ai.laneOverride=B.side*3.6;
        ai.speedCap=Math.sqrt(8**2+2*5.5*(entry-d));continue;
      }
      ai.pitPhase='entry';
      const s=pitS(B,T,d);
      ai.laneOverride=B.side*Math.min(B.offset,Math.max(3.6,pitWidth(B,T,d+5)-1.35));
      ai.speedCap=Math.min(s<24?8:PIT_SPEED,Math.max(.65,Math.sqrt(2*4.5*Math.max(0,toBox-1.0))));
      if(toBox<1.8&&Math.abs(ai.off-B.side*B.offset)<1.3){
        ai.pitPhase='service';ai.pitTimer=11+(ai.pitBay%3)*2.5;ai.v=0;ai.speedCap=0;
      }
      if(toBox<-.8&&ai.pitPhase!=='service'){ai.pitPhase='service';ai.pitTimer=13;ai.v=0;ai.speedCap=0;}
    }
  }

  _collisions(dt) {
    const P = this.player;
    const R = 2.1;
    // Player vs field: a touch, not a shunt. Only the player's car is moved out of the overlap and
    // only its closing speed is taken away (no bounce); the other car isn't pushed off its line.
    // One damage hit per contact, not one per frame.
    for (const ai of this.opts.collisions && !this.pitStop ? this.ais : []) {
      if(!!P.inPit!==(Math.abs(ai.off)>TRACK_WIDTH/2+.15))continue;
      if(P.inPit&&Math.abs(this.T.lateral(P.x,P.z,P.idx)-ai.off)>2.05)continue;
      const dx = P.x - ai.x;
      const dz = P.z - ai.z;
      const d = Math.hypot(dx, dz);
      if (d < R * 2 && d > 0.001) {
        const nx = dx / d;
        const nz = dz / d;
        const push = R * 2 - d;
        P.x += nx * push;
        P.z += nz * push;
        const avx = Math.sin(ai.h) * ai.v;
        const avz = Math.cos(ai.h) * ai.v;
        const rel = (P.vx - avx) * nx + (P.vz - avz) * nz;
        // sparks on every contact: a burst for a hit, a stream while panels rub side by side
        const tx = -nz;
        const tz = nx;
        const slide = Math.abs((P.vx - avx) * tx + (P.vz - avz) * tz);
        const hitSpeed = Math.max(0, -rel);
        this._sparkT = (this._sparkT ?? 0) - dt;
        if ((hitSpeed > 1.2 || slide > 3) && this._sparkT <= 0) {
          this._sparkT = 0.05;
          const mid = new THREE.Vector3((P.x + ai.x) / 2, 0.5, (P.z + ai.z) / 2);
          const sgn = Math.sign((P.vx - avx) * tx + (P.vz - avz) * tz) || 1;
          this.fx.sparks(mid, new THREE.Vector3(-nx, 0, -nz), hitSpeed, slide * 0.5, new THREE.Vector3(-tx * sgn, 0, -tz * sgn));
        }
        if (rel < 0) {
          P.vx -= nx * rel;
          P.vz -= nz * rel;
          const now = this.raceTime;
          if (!ai._lastTouch || now - ai._lastTouch > 0.6) {
            ai._lastTouch = now;
            P.lastHit = Math.max(P.lastHit, Math.abs(rel));
            ai.v *= 0.985; // a scrub of speed for the car that was hit
            if (this.opts.damage && Math.abs(rel) > 2) {
              const k = this.ais.indexOf(ai);
              const mid = new THREE.Vector3((P.x + ai.x) / 2, 0.55, (P.z + ai.z) / 2);
              this.fx.hit(this.playerMesh, mid, new THREE.Vector3(nx, 0, nz), Math.abs(rel));
              this.fx.hit(this.aiMeshes[k], mid, new THREE.Vector3(-nx, 0, -nz), Math.abs(rel));
            }
          }
        }
      }
    }
    // AI vs AI: the car behind just matches speed; it steers round in its own planner
    // (no sideways nudging here — that fought the planner and made close cars wiggle)
    for (let a = 0; a < this.ais.length; a++)
      for (let b = a + 1; b < this.ais.length; b++) {
        const A = this.ais[a];
        const B = this.ais[b];
        if (Math.hypot(A.x - B.x, A.z - B.z) < 4.6) {
          const back = A.dist < B.dist ? A : B;
          const front = back === A ? B : A;
          back.v = Math.min(back.v, front.v * 0.995);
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
    if (!L.dragging && L.idle > 1.2 && L.zoom < 3) {
      const k = 1 - Math.exp(-dt * 2.5);
      L.yaw -= Math.atan2(Math.sin(L.yaw), Math.cos(L.yaw)) * k;
      L.pitch -= L.pitch * k;
    }
    // impact shake decays smoothly
    if (P.lastHit > 9) this.shakeAmp = Math.max(this.shakeAmp, Math.min(0.18, (P.lastHit - 9) * 0.012));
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
    const fov = this.camMode === 1 ? 72 + Math.min(8, Math.abs(P.speed) * 0.12) : 62 + Math.min(16, Math.abs(P.speed) * 0.22);
    // a badly damaged car (60%+) shakes itself to bits: the view judders with speed
    const wob = Math.max(0, ((P.damage ?? 0) - 0.6) / 0.4) * Math.min(1, Math.abs(P.speed) / 25) * (this.camMode === 2 ? 0.3 : 1);
    if (wob > 0) {
      const t2 = performance.now() * 0.001;
      cam.position.y += (Math.sin(t2 * 17) * 0.06 + Math.sin(t2 * 6.3) * 0.08) * wob;
      cam.position.x += Math.sin(t2 * 11.7) * 0.07 * wob;
    }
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
      traction: this.state !== 'racing' ? null : P.burnout ? 'BURNOUT' : P.slip > 3 && P.drift > 0.35 ? 'SLIDING' : P.wheelspin > 4 ? 'WHEELSPIN' : null,
      damage: P.damage ?? 0,
      gear: this.audio?.gear ?? 1,
      rpm: Math.round(this.audio?.rpm ?? 0),
      redline: this.audio?.redline ?? 8000,
      boost: MODELS[this.modelId].turbo ? P.boost : null,
      lap: Math.min(this.laps, Math.max(1, this.lapsDone.player + 1)),
      laps: this.laps,
      raceTime: this.raceTime,
      mirror: this.opts.mirror && !this.free.on && this.camMode !== 2,
      fuel: this.player.fuel,
      fuelPerLap: (FUEL_PER_LAP_GP * this.T.length) / 3180,
      tyres: this.player.tyres,
      conditions: `${this.cond.label} · ${this.cond.temp}`,
      pit: this.pitStop ? { left: Math.max(0, this.pitStop.total - this.pitStop.t), total: this.pitStop.total, tyres: this.pitStop.tyres, repair: this.pitStop.repair, stage:this.pitStop.stage, changed:this.pitStop.changed, fuelTarget:this.pitStop.fuelTo } : null,
      pitGuide: (()=>{const B=this.pit,T=this.T,s=pitS(B,T,P.dist),toEntry=(T.length-s)%T.length;if(this.state!=='racing'||(!P.inPit&&(s>=24&&s<B.length||toEntry>170&&s>B.length)))return null;return {inLane:!!P.inPit,side:B.side>0?'RIGHT':'LEFT',distance:Math.round(P.inPit?B.center-s:toEntry),service:this.pitService,done:this._pitDone,passed:s>B.center+5&&s<B.length};})(),
      pitCount: this.pitCount,
      paused: !!this.paused,
      streetGuide: this.streetGuide,
      notice: this.notice ?? null,
      fps: Math.round(this.fpsInfo?.fps ?? 0),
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
    this._dead = true;
    cancelAnimationFrame(this._raf);
    this.mirrorRT?.dispose();
    window.removeEventListener('resize', this._resize);
    window.removeEventListener('keydown', this._kd);
    window.removeEventListener('keyup', this._ku);
    window.removeEventListener('blur', this._blur);
    window.removeEventListener('focus', this._focus);
    document.removeEventListener('visibilitychange', this._vis);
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
    this.world?.disposeGround?.();
    this.renderer.dispose();
  }
}
