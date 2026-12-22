<!-- src/routes/+page.svelte  [codebase: waterfront-racer] -->
<script>
  import { onMount, onDestroy } from 'svelte';
  import * as THREE from 'three';
  import { Game } from '$lib/game/Game.js';
  import RaceStreetPlan from '$lib/components/RaceStreetPlan.svelte';
  import { MODELS, LIVERIES } from '$lib/game/car.js';
  import { loadCarModels, makeCar } from '$lib/game/carmodels.js';
  import { loadTerrain } from '$lib/game/terrain.js';
  import { CONDITIONS } from '$lib/game/race.js';
  import * as fb from '$lib/firebase.js';
  import { YEARS, WINNERS, LAYOUTS, layoutForYear, Track } from '$lib/game/track.js';

  let canvas;
  let mapCanvas;
  let previewCanvas = $state(null);
  let hud = $state(null);
  let inMenu = $state(true);
  let year = $state(1990);
  let model = $state('m3');
  let game;
  let outline = [];

  // ---------------- menu pages, race settings (kept on this device) ----------------
  let page = $state('race'); // race | setup | controls | leaderboard | credits
  const DEFAULTS = { laps: 3, damage: true, collisions: true, mirror: true, skids: true, shading: true, groundMode: 'historic', streetGuide: false, groundRevision: 2, touch: 'auto', steering: 'tilt', sensitivity: 50, quality: 'auto', conditions: 'random', fps: false, revs: true, dmgMeter: true };
  let settings = $state({ ...DEFAULTS });
  try {
    const saved = JSON.parse(localStorage.getItem('w500-settings') ?? '{}');
    Object.assign(settings, saved);
    // Restore the original map once for existing players too, while leaving
    // their other controls and preferences alone. Subsequent choices persist.
    if (saved?.groundRevision !== DEFAULTS.groundRevision) {
      settings.groundMode = saved?.historicGround === false ? 'reconstructed' : 'historic';
      settings.groundRevision = DEFAULTS.groundRevision;
    }
  } catch {
    /* first visit, or storage blocked */
  }
  $effect(() => {
    const snap = JSON.stringify(settings);
    try {
      localStorage.setItem('w500-settings', snap);
    } catch {
      /* private mode */
    }
  });
  const LAP_OPTIONS = [1, 2, 3, 5, 10];
  // circuit: 'year' = the one raced that year, or any of the three layouts
  let circuit = $state('year');
  const layoutKey = $derived(circuit === 'year' ? layoutForYear(year) : circuit);
  // track map for the home page (sampled centreline, drawn as an SVG path)
  const mapCache = {};
  function trackPath(key) {
    if (mapCache[key]) return mapCache[key];
    const T = new Track(key);
    const pts = [];
    for (let i = 0; i < T.samples.length; i += 4) pts.push(proj(T.samples[i].x, T.samples[i].z));
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const sc = Math.min(280 / (x1 - x0), 380 / (y1 - y0));
    const ox = (300 - (x1 - x0) * sc) / 2;
    const oy = (400 - (y1 - y0) * sc) / 2;
    const P = pts.map(([a, b]) => [ox + (a - x0) * sc, oy + (b - y0) * sc]);
    const d = 'M' + P.map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join('L') + 'Z';
    const lengthKm = (T.length / 1000).toFixed(2);
    return (mapCache[key] = { d, start: P[0], lengthKm, corners: T.corners.length });
  }
  const trackMap = $derived(trackPath(layoutKey));

  // touch controls: on phones and tablets (or forced on/off from the Controls page)
  let coarse = $state(false);
  const showTouch = $derived(settings.touch === 'on' || (settings.touch === 'auto' && coarse));
  let tiltActive = $state(false);
  let tiltMessage = $state('');
  let steeringValue = $state(0);
  let neutral = null;
  let sensorTimer;
  let wheelStart = null;
  function setSteering(value) {
    steeringValue = Math.max(-1, Math.min(1, value));
    if (game) game.mobileSteer = steeringValue;
  }
  function stopSteering() {
    clearTimeout(sensorTimer);
    tiltActive = false;
    neutral = null;
    wheelStart = null;
    steeringValue = 0;
    if (game) game.mobileSteer = undefined;
  }
  function orientation(e) {
    if (!tiltActive || !game || inMenu) return;
    const angle = screen.orientation?.angle ?? window.orientation ?? 0;
    const raw = Math.abs(angle) === 90 ? e.beta * (angle === 90 ? 1 : -1) : e.gamma * (Math.abs(angle) === 180 ? -1 : 1);
    if (e.beta == null || e.gamma == null || !Number.isFinite(raw)) return;
    clearTimeout(sensorTimer);
    if (neutral === null) neutral = raw;
    const delta = ((raw - neutral + 540) % 360) - 180;
    const target = Math.abs(delta) < 3 ? 0 : Math.sign(delta) * (Math.abs(delta) - 3) / Math.max(20, settings.sensitivity * 1.5 - 3);
    setSteering(steeringValue * 0.78 + Math.sign(target) * Math.pow(Math.min(1, Math.abs(target)), 1.45) * 0.22);
    sensorTimer = setTimeout(() => { stopSteering(); tiltMessage = 'Motion unavailable. Use arrows or try again.'; }, 2000);
  }
  async function enableTilt() {
    stopSteering();
    tiltMessage = '';
    try {
      const sensor = window.DeviceOrientationEvent;
      if (!sensor || (typeof sensor.requestPermission === 'function' && await sensor.requestPermission() !== 'granted')) throw new Error('Motion unavailable');
      tiltActive = true;
      sensorTimer = setTimeout(() => { stopSteering(); tiltMessage = 'Motion unavailable. Use arrows or try again.'; }, 2500);
    } catch {
      tiltMessage = 'Motion unavailable. Use arrows or try again.';
    }
  }
  function wheelDown(e) {
    e.currentTarget.setPointerCapture(e.pointerId);
    wheelStart = e.clientX;
    setSteering(0);
  }
  function wheelMove(e) {
    if (wheelStart !== null) setSteering((e.clientX - wheelStart) / 100);
  }
  function wheelUp() {
    wheelStart = null;
    steeringValue = 0;
    if (game) game.mobileSteer = undefined;
  }
  function press(key, down) {
    if (!game) return;
    if (down) game.keys.add(key);
    else game.keys.delete(key);
    game.audio?.resume();
  }
  const tap = (key) => window.dispatchEvent(new KeyboardEvent('keydown', { key }));

  // ---------------- all-time leaderboard (shared when the server has a database) ----------------
  let board = $state({ layout: 'grandprix', laps: 3, rows: [], shared: null, loading: false });
  const localBoard = () => {
    try {
      return JSON.parse(localStorage.getItem('w500-board') ?? '[]');
    } catch {
      return [];
    }
  };
  async function loadBoard() {
    board.loading = true;
    let rows = null;
    try {
      rows = await fb.topScores(board.layout, board.laps);
    } catch (e) {
      console.warn('leaderboard unavailable', e);
    }
    board.shared = rows !== null;
    board.rows =
      rows ??
      localBoard()
        .filter((e) => e.layout === board.layout && e.laps === board.laps)
        .sort((a, b) => a.time_ms - b.time_ms)
        .slice(0, 20);
    board.loading = false;
  }
  $effect(() => {
    if (page === 'leaderboard') {
      void board.layout;
      void board.laps;
      loadBoard();
    }
  });
  // the Leaderboard opens on the circuit and race length you last raced (or have picked)
  let lastRace = null;
  function openPage(id) {
    if (id === 'leaderboard' && page !== 'leaderboard') {
      board.layout = lastRace?.layout ?? layoutKey;
      board.laps = lastRace?.laps ?? settings.laps;
    }
    page = id;
  }
  function showBoard() {
    backToMenu();
    openPage('leaderboard');
  }
  let initials = $state('');
  let submitted = $state(null); // { rank, shared }
  async function submitScore() {
    const ini = initials.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3);
    if (ini.length !== 3 || !hud || saving) return;
    saving = true;
    const entry = { initials: ini, time_ms: Math.round(hud.raceTime * 1000), layout: hud.layout, laps: hud.laps, car: model, year, created_at: new Date().toISOString() };
    lastRace = { layout: entry.layout, laps: entry.laps };
    try {
      const all = localBoard();
      all.push(entry);
      localStorage.setItem('w500-board', JSON.stringify(all.slice(-500)));
      localStorage.setItem('w500-initials', ini);
    } catch {
      /* storage blocked */
    }
    let rank = null;
    let shared = false;
    let err = fb.enabled ? null : '';
    try {
      const { created_at, ...row } = entry;
      void created_at;
      const res = await fb.submitScore(row);
      if (res?.saved) {
        shared = true;
        rank = res.rank; // null if the board can't be counted yet; worked out locally below
        if (res.rank == null) err = fb.lastError;
      }
    } catch (e) {
      err = e.message;
    }
    if (rank == null) rank = 1 + localBoard().filter((e) => e.layout === entry.layout && e.laps === entry.laps && e.time_ms < entry.time_ms).length;
    submitted = { rank, shared, error: err || null };
    saving = false;
  }

  // ---------------- visitor log ----------------
  let visits = $state(null);
  let visitErr = $state('');
  async function logVisit() {
    if (!fb.enabled) return;
    try {
      let vid = localStorage.getItem('w500-vid');
      const first = !vid;
      if (!vid) {
        vid = crypto.randomUUID();
        localStorage.setItem('w500-vid', vid);
      }
      const count = !sessionStorage.getItem('w500-logged');
      sessionStorage.setItem('w500-logged', '1');
      visits = await fb.logVisit(first, count);
    } catch (e) {
      console.warn('visitor counter unavailable', e);
      visitErr = e.message;
    }
  }


  const fmt = (t) => {
    if (t == null) return '--:--.---';
    const m = Math.floor(t / 60);
    return `${m}:${(t % 60).toFixed(3).padStart(6, '0')}`;
  };

  // ---------------- minimap ----------------
  const ROT = -Math.atan2(0.5, 0.866) + Math.PI;
  const proj = (x, z) => [x * Math.cos(ROT) - z * Math.sin(ROT), x * Math.sin(ROT) + z * Math.cos(ROT)];
  const MW = 170;
  const MH = 230;
  let toMap = (x, z) => [0, 0];
  function setupMap(pts) {
    const P = pts.map(([x, z]) => proj(x, z));
    const minX = Math.min(...P.map((p) => p[0]));
    const maxX = Math.max(...P.map((p) => p[0]));
    const minY = Math.min(...P.map((p) => p[1]));
    const maxY = Math.max(...P.map((p) => p[1]));
    const scale = Math.min((MW - 20) / (maxX - minX), (MH - 20) / (maxY - minY));
    const ox = (MW - (maxX - minX) * scale) / 2;
    const oy = (MH - (maxY - minY) * scale) / 2;
    toMap = (x, z) => {
      const [a, b] = proj(x, z);
      return [ox + (a - minX) * scale, oy + (b - minY) * scale];
    };
  }
  function drawMap(cars) {
    if (!mapCanvas) return;
    const g = mapCanvas.getContext('2d');
    g.clearRect(0, 0, MW, MH);
    g.lineJoin = 'round';
    g.beginPath();
    outline.forEach(([x, z], k) => {
      const [u, v] = toMap(x, z);
      k ? g.lineTo(u, v) : g.moveTo(u, v);
    });
    g.closePath();
    g.strokeStyle = 'rgba(255,255,255,0.9)';
    g.lineWidth = 5;
    g.stroke();
    g.strokeStyle = 'rgba(30,30,30,0.9)';
    g.lineWidth = 2.5;
    g.stroke();
    for (const c of [...cars].reverse()) {
      const [u, v] = toMap(c.x, c.z);
      g.fillStyle = c.color;
      g.strokeStyle = c.me ? '#ffd200' : '#000';
      g.lineWidth = c.me ? 2.5 : 1;
      g.beginPath();
      g.arc(u, v, c.me ? 5 : 4, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
  }

  // ---------------- car preview turntable ----------------
  let preview;
  function startPreview() {
    if (!previewCanvas || preview) return;
    const renderer = new THREE.WebGLRenderer({ canvas: previewCanvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight('#ffffff', '#445', 1.6));
    const key = new THREE.DirectionalLight('#fff', 2.2);
    key.position.set(4, 6, 5);
    scene.add(key);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(3.4, 48), new THREE.MeshStandardMaterial({ color: '#2a2f38' }));
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);
    const cam = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
    cam.position.set(5.6, 2.4, 5.6);
    cam.lookAt(0, 0.6, 0);
    preview = { renderer, scene, cam, car: null, shown: null, raf: 0 };
    const loop = () => {
      preview.raf = requestAnimationFrame(loop);
      if (preview.shown !== model) {
        if (preview.car) scene.remove(preview.car);
        preview.car = makeCar(LIVERIES.find((l) => l.model === model));
        scene.add(preview.car);
        preview.shown = model;
      }
      preview.car.rotation.y += 0.008;
      const w = previewCanvas.clientWidth;
      const h = previewCanvas.clientHeight;
      if (previewCanvas.width !== Math.floor(w * renderer.getPixelRatio())) {
        renderer.setSize(w, h, false);
        cam.aspect = w / h;
        cam.updateProjectionMatrix();
      }
      renderer.render(scene, cam);
    };
    loop();
  }
  function stopPreview() {
    if (!preview) return;
    cancelAnimationFrame(preview.raf);
    preview.renderer.dispose();
    preview = null;
  }

  let carsLoaded = $state(false);
  const carsPromise = loadCarModels().then(() => {
    carsLoaded = true;
    if (preview) preview.shown = null; // swap the turntable to the real model
  });

  // real hills: LiDAR for the CBD; Mapbox (VITE_MAPBOX_TOKEN in .env) or free height tiles elsewhere
  let terrainStatus = $state('');
  const terrainText = (st) =>
    `Terrain: ${st.lidar ? 'LINZ LiDAR (CBD)' : 'no LiDAR'} · Hills: ${st.hills === 'ok' ? `${st.source} (${st.tiles} tiles)` : st.hills} · Satellite: ${st.satellite}${st.satellite === 'on' ? ' (© Mapbox © OpenStreetMap)' : ''}`;
  loadTerrain().then((t) => (terrainStatus = terrainText(t.status)));

  let loading = $state('');
  // rev counter dial: 270° sweep, 1000 rpm ticks, red zone above the redline
  const DIAL = { a0: 135, sweep: 270, r: 62 };
  const dialMax = (red) => Math.ceil(red / 1000) * 1000 + 1000;
  const dialPt = (frac, r) => {
    const a = ((DIAL.a0 + DIAL.sweep * frac) * Math.PI) / 180;
    return [75 + Math.cos(a) * r, 75 + Math.sin(a) * r];
  };
  const arcPath = (f0, f1, r) => {
    const [x0, y0] = dialPt(f0, r);
    const [x1, y1] = dialPt(f1, r);
    return `M${x0.toFixed(1)},${y0.toFixed(1)} A${r},${r} 0 ${DIAL.sweep * (f1 - f0) > 180 ? 1 : 0} 1 ${x1.toFixed(1)},${y1.toFixed(1)}`;
  };
  const dmgCol = (d) => (d < 0.25 ? '#3fb950' : d < 0.6 ? '#f2c744' : '#e5484d');
  let saving = $state(false);
  const tyreCol = (t) => (t > 0.7 ? '#3fb950' : t > 0.45 ? '#f2c744' : '#e5484d');
  async function startRace() {
    if (loading) return;
    loading = 'Loading cars…';
    await carsPromise;
    loading = 'Building the circuit…';
    await new Promise((r) => setTimeout(r, 30)); // let the loading screen paint first
    const terrain = await loadTerrain();
    stopPreview();
    const quality = settings.quality === 'auto' ? (coarse ? 'medium' : 'high') : settings.quality;
    inMenu = false;
    hud = null;
    game?.destroy();
    game = new Game(canvas, (h) => {
      hud = h;
      drawMap(h.map);
    }, { year, model, terrain, layout: layoutKey, laps: settings.laps, conditions: settings.conditions, quality, damage: settings.damage, collisions: settings.collisions, mirror: settings.mirror, skids: settings.skids, groundMode: settings.groundMode, streetGuide: settings.streetGuide });
    game.useAO = settings.shading && quality !== 'low';
    loading = 'Warming up…';
    await game.ready;
    loading = '';
    submitted = null;
    try {
      initials = localStorage.getItem('w500-initials') ?? '';
    } catch {
      /* storage blocked */
    }
    outline = game.outline();
    setupMap(outline);
    window.__game = game;
  }

  function backToMenu() {
    stopSteering();
    game?.destroy();
    game = null;
    hud = null;
    inMenu = true;
  }

  // the turntable lives on the Race page only
  $effect(() => {
    if (inMenu && page === 'race' && previewCanvas) startPreview();
    else stopPreview();
  });

  onMount(() => {
    coarse = matchMedia('(pointer: coarse)').matches;
    logVisit();
    const esc = (e) => {
      if (e.key === 'Escape' && !inMenu) backToMenu();
    };
    window.addEventListener('keydown', esc);
    window.addEventListener('deviceorientation', orientation);
    window.addEventListener('blur', stopSteering);
    return () => {
      window.removeEventListener('keydown', esc);
      window.removeEventListener('deviceorientation', orientation);
      window.removeEventListener('blur', stopSteering);
      stopSteering();
    };
  });
  onDestroy(() => {
    stopPreview();
    game?.destroy();
  });

  const layout = $derived(LAYOUTS[layoutForYear(year)]);
</script>

{#snippet raceOptions()}
          <div class="ctl">
            <h3>RACE SETTINGS</h3>
            <div class="toggles">
              {#each [['damage', 'Damage', 'Panels crumple, smoke and fire; a damaged car loses power'], ['collisions', 'Collisions', 'Off: you pass through the other cars'], ['mirror', 'Rear-view mirror', 'Strip at the top of the screen'], ['skids', 'Tyre marks', 'Rubber left on the road when you slide'], ['shading', 'Shading', 'Soft contact shadows (turn off on slow devices)'], ['streetGuide', 'Street reference guide', 'Show historical street traces (cyan/amber) and western modern LINZ centre lines (green); G toggles both during a race'], ['revs', 'Rev counter', 'Dial with gear and red line (off: a slim bar)'], ['dmgMeter', 'Damage meter', 'How hurt the car is, and the power it costs'], ['fps', 'Show frame rate', 'Frames per second, under the speedo']] as [k, label, note]}
                <label class="tog">
                  <input type="checkbox" bind:checked={settings[k]} />
                  <span class="sw" aria-hidden="true"></span>
                  <span><b>{label}</b><small>{note}</small></span>
                </label>
              {/each}
            </div>
            <h3>GRAPHICS QUALITY</h3>
            <div class="years">
              {#each [['auto', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']] as [v, label]}
                <button class:sel={settings.quality === v} onclick={() => (settings.quality = v)}>{label}</button>
              {/each}
            </div>
            <p class="note">Low: lower resolution, smaller shadows, no shading. Auto picks Medium on phones and tablets.</p>
            <h3>GROUND SCENERY</h3>
            <div class="years">
              <button class:sel={settings.groundMode==='historic'} onclick={() => (settings.groundMode='historic')}>Retrolens</button>
              <button class:sel={settings.groundMode==='mapbox'} onclick={() => (settings.groundMode='mapbox')}>Mapbox satellite</button>
              <button class:sel={settings.groundMode==='reconstructed'} onclick={() => (settings.groundMode='reconstructed')}>Reconstructed 3D</button>
            </div>
            <p class="note">Retrolens uses the 1993 aerial and 1988 Chaffers extension. Mapbox shows modern satellite imagery across the circuit. Reconstructed 3D uses period pavement. Buildings remain in all modes. Press H to switch between Retrolens and Mapbox.</p>
            <h3>TOUCH CONTROLS</h3>
            <div class="years">
              {#each [['auto', 'Auto'], ['on', 'Always'], ['off', 'Never']] as [v, label]}
                <button class:sel={settings.touch === v} onclick={() => (settings.touch = v)}>{label}</button>
              {/each}
            </div>
            <h3>MOBILE STEERING</h3>
            <div class="years">
              {#each [['tilt', 'Tilt phone'], ['buttons', 'Buttons'], ['wheel', 'Wheel']] as [v, label]}
                <button class:sel={settings.steering === v} onclick={() => { stopSteering(); settings.steering = v; }}>{label}</button>
              {/each}
            </div>
            {#if settings.steering==='tilt'}<p class="note">Tap enable during a race while holding the phone comfortably to calibrate.</p><label class="note">Tilt range: {settings.sensitivity}° <input type="range" min="25" max="75" step="5" bind:value={settings.sensitivity}/></label>{/if}
            {#if page==='controls'}
              <h3>RACE LENGTH</h3>
              <div class="years">{#each LAP_OPTIONS as n}<button class:sel={settings.laps===n} onclick={()=>settings.laps=n}>{n}</button>{/each}</div>
            {/if}
            <button class="link reset" onclick={() => Object.assign(settings, DEFAULTS)}>Reset to defaults</button>
          </div>
{/snippet}

<canvas bind:this={canvas} class="view"></canvas>

{#if hud && !inMenu}
  <div class="hud tl">
    <div class="pos">P{hud.position}<span>/{hud.cars}</span></div>
    <div class="row"><b>LAP</b> {hud.lap}/{hud.laps}</div>
    <div class="row"><b>TIME</b> {fmt(hud.lapTime)}</div>
    <div class="row dim"><b>LAST</b> {fmt(hud.lastLap)}</div>
    <div class="row dim"><b>BEST</b> {fmt(hud.bestLap)}</div>
    <div class="corner">{hud.corner}</div>
    <div class="track">{hud.track}</div>
  </div>

  <div class="hud br">
    {#if settings.revs}
      {@const max = dialMax(hud.redline)}
      {@const [nx, ny] = dialPt(Math.min(1, hud.rpm / max), DIAL.r - 6)}
      <svg class="dial" viewBox="0 0 150 150" role="img" aria-label="{hud.rpm} rpm, gear {hud.gear}">
        <circle cx="75" cy="75" r="72" fill="rgba(8,18,38,0.7)" stroke="rgba(255,255,255,0.25)" stroke-width="2" />
        <path d={arcPath(0, hud.redline / max, DIAL.r)} stroke="rgba(255,255,255,0.35)" stroke-width="3" fill="none" />
        <path d={arcPath(hud.redline / max, 1, DIAL.r)} stroke="#e5484d" stroke-width="6" fill="none" />
        {#each Array.from({ length: max / 1000 + 1 }, (_, k) => k) as k}
          {@const [x0, y0] = dialPt((k * 1000) / max, DIAL.r - 2)}
          {@const [x1, y1] = dialPt((k * 1000) / max, DIAL.r - 10)}
          {@const [tx, ty] = dialPt((k * 1000) / max, DIAL.r - 21)}
          <line x1={x0} y1={y0} x2={x1} y2={y1} stroke="#fff" stroke-width="2" />
          <text x={tx} y={ty + 4} text-anchor="middle" font-size="11" fill={k * 1000 >= hud.redline ? '#ff8a80' : '#fff'}>{k}</text>
        {/each}
        <line x1="75" y1="75" x2={nx} y2={ny} stroke="#f26b1d" stroke-width="3.5" stroke-linecap="round" />
        <circle cx="75" cy="75" r="6" fill="#f26b1d" />
        <text x="75" y="108" text-anchor="middle" font-size="26" font-weight="900" fill="#ffd200">{hud.gear}</text>
        <text x="75" y="124" text-anchor="middle" font-size="9" fill="#cfd6e0">×1000 RPM</text>
      </svg>
    {:else}
      <div class="tacho">
        <div class="bar" style="width:{Math.min(100, (hud.rpm / hud.redline) * 100)}%" class:red={hud.rpm > hud.redline * 0.9}></div>
      </div>
      <div class="rpm">{hud.rpm} rpm · GEAR {hud.gear}</div>
    {/if}
    {#if hud.boost !== null}
      <div class="boost"><span style="width:{hud.boost * 100}%"></span></div>
    {/if}
    <div class="speed">{hud.speed}<span>km/h</span></div>
    <div class="carname">{hud.car}</div>
    {#if hud.traction}<div class="traction">{hud.traction}</div>{/if}
    {#if settings.fps}<div class="fps" class:slow={hud.fps < 30}>{hud.fps} fps</div>{/if}
  </div>

  <canvas class="map" bind:this={mapCanvas} width={MW} height={MH}></canvas>

  {#if hud.lights >= 0}
    <div class="lights">
      {#each [0, 1, 2, 3, 4] as k}
        <span class:on={k < hud.lights}></span>
      {/each}
    </div>
  {/if}
  {#if hud.notice}
    {#key hud.notice.id}
      <div class="notice" role="status">{hud.notice.text}</div>
    {/key}
  {/if}
  {#if hud.message}
    <div class="message">{hud.message}</div>
  {/if}
  {#if hud.mirror}
    <div class="mirror" aria-hidden="true"></div>
  {/if}
  {#if hud.tyres}
    <div class="hud car-state">
      <div class="gauge">
        <span class="lbl">FUEL</span>
        <div class="fuelbar"><span style="width:{Math.max(0, hud.fuel)}%" class:low={hud.fuel < hud.fuelPerLap * 1.1}></span></div>
        <span class="val">{Math.round(hud.fuel)}% · {(hud.fuel / hud.fuelPerLap).toFixed(1)} laps</span>
      </div>
      <div class="gauge">
        <span class="lbl">TYRES</span>
        <div class="tyres" aria-label="Tyre wear">
          {#each hud.tyres as t}
            <span style="background:{tyreCol(t)}">{Math.round(t * 100)}</span>
          {/each}
        </div>
        {#if hud.pitCount}<span class="val">{hud.pitCount} stop{hud.pitCount > 1 ? 's' : ''}</span>{/if}
      </div>
      {#if settings.dmgMeter}
        <div class="gauge">
          <span class="lbl">DAMAGE</span>
          <div class="fuelbar"><span style="width:{Math.round(hud.damage * 100)}%; background:{dmgCol(hud.damage)}"></span></div>
          <span class="val">{hud.damage >= 0.999 ? 'DESTROYED' : Math.round(hud.damage * 100) + '%' + (hud.damage > 0.05 ? ' · −' + Math.round(85 * hud.damage ** 1.6) + '% power' : '')}</span>
        </div>
      {/if}
      <div class="cond">{hud.conditions}</div>
    </div>
  {/if}
  {#if hud.pit}
    <div class="pitstop">
      <b>{hud.pit.stage}</b>
      <span class="secs">{hud.pit.left.toFixed(1)} s</span>
      <div class="pbar"><span style="width:{(1 - hud.pit.left / hud.pit.total) * 100}%"></span></div>
      <small>Fuel: {Math.round(hud.fuel)}% / {Math.round(hud.pit.fuelTarget)}%{hud.pit.tyres ? ' · Tyres ' + hud.pit.changed + '/4' : ''}{hud.pit.repair ? ' · Repairs' : ''}</small>
    </div>
  {:else if hud.pitGuide}
    <div class="pitguide">
      <b>{hud.pitGuide.done ? 'PIT EXIT · 60 KM/H' : hud.pitGuide.inLane ? hud.pitGuide.passed ? 'BOX PASSED · EXIT' : 'YOUR BOX · ' + Math.max(0,hud.pitGuide.distance) + ' m' : 'PIT ENTRY ' + hud.pitGuide.side + (hud.pitGuide.distance < 170 ? ' · ' + hud.pitGuide.distance + ' m' : '')}</b>
      {#if !hud.pitGuide.done && !hud.pitGuide.passed}
        <small>{hud.pitGuide.inLane ? '60 km/h limiter · stop in yellow bay' : 'Enter the marked lane if you need service'}</small>
        <div class="pitchoices">
          {#each [['all','Full service'],['fuel','Fuel only'],['tyres','Tyres only']] as [id,label]}
            <button class:chosen={hud.pitGuide.service===id} onclick={()=>game?.setPitService(id)}>{label}</button>
          {/each}
        </div>
      {/if}
    </div>
  {/if}
  <button class="menubtn" class:attop={showTouch} onclick={() => game?.togglePause()} aria-label={hud.paused ? 'Resume' : 'Pause'}>{hud.paused ? '▶ Resume' : '❚❚ Pause'}</button>
  {#if hud.paused && hud.state !== 'finished' && hud.state !== 'retired'}
    <div class="pausebox" role="dialog" aria-label="Paused">
      <h2>PAUSED</h2>
      <p class="dim">You can still drag and zoom to look around.</p>
      <button class="go small" onclick={() => game?.togglePause(false)}>Resume</button>
      <button class="ghost" onclick={() => (game?.resetRace(), game?.togglePause(false))}>Restart race</button>
      <button class="ghost" onclick={() => game?.toggleStreetGuide()}>Street guide: {hud.streetGuide ? 'On' : 'Off'}</button>
      <button class="ghost" onclick={backToMenu}>Back to setup</button>
    </div>
  {/if}
  {#if showTouch && hud.state !== 'finished' && hud.state !== 'retired'}
    <div class="touch left mobile-steering" class:standard-steering={settings.steering === 'buttons' || (settings.steering === 'tilt' && !tiltActive)}>
      {#if settings.steering === 'tilt'}
        {#if tiltActive}
          <div class="tilt-guide"><span class="tilt-phone" style:transform={'rotate(' + steeringValue * 28 + 'deg)'}>▯</span><b>Tilt phone to steer</b></div>
          <button class="steer-option" onclick={() => { neutral = null; setSteering(0); }}>Recenter</button>
        {:else}
          <button class="steer-option" onclick={enableTilt}>↶ Tilt phone to steer ↷<small>Tap to enable motion</small></button>
          {#if tiltMessage}<small class="tilt-error">{tiltMessage}</small>{/if}
        {/if}
      {:else if settings.steering === 'wheel'}
        <button class="virtual-wheel" aria-label="Drag steering wheel left or right" style:transform={'rotate(' + steeringValue * 65 + 'deg)'} onpointerdown={wheelDown} onpointermove={wheelMove} onpointerup={wheelUp} onpointercancel={wheelUp} onlostpointercapture={wheelUp}>◉</button>
      {/if}
      {#if !tiltActive && settings.steering !== 'wheel'}
      <button aria-label="Steer left" onpointerdown={() => press('arrowleft', true)} onpointerup={() => press('arrowleft', false)} onpointerleave={() => press('arrowleft', false)} onpointercancel={() => press('arrowleft', false)}>◀</button>
      <button aria-label="Steer right" onpointerdown={() => press('arrowright', true)} onpointerup={() => press('arrowright', false)} onpointerleave={() => press('arrowright', false)} onpointercancel={() => press('arrowright', false)}>▶</button>
      {/if}
    </div>
    <div class="touch right">
      <button class="small hb" aria-label="Handbrake" onpointerdown={() => press(' ', true)} onpointerup={() => press(' ', false)} onpointerleave={() => press(' ', false)} onpointercancel={() => press(' ', false)}>HB</button>
      <button class="brake" aria-label="Brake, hold to reverse" onpointerdown={() => press('arrowdown', true)} onpointerup={() => press('arrowdown', false)} onpointerleave={() => press('arrowdown', false)} onpointercancel={() => press('arrowdown', false)}>BRAKE<small>REVERSE</small></button>
      <button class="gas" aria-label="Accelerate" onpointerdown={() => press('arrowup', true)} onpointerup={() => press('arrowup', false)} onpointerleave={() => press('arrowup', false)} onpointercancel={() => press('arrowup', false)}>GAS</button>
    </div>
    <div class="touch top">
      <button class="steer-option" onclick={() => { stopSteering(); settings.steering = settings.steering === 'tilt' ? 'buttons' : settings.steering === 'buttons' ? 'wheel' : 'tilt'; }}>{settings.steering === 'tilt' ? 'TILT' : settings.steering === 'buttons' ? 'ARROWS' : 'WHEEL'}</button>
      <button aria-label="Change camera" onclick={() => tap('c')}>CAM</button>
      <button aria-label="Reset car to track" onclick={() => tap('r')}>RESET</button>
    </div>
  {/if}
  {#if hud.state === 'retired'}
    <div class="finish">
      <h2>Retired — car destroyed</h2>
      <p>The engine's dead. Out after {fmt(hud.raceTime)}.</p>
      <p class="dim">
        <button class="link" onclick={() => tap('Enter')}>Race again</button> ·
        <button class="link" onclick={backToMenu}>Menu</button>
      </p>
    </div>
  {/if}
  {#if hud.state === 'finished'}
    <div class="finish">
      <h2>Chequered flag — P{hud.position}</h2>
      <p>Race {fmt(hud.raceTime)} · best lap {fmt(hud.bestLap)} · {hud.laps} {hud.laps === 1 ? 'lap' : 'laps'}</p>
      {#if submitted}
        <p><b>#{submitted.rank}</b> {submitted.shared ? 'on the all-time leaderboard' : 'on this device'}</p>
        {#if submitted.error && !submitted.shared}<p class="dim small">Saved on this device only. Firebase: {submitted.error}</p>{/if}
        {#if submitted.error && submitted.shared}<p class="dim small">Saved to the all-time board (rank shown is this device's: {submitted.error})</p>{/if}
      {:else}
        <form class="initials" onsubmit={(e) => (e.preventDefault(), submitScore())}>
          <label for="ini">Your initials</label>
          <!-- svelte-ignore a11y_autofocus -->
          <input id="ini" maxlength="3" autofocus bind:value={initials} oninput={() => (initials = initials.toUpperCase().replace(/[^A-Z]/g, ''))} onkeydown={(e) => e.stopPropagation()} autocomplete="off" />
          <button type="submit" disabled={initials.length !== 3 || saving}>{saving ? 'Saving…' : 'Save time'}</button>
        </form>
      {/if}
      <p class="dim">
        <button class="link" onclick={() => tap('Enter')}>Race again</button> ·
        <button class="link" onclick={showBoard}>Leaderboard</button> ·
        <button class="link" onclick={backToMenu}>Menu</button>
      </p>
    </div>
  {/if}
{/if}

{#if loading}
  <div class="loading" role="status"><div class="spinner" aria-hidden="true"></div><span>{loading}</span></div>
{/if}

{#if inMenu}
  <div class="menu">
    <header class="hero" class:short={page !== 'race'}>
      <nav class="topbar">
        <button class="logo" onclick={() => (page = 'race')} aria-label="Wellington Street Races — home">
          <img class="wordmark" src="/menu/logo.png" alt="" width="382" height="84" />
        </button>
        <div class="navlinks">
          {#each [['race', 'Race'], ['setup', 'Race setup'], ['controls', 'Controls'], ['leaderboard', 'Leaderboard'], ['credits', 'Credits']] as [id, label]}
            <button class:on={page === id} onclick={() => openPage(id)}>{label}</button>
          {/each}
          <a class="survey-link" href="/survey?review=1">1993 map</a>
        </div>
      </nav>
      {#if page === 'race'}
        <div class="herotext">
          <p class="eyebrow">— WELLINGTON HARBOUR —</p>
          <h1>STREET RACES</h1>
          <p class="tagline">THE CAPITAL'S ICONIC CIRCUIT</p>
          <p class="pill">JERVOIS QUAY · 1985–1996 · TOURING CARS</p>
        </div>
        <div class="facts">
          <div><b>Wellington Waterfront</b><span>Historic street racing</span></div>
          <div><b>{LAYOUTS[layoutKey].name}</b><span>{LAYOUTS[layoutKey].era}</span></div>
          <div><b>Winners {year}</b><span>{WINNERS[year]}</span></div>
        </div>
      {/if}
    </header>

    {#if page === 'race'}
      <div class="racegrid">
        <div class="pickers">
          <section>
            <h3>YEAR</h3>
            <div class="years">
              {#each YEARS as y}
                <button class:sel={y === year} onclick={() => (year = y)}>{y}</button>
              {/each}
            </div>
          </section>
          <section>
            <h3>CIRCUIT</h3>
            <div class="years">
              <button class:sel={circuit === 'year'} onclick={() => (circuit = 'year')}>As raced in {year}</button>
              {#each Object.entries(LAYOUTS) as [key, L]}
                <button class:sel={circuit === key} onclick={() => (circuit = key)}>{L.name} <small>{L.era}</small></button>
              {/each}
            </div>
          </section>
        </div>
        <figure class="trackmap">
          <svg viewBox="0 0 300 400" role="img" aria-label="Map of the {LAYOUTS[layoutKey].name}">
            <path d={trackMap.d} fill="none" stroke="#f26b1d" stroke-width="11" stroke-linejoin="round" opacity="0.35" />
            <path d={trackMap.d} fill="none" stroke="#ffffff" stroke-width="4" stroke-linejoin="round" />
            <circle cx={trackMap.start[0]} cy={trackMap.start[1]} r="7" fill="#f26b1d" stroke="#fff" stroke-width="2" />
          </svg>
          <figcaption><b>{LAYOUTS[layoutKey].name}</b><span>{LAYOUTS[layoutKey].era} · {trackMap.lengthKm} km · {trackMap.corners} named corners</span></figcaption>
        </figure>
      </div>

      <section class="cars">
        <h3>CAR</h3>
        <div class="carrow">
          <div class="cards">
            {#each Object.entries(MODELS) as [id, m]}
              <button class="card" class:sel={id === model} onclick={() => (model = id)}>
                <b>{m.name}</b>
                <span>{LIVERIES.find((l) => l.model === id).name}</span>
                <small>{m.blurb}</small>
              </button>
            {/each}
          </div>
          <canvas class="preview" bind:this={previewCanvas}></canvas>
        </div>
      </section>

      <button class="go" onclick={() => (page = 'setup')}>RACE SETUP →</button>
      <p class="quick">
        {settings.laps} {settings.laps === 1 ? 'lap' : 'laps'} · damage {settings.damage ? 'on' : 'off'} · collisions {settings.collisions ? 'on' : 'off'} ·
        <button class="link" onclick={() => (page = 'setup')}>change in Race setup</button>
      </p>

      <section class="soon">
        <h3>MORE WELLINGTON EVENTS</h3>
        <div class="soonrow">
          <div class="sooncard" style="background-image: url('/menu/hillclimb.jpg')">
            <div class="shade">
              <em>Coming soon</em>
              <p class="eyebrow small">— WELLINGTON —</p>
              <b>HILL <i>CLIMB</i></b>
              <span>Mt Victoria · up Alexandra Road to the lookout, against the clock</span>
            </div>
          </div>
          <div class="sooncard" style="background-image: url('/menu/portroad.jpg')">
            <div class="shade">
              <em>Coming soon</em>
              <p class="eyebrow small">— WELLINGTON —</p>
              <b>PORT <i>ROAD</i></b>
              <span>Port Road Drags, Seaview, Lower Hutt</span>
            </div>
          </div>
        </div>
      </section>
    {:else if page === 'setup'}
      <section class="panel setup-panel">
        <div class="setup-heading">
          <div><h2>Race setup</h2><p class="dim">{year} · {LAYOUTS[layoutKey].name} · {MODELS[model].name}</p></div>
          <button class="ghost" onclick={() => (page = 'race')}>← Change car &amp; circuit</button>
        </div>
        <div class="setup-laps">
          <div class="ctl">
            <h3>RACE LENGTH</h3>
            <div class="years">{#each LAP_OPTIONS as n}<button class:sel={settings.laps === n} onclick={() => (settings.laps = n)}>{n} {n === 1 ? 'lap' : 'laps'}</button>{/each}</div>
          </div>
          <div class="ctl">
            <h3>RACE DAY</h3>
            <div class="years"><button class:sel={settings.conditions === 'random'} onclick={() => (settings.conditions = 'random')}>Random</button>{#each Object.entries(CONDITIONS) as [k, c]}<button class:sel={settings.conditions === k} onclick={() => (settings.conditions = k)}>{c.label}</button>{/each}</div>
          </div>
        </div>
        <div class="setup-grid">
          <div class="setup-options">{@render raceOptions()}</div>
          <RaceStreetPlan {year} {layoutKey}/>
        </div>
        <div class="setup-footer">
          <div><b>{settings.laps} {settings.laps === 1 ? 'lap' : 'laps'} · {settings.conditions === 'random' ? 'Random weather' : CONDITIONS[settings.conditions]?.label ?? 'Random weather'}</b><small>{settings.groundMode==='mapbox'?'Mapbox satellite':settings.groundMode==='reconstructed'?'Reconstructed 3D':'Retrolens aerial'} · street guide {settings.streetGuide?'on':'off'}</small></div>
          <button class="go" onclick={startRace} disabled={!!loading}>{carsLoaded ? 'START RACE →' : 'LOAD & START →'}</button>
        </div>
      </section>
    {:else if page === 'controls'}
      <section class="panel">
        <h2>Controls</h2>
        <div class="ctlgrid">
          <div class="ctl">
            <h3>KEYBOARD</h3>
            <dl>
              <dt><kbd>W</kbd> <kbd>↑</kbd></dt><dd>Throttle</dd>
              <dt><kbd>S</kbd> <kbd>↓</kbd></dt><dd>Brake / reverse</dd>
              <dt><kbd>A</kbd> <kbd>D</kbd> <kbd>←</kbd> <kbd>→</kbd></dt><dd>Steer</dd>
              <dt><kbd>Space</kbd></dt><dd>Handbrake / initiate a slide</dd>
              <dt><kbd>W</kbd> + <kbd>S</kbd></dt><dd>Stationary burnout (hold both when stopped)</dd>
              <dt><kbd>W</kbd> + <kbd>Space</kbd> + steer</dt><dd>Rolling burnout / donut</dd>
              <dt><kbd>C</kbd></dt><dd>Change camera</dd>
              <dt><kbd>R</kbd></dt><dd>Put the car back on track</dd>
              <dt><kbd>M</kbd></dt><dd>Mute</dd>
              <dt><kbd>O</kbd></dt><dd>Shading on/off</dd>
              <dt><kbd>P</kbd></dt><dd>Pause</dd>
              <dt><kbd>H</kbd></dt><dd>Switch Mapbox satellite / Retrolens aerial</dd>
              <dt><kbd>G</kbd></dt><dd>Toggle historic and modern LINZ street references</dd>
              <dt><kbd>F</kbd></dt><dd>Free camera (race pauses)</dd>
              <dt><kbd>Enter</kbd></dt><dd>Race again after the flag</dd>
              <dt><kbd>Esc</kbd></dt><dd>Back to the menu</dd>
            </dl>
          </div>
          <div class="ctl">
            <h3>MOUSE</h3>
            <dl>
              <dt>Drag</dt><dd>Look around the car</dd>
              <dt>Wheel</dt><dd>Zoom, right out over the city (you keep driving)</dd>
              <dt>Double-click</dt><dd>Recentre</dd>
            </dl>
            <h3>FREE CAMERA</h3>
            <dl>
              <dt><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></dt><dd>Fly</dd>
              <dt><kbd>Q</kbd> <kbd>E</kbd></dt><dd>Down / up</dd>
              <dt><kbd>Shift</kbd></dt><dd>Faster</dd>
              <dt>Drag · Wheel</dt><dd>Look · flying speed</dd>
            </dl>
            <h3>PHONE &amp; TABLET</h3>
            <dl>
              <dt>◀ ▶</dt><dd>Steer (bottom left)</dd>
              <dt>GAS · BRAKE · HB</dt><dd>Bottom right (hold BRAKE when stopped to reverse)</dd>
              <dt>GAS + BRAKE</dt><dd>Burnout when stopped</dd>
              <dt>GAS + HB + steer</dt><dd>Rolling burnout / donut</dd>
              <dt>CAM · RESET</dt><dd>Left side</dd>
              <dt>Drag · pinch</dt><dd>Look around · zoom in and out</dd>
              <dt>❚❚</dt><dd>Pause</dd>
            </dl>
            <h3>PIT STOPS</h3>
            <p class="note" style="margin:0 0 6px">Follow the PIT IN signs into the separate pit lane. A 60 km/h limiter engages inside. Stop in your yellow bay facing forwards and release the throttle. Select full service, fuel only, or tyres only from the approach panel; watch fuel and individual tyres update as the crew work. Wait for GO, then follow PIT EXIT back to the racing line. Other cars use their own boxes in long races.</p>
            <h3>GAMEPAD</h3>
            <dl>
              <dt>Left stick</dt><dd>Steer</dd>
              <dt>RT · LT · A</dt><dd>Throttle · brake · handbrake</dd>
              <dt>RT + LT</dt><dd>Burnout when stopped</dd>
            </dl>
          </div>
          {@render raceOptions()}
        </div>
      </section>
    {:else if page === 'leaderboard'}
      <section class="panel">
        <h2>All-time leaderboard</h2>
        <p class="note" style="margin-top:-6px">{LAYOUTS[board.layout].name} · {board.laps} {board.laps === 1 ? 'lap' : 'laps'}. Each circuit and race length has its own board.</p>
        <div class="years">
          {#each Object.entries(LAYOUTS) as [key, L]}
            <button class:sel={board.layout === key} onclick={() => (board.layout = key)}>{L.name}</button>
          {/each}
        </div>
        <div class="years" style="margin-top: 8px">
          {#each LAP_OPTIONS as n}
            <button class:sel={board.laps === n} onclick={() => (board.laps = n)}>{n} {n === 1 ? 'lap' : 'laps'}</button>
          {/each}
        </div>
        {#if board.shared === false}
          <p class="note">Showing times saved on this device. {fb.enabled ? 'Firebase: ' + (fb.lastError || 'not reachable') : 'Firebase isn\'t set up on this build (no VITE_FIREBASE_* values).'}</p>
        {/if}
        <table class="board">
          <thead><tr><th>#</th><th>Driver</th><th>Time</th><th>Car</th><th>Year</th><th>Date</th></tr></thead>
          <tbody>
            {#each board.rows as r, k}
              <tr class:podium={k < 3}>
                <td>{k + 1}</td>
                <td class="ini">{r.initials}</td>
                <td class="t">{fmt(r.time_ms / 1000)}</td>
                <td>{MODELS[r.car]?.name ?? r.car}</td>
                <td>{r.year}</td>
                <td>{new Date(r.created_at).toLocaleDateString('en-NZ')}</td>
              </tr>
            {:else}
              <tr><td colspan="6" class="empty">{board.loading ? 'Loading…' : 'No times yet. Finish a race to set one.'}</td></tr>
            {/each}
          </tbody>
        </table>
      </section>
    {:else if page === 'credits'}
      <section class="panel credits">
        <h2>Credits</h2>
        <p class="made">
          Made in Wellington by <a href="https://thepgcoder.co.nz" target="_blank" rel="noopener">thePGCoder.co.nz</a>
        </p>
        <p>
          <a class="fb" href="https://www.facebook.com/profile.php?id=61573896930019" target="_blank" rel="noopener">
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M13.5 21v-7.5h2.5l.4-3h-2.9V8.6c0-.9.3-1.5 1.5-1.5h1.5V4.4c-.3 0-1.2-.1-2.2-.1-2.2 0-3.7 1.3-3.7 3.8v2.4H8v3h2.6V21h2.9z" /></svg>
            Follow on Facebook
          </a>
        </p>
        <h3>MAPS &amp; DATA</h3>
        <ul>
          <li>1988 and 1993 aerial photos: Retrolens / LINZ, CC BY 3.0 NZ</li>
          <li>City ground levels: LINZ 2025 Wellington LiDAR DEM, CC BY 4.0</li>
          <li>Hills: Mapbox Terrain-DEM, or AWS Terrain Tiles (Mapzen, incl. LINZ 8 m DEM)</li>
          <li>Satellite imagery: © Mapbox © OpenStreetMap</li>
          <li>Streets for georeferencing: © OpenStreetMap contributors (ODbL)</li>
        </ul>
        <h3>HISTORY</h3>
        <p class="dim">Circuit layouts and winners from the Wellington 500 street race, Jervois Quay, 1985–1996. Fan-made, not affiliated with any team, manufacturer or event organiser.</p>
      </section>
    {/if}

    <footer class="foot">
      <span class="terrain">{terrainStatus || 'Loading terrain…'}</span>
      {#if visits}
        <span>Visitors: {visits.unique.toLocaleString('en-NZ')} · visits {visits.total.toLocaleString('en-NZ')} · today {visits.today.toLocaleString('en-NZ')}</span>
      {/if}
      <span>Leaderboard: {fb.enabled ? (visits ? 'online' : 'Firebase not reachable' + (visitErr ? ' (' + visitErr + ')' : '')) : 'saved on this device (Firebase not set up in this build)'}</span>
      <span>© thePGCoder</span>
    </footer>
  </div>
{/if}

<style>
  :global(body) {
    font-family: 'Arial Narrow', Arial, sans-serif;
  }
  .view {
    position: fixed;
    inset: 0;
    width: 100vw;
    height: 100vh;
    display: block;
  }
  .hud {
    position: fixed;
    color: #fff;
    text-shadow: 0 2px 3px rgba(0, 0, 0, 0.7);
    pointer-events: none;
    font-style: italic;
  }
  .tl {
    top: 16px;
    left: 20px;
    background: linear-gradient(90deg, rgba(11, 42, 107, 0.85), rgba(11, 42, 107, 0));
    padding: 10px 40px 12px 14px;
    border-left: 5px solid #ffd200;
  }
  .pos {
    font-size: 46px;
    font-weight: 900;
    line-height: 1;
  }
  .pos span {
    font-size: 22px;
    opacity: 0.8;
  }
  .row {
    font-size: 18px;
    font-variant-numeric: tabular-nums;
  }
  .row b {
    display: inline-block;
    width: 52px;
    color: #ffd200;
  }
  .dim {
    opacity: 0.75;
  }
  .corner,
  .track {
    margin-top: 6px;
    font-size: 13px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    opacity: 0.85;
  }
  .track {
    margin-top: 2px;
    font-size: 11px;
    opacity: 0.6;
  }
  .br {
    right: 24px;
    bottom: 20px;
    text-align: right;
    width: 260px;
  }
  .tacho {
    height: 10px;
    background: rgba(0, 0, 0, 0.45);
    border-radius: 5px;
    overflow: hidden;
  }
  .tacho .bar {
    height: 100%;
    background: linear-gradient(90deg, #39d353, #ffd200);
  }
  .tacho .bar.red {
    background: #ff2a2a;
  }
  .rpm {
    font-size: 14px;
    margin-top: 3px;
    color: #ffd200;
    font-variant-numeric: tabular-nums;
  }
  .boost {
    height: 5px;
    margin: 4px 0 0 auto;
    width: 60%;
    background: rgba(0, 0, 0, 0.45);
    border-radius: 3px;
    overflow: hidden;
  }
  .boost span {
    display: block;
    height: 100%;
    background: #5aa9e6;
  }
  .speed {
    font-size: 64px;
    font-weight: 900;
    line-height: 1;
    font-variant-numeric: tabular-nums;
  }
  .speed span {
    font-size: 18px;
    margin-left: 6px;
  }
  .carname {
    font-size: 13px;
    opacity: 0.8;
  }
  .traction {
    color: #ffd200;
    font-size: 12px;
    font-weight: 800;
    letter-spacing: 0.09em;
    margin-top: 4px;
  }
  .map {
    position: fixed;
    right: 16px;
    top: 16px;
    background: rgba(20, 40, 60, 0.45);
    border-radius: 8px;
    pointer-events: none;
  }
  .lights {
    position: fixed;
    top: 22%;
    left: 50%;
    transform: translateX(-50%);
    display: flex;
    gap: 14px;
    padding: 12px 18px;
    background: #15181c;
    border-radius: 10px;
    pointer-events: none;
  }
  .lights span {
    width: 42px;
    height: 42px;
    border-radius: 50%;
    background: #3a0a0a;
  }
  .lights span.on {
    background: #ff2020;
    box-shadow: 0 0 18px #ff2020;
  }
  .message {
    position: fixed;
    top: 30%;
    left: 50%;
    transform: translateX(-50%);
    color: #ffd200;
    font-size: 54px;
    font-weight: 900;
    font-style: italic;
    text-shadow: 0 3px 8px rgba(0, 0, 0, 0.8);
    pointer-events: none;
  }
  .finish {
    position: fixed;
    left: 50%;
    top: 45%;
    transform: translate(-50%, -50%);
    background: rgba(11, 42, 107, 0.9);
    color: #fff;
    padding: 20px 40px;
    border-top: 6px solid #ffd200;
    text-align: center;
  }
  .finish h2 {
    margin: 0 0 6px;
    font-style: italic;
  }

  /* ---------------- menu ---------------- */
  .menu {
    --orange: #f26b1d;
    position: fixed;
    inset: 0;
    overflow-x: hidden;
    overflow-y: auto;
    background: #0b1424;
    color: #fff;
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 0 0 28px;
    gap: 20px;
  }
  .menu > * {
    flex-shrink: 0; /* the menu scrolls; sections keep their natural height */
  }
  .hero {
    position: relative;
    width: 100%;
    min-height: 560px;
    background: linear-gradient(180deg, rgba(8, 18, 38, 0.8) 0%, rgba(8, 18, 38, 0.05) 30%, rgba(8, 18, 38, 0.15) 65%, #0b1424 100%),
      linear-gradient(90deg, rgba(8, 18, 38, 0.75) 0%, rgba(8, 18, 38, 0) 55%),
      url('/menu/hero-touring.jpg') center 62% / cover no-repeat;
    display: flex;
    flex-direction: column;
    border-bottom: 3px solid var(--orange);
  }
  .survey-link {color:#f3a34a;font-size:13px;font-weight:750;text-decoration:none;white-space:nowrap;padding:7px 10px;border:1px solid #f3a34a80;border-radius:5px;}
  .survey-link:hover {background:#f3a34a22;}
  .topbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 16px 32px;
  }
  .logo {
    display: flex;
    align-items: center;
    gap: 10px;
    background: none;
    border: 0;
    color: #fff;
    cursor: pointer;
    font-family: inherit;
    text-align: left;
    padding: 0;
  }
  .words {
    display: flex;
    flex-direction: column;
  }
  .flag {
    width: 64px;
    height: 40px;
    flex: none;
  }
  .wordmark {
    width: 300px;
    height: auto;
    display: block;
  }
  .wm-top {
    font: italic 900 44px 'Arial Black', 'Arial', sans-serif;
    fill: #ffffff;
  }
  .wm-bot {
    font: italic 800 32px 'Arial', sans-serif;
    fill: #f26b1d;
    letter-spacing: 1px;
  }
  @media (max-width: 700px) {
    .wordmark {
      width: 210px;
    }
    .flag {
      width: 48px;
      height: 30px;
    }
  }
  .logo b {
    display: block;
    font-size: 30px;
    font-weight: 900;
    font-style: italic;
    letter-spacing: 0.02em;
    line-height: 1;
  }
  .logo span {
    display: block;
    font-size: 15px;
    font-weight: 900;
    font-style: italic;
    color: var(--orange);
    letter-spacing: 0.14em;
    border-bottom: 2px solid var(--orange);
    padding-bottom: 2px;
  }
  .navlinks {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 28px;
    font-size: 17px;
  }
  .navlinks button {
    background: none;
    border: 0;
    border-bottom: 3px solid transparent;
    color: #fff;
    font: inherit;
    opacity: 0.85;
    padding: 6px 0 4px;
    cursor: pointer;
  }
  .navlinks .on {
    opacity: 1;
    border-bottom-color: var(--orange);
  }
  .hero.short {
    min-height: 0;
    background: #08122a;
  }
  .herotext {
    padding: 30px 48px 0;
  }
  .eyebrow {
    margin: 0;
    letter-spacing: 0.45em;
    font-size: 20px;
    font-style: italic;
  }
  .eyebrow.small {
    font-size: 13px;
    letter-spacing: 0.35em;
  }
  .hero h1 {
    margin: 4px 0 0;
    font-size: clamp(56px, 9vw, 112px);
    font-weight: 900;
    font-style: italic;
    line-height: 0.95;
    text-shadow: 0 4px 18px rgba(0, 0, 0, 0.5);
  }
  .tagline {
    margin: 6px 0 14px;
    letter-spacing: 0.42em;
    font-size: 18px;
    font-style: italic;
  }
  .pill {
    display: inline-block;
    margin: 0;
    background: var(--orange);
    padding: 7px 26px;
    font-weight: 900;
    font-style: italic;
    letter-spacing: 0.2em;
    font-size: 15px;
    clip-path: polygon(4% 0, 100% 0, 96% 100%, 0 100%);
  }
  .facts {
    margin-top: auto;
    display: flex;
    flex-wrap: wrap;
    gap: 0;
    padding: 0 40px 18px;
  }
  .facts div {
    padding: 0 26px;
    border-left: 1px solid rgba(255, 255, 255, 0.35);
    display: flex;
    flex-direction: column;
  }
  .facts div:first-child {
    border-left: 0;
    padding-left: 8px;
  }
  .facts b {
    font-size: 19px;
  }
  .facts span {
    font-size: 14px;
    opacity: 0.85;
    font-style: italic;
  }
  section {
    width: min(1040px, calc(100% - 40px));
  }
  h3 {
    margin: 0 0 10px;
    letter-spacing: 0.3em;
    font-size: 14px;
    font-style: italic;
    color: var(--orange);
  }
  .years {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .years button,
  .card {
    background: rgba(255, 255, 255, 0.06);
    color: #fff;
    border: 1px solid rgba(255, 255, 255, 0.16);
    border-radius: 6px;
    cursor: pointer;
    font-family: inherit;
  }
  .years button {
    padding: 8px 14px;
    font-size: 17px;
    font-weight: 700;
  }
  .sel {
    background: var(--orange) !important;
    color: #fff !important;
    border-color: var(--orange) !important;
  }
  .carrow {
    display: flex;
    gap: 16px;
    align-items: stretch;
    flex-wrap: wrap;
  }
  .cards {
    display: flex;
    flex-direction: column;
    gap: 8px;
    flex: 1 1 340px;
    min-width: 0;
  }
  .card {
    text-align: left;
    padding: 10px 14px;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .card b {
    font-size: 18px;
  }
  .card span {
    font-size: 14px;
    opacity: 0.85;
  }
  .card small {
    font-size: 12px;
    opacity: 0.7;
  }
  .preview {
    flex: 1 1 420px;
    width: 100%;
    min-width: 0;
    max-width: 100%;
    min-height: 260px;
    height: 300px;
    border-radius: 10px;
    background: radial-gradient(circle at 50% 60%, #3b4558, #141922);
  }
  .go {
    background: var(--orange);
    color: #fff;
    border: 0;
    border-radius: 8px;
    padding: 14px 64px;
    font-size: 26px;
    font-weight: 900;
    font-style: italic;
    letter-spacing: 0.08em;
    cursor: pointer;
    font-family: inherit;
    box-shadow: 0 6px 24px rgba(242, 107, 29, 0.35);
  }
  .soonrow {
    display: flex;
    gap: 14px;
    flex-wrap: wrap;
  }
  .sooncard {
    flex: 1 1 320px;
    min-height: 230px;
    border-radius: 10px;
    overflow: hidden;
    background: center / cover no-repeat;
    display: flex;
  }
  .shade {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    gap: 4px;
    padding: 16px 18px;
    background: linear-gradient(90deg, rgba(8, 18, 38, 0.92) 0%, rgba(8, 18, 38, 0.55) 55%, rgba(8, 18, 38, 0.1) 100%);
  }
  .sooncard b {
    font-size: 40px;
    font-weight: 900;
    font-style: italic;
    line-height: 1;
  }
  .sooncard b i {
    color: var(--orange);
  }
  .sooncard span {
    font-size: 14px;
    opacity: 0.9;
    max-width: 300px;
  }
  .sooncard em {
    align-self: flex-start;
    margin-bottom: auto;
    font-style: normal;
    font-size: 12px;
    font-weight: 900;
    letter-spacing: 0.18em;
    text-transform: uppercase;
    color: #fff;
    background: var(--orange);
    border-radius: 4px;
    padding: 4px 10px;
  }
  .terrain {
    margin: 0;
    font-size: 12px;
    opacity: 0.6;
  }
  .keys {
    font-size: 14px;
    opacity: 0.8;
    text-align: center;
    line-height: 2;
  }
  kbd {
    background: #222;
    border: 1px solid #666;
    border-radius: 4px;
    padding: 1px 6px;
    font-size: 13px;
    margin: 0 2px;
  }
  /* ---- race page: pickers + track map ---- */
  .racegrid {
    width: min(1040px, calc(100% - 40px));
    display: flex;
    flex-wrap: wrap;
    gap: 20px;
    align-items: flex-start;
  }
  .pickers {
    flex: 999 1 520px;
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-width: 0;
  }
  .pickers section {
    width: auto;
  }
  .years button small {
    font-weight: 400;
    opacity: 0.75;
    margin-left: 4px;
  }
  .trackmap {
    flex: 1 1 240px;
    max-width: 320px;
    margin: 0;
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: 10px;
    padding: 10px;
  }
  .trackmap svg {
    width: 100%;
    height: auto;
    display: block;
  }
  .trackmap figcaption {
    display: flex;
    flex-direction: column;
    font-size: 14px;
  }
  .trackmap figcaption span {
    opacity: 0.75;
    font-size: 13px;
  }
  .quick {
    margin: -8px 0 0;
    font-size: 13px;
    opacity: 0.75;
  }
  .link {
    background: none;
    border: 0;
    padding: 0;
    color: #ffb27d;
    text-decoration: underline;
    cursor: pointer;
    font: inherit;
  }
  .setup-panel {display:flex;flex-direction:column;gap:16px;padding-bottom:24px}
  .setup-heading {display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap}
  .setup-heading h2 {margin:0}
  .setup-heading p {margin:5px 0 0}
  .setup-heading .ghost {font-size:14px;padding:9px 13px}
  .setup-laps {display:grid;grid-template-columns:1fr 1fr;gap:14px}
  .setup-grid {display:grid;grid-template-columns:minmax(0, .85fr) minmax(0, 1.15fr);gap:16px;align-items:start}
  .setup-options {min-width:0}
  .setup-footer {display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap;position:sticky;bottom:0;z-index:2;background:#0b1424f5;border:1px solid #ffffff25;border-radius:10px;padding:12px}
  .setup-footer b,.setup-footer small {display:block}
  .setup-footer small {font-size:12px;color:#aab9cc;margin-top:4px}
  .setup-footer .go {padding:12px 24px;font-size:20px}
  @media(max-width:740px){.setup-grid,.setup-laps{grid-template-columns:1fr}.setup-footer .go{width:100%}}
  /* ---- controls / leaderboard / credits ---- */
  .panel h2 {
    margin: 0 0 14px;
    font-size: 34px;
    font-style: italic;
    font-weight: 900;
  }
  .ctlgrid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
    gap: 18px;
  }
  .ctl {
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: 10px;
    padding: 16px 18px;
  }
  .ctl h3 {
    margin-top: 14px;
  }
  .ctl h3:first-child {
    margin-top: 0;
  }
  dl {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 6px 14px;
    margin: 0;
    font-size: 15px;
    align-items: center;
  }
  dt {
    white-space: nowrap;
  }
  dd {
    margin: 0;
    opacity: 0.85;
  }
  .toggles {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .tog {
    display: flex;
    gap: 12px;
    align-items: center;
    cursor: pointer;
    min-height: 44px;
  }
  .tog input {
    position: absolute;
    opacity: 0;
    width: 1px;
    height: 1px;
  }
  .sw {
    flex: none;
    width: 46px;
    height: 26px;
    border-radius: 13px;
    background: #3a4152;
    position: relative;
    transition: background 0.15s;
  }
  .sw::after {
    content: '';
    position: absolute;
    top: 3px;
    left: 3px;
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: #fff;
    transition: left 0.15s;
  }
  .tog input:checked + .sw {
    background: var(--orange);
  }
  .tog input:checked + .sw::after {
    left: 23px;
  }
  .tog input:focus-visible + .sw {
    outline: 2px solid #fff;
    outline-offset: 2px;
  }
  .tog b {
    display: block;
    font-size: 15px;
  }
  .tog small {
    display: block;
    font-size: 12px;
    opacity: 0.75;
  }
  .reset {
    margin-top: 14px;
    font-size: 13px;
  }
  .note {
    font-size: 13px;
    opacity: 0.75;
  }
  .board {
    width: 100%;
    margin-top: 14px;
    border-collapse: collapse;
    font-size: 15px;
  }
  .board th {
    text-align: left;
    font-size: 12px;
    letter-spacing: 0.15em;
    color: var(--orange);
    padding: 6px 8px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.2);
  }
  .board td {
    padding: 8px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  }
  .board .ini {
    font-weight: 900;
    letter-spacing: 0.15em;
  }
  .board .t {
    font-variant-numeric: tabular-nums;
  }
  .board .podium td:first-child {
    color: var(--orange);
    font-weight: 900;
  }
  .board .empty {
    opacity: 0.7;
    text-align: center;
    padding: 24px;
  }
  .credits a {
    color: #ffb27d;
  }
  .credits .made {
    font-size: 20px;
    line-height: 1.4;
  }
  @media (max-width: 700px) {
    .panel h2 {
      font-size: 28px;
      margin-bottom: 4px;
    }
    .credits .made {
      font-size: 17px;
    }
    .credits ul,
    .credits .dim {
      font-size: 13px;
    }
  }
  .fb {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    background: #1877f2;
    color: #fff !important;
    text-decoration: none;
    padding: 10px 16px;
    border-radius: 8px;
    font-weight: 700;
  }
  .credits {
    display: flex;
    flex-direction: column;
    gap: 14px;
    max-width: 760px;
  }
  .credits p {
    margin: 0;
  }
  .credits h3 {
    margin: 12px 0 0;
  }
  .credits ul {
    margin: 0;
    padding-left: 18px;
    line-height: 1.55;
    font-size: 14px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .foot {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 18px;
    justify-content: center;
    font-size: 12px;
    opacity: 0.65;
    padding: 0 16px;
    text-align: center;
  }
  /* ---- in race ---- */
  .mirror {
    position: fixed;
    top: 8px;
    left: 50%;
    transform: translateX(-50%);
    width: calc(min(30vw, 420px) + 8px);
    aspect-ratio: 3.2 / 1;
    height: auto;
    min-height: calc((min(30vw, 420px) / 3.2) + 8px);
    border: 4px solid #15171b;
    border-radius: 10px;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.5);
    pointer-events: none;
    box-sizing: border-box;
  }
  .menubtn {
    position: fixed;
    left: 50%;
    bottom: 12px;
    transform: translateX(-50%);
    background: rgba(8, 18, 38, 0.7);
    color: #fff;
    border: 1px solid rgba(255, 255, 255, 0.3);
    border-radius: 6px;
    padding: 8px 14px;
    font: inherit;
    cursor: pointer;
    z-index: 5;
  }
  .touch {
    position: fixed;
    display: flex;
    gap: 12px;
    z-index: 6;
    user-select: none;
    -webkit-user-select: none;
    touch-action: none;
  }
  .touch button {
    width: 84px;
    height: 84px;
    border-radius: 50%;
    border: 2px solid rgba(255, 255, 255, 0.55);
    background: rgba(8, 18, 38, 0.45);
    color: #fff;
    font: inherit;
    font-size: 26px;
    font-weight: 900;
    touch-action: none;
  }
  .touch button:active {
    background: rgba(242, 107, 29, 0.75);
  }
  .touch.left {
    left: 16px;
    bottom: 22px;
  }
  .touch.right {
    right: 16px;
    bottom: 22px;
    display: grid;
    grid-template-columns: auto auto;
    grid-template-areas: 'hb gas' 'brake gas';
    align-items: end;
    justify-items: center;
  }
  .touch.right .hb {
    grid-area: hb;
  }
  .touch.right .brake {
    grid-area: brake;
  }
  .touch.right .gas {
    grid-area: gas;
  }
  .menubtn.attop {
    bottom: auto;
    top: 50%;
    left: auto;
    right: 12px;
    transform: none;
  }
  .touch.right .gas {
    width: 96px;
    height: 120px;
    border-radius: 18px;
    font-size: 18px;
    background: rgba(30, 120, 50, 0.55);
  }
  .touch.right .brake {
    width: 90px;
    height: 90px;
    border-radius: 18px;
    font-size: 16px;
    background: rgba(160, 30, 30, 0.55);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    line-height: 1.1;
  }
  .touch.right .brake small {
    font-size: 10px;
    font-weight: 700;
    opacity: 0.85;
    letter-spacing: 0.08em;
  }
  .touch.right .small,
  .touch.top button {
    width: 64px;
    height: 48px;
    border-radius: 10px;
    font-size: 14px;
  }
  .touch.top {
    left: 12px;
    top: 50%;
    flex-direction: column;
  }
  .initials {
    display: flex;
    gap: 8px;
    align-items: center;
    justify-content: center;
    flex-wrap: wrap;
    margin: 8px 0;
  }
  .initials input {
    width: 90px;
    text-align: center;
    font-size: 26px;
    font-weight: 900;
    letter-spacing: 0.3em;
    text-transform: uppercase;
    padding: 6px;
    border-radius: 6px;
    border: 2px solid #f26b1d;
    background: #0b1424;
    color: #fff;
  }
  .initials button {
    background: #f26b1d;
    color: #fff;
    border: 0;
    border-radius: 6px;
    padding: 10px 16px;
    font: inherit;
    font-weight: 800;
    cursor: pointer;
  }
  .initials button:disabled {
    opacity: 0.5;
  }
  @media (max-width: 700px) {
    .topbar {
      flex-direction: column;
      gap: 10px;
      padding: 12px 16px;
    }
    .navlinks {
      gap: 16px;
      font-size: 15px;
    }
    .herotext {
      padding: 16px 20px 0;
    }
    .eyebrow,
    .tagline {
      font-size: 14px;
      letter-spacing: 0.25em;
    }
    .facts {
      padding: 0 12px 14px;
      gap: 8px;
    }
    .facts div {
      padding: 0 10px;
    }
    .hero {
      min-height: 0;
      background:
        linear-gradient(180deg, rgba(8, 18, 38, 0.85) 0%, rgba(8, 18, 38, 0.55) 45%, rgba(8, 18, 38, 0.92) 100%),
        url('/menu/hero-touring.jpg') center 62% / cover no-repeat;
    }
    .hero h1 {
      font-size: 56px;
      margin-top: 2px;
    }
    .eyebrow {
      font-size: 12px;
      letter-spacing: 0.3em;
    }
    .tagline {
      font-size: 12px;
      letter-spacing: 0.22em;
      margin: 8px 0 12px;
    }
    .facts {
      flex-direction: column;
      gap: 8px;
      margin-top: 20px;
      padding: 0 20px 18px;
    }
    .facts div,
    .facts div:first-child {
      border-left: 3px solid var(--orange);
      padding: 0 0 0 10px;
    }
    .pill {
      font-size: 11px;
      letter-spacing: 0.12em;
      padding: 6px 18px;
    }
    .facts {
      margin-top: 18px;
    }
    .facts b {
      font-size: 15px;
    }
    .facts span {
      font-size: 12px;
    }
    .touch button {
      width: 66px;
      height: 66px;
    }
    .touch.right .gas {
      width: 84px;
      height: 150px;
    }
    .touch.right .brake {
      width: 80px;
      height: 80px;
    }
    .touch.right .small {
      width: 80px;
      height: 56px;
    }
    .touch.left {
      left: 10px;
      gap: 10px;
    }
    .touch.right {
      right: 10px;
      gap: 10px;
    }
  }
  /* small screens in a race: compact HUD, speedo above the touch buttons */
  @media (max-width: 700px), (max-height: 500px) {
    .hud.tl {
      transform: scale(0.62);
      transform-origin: top left;
    }
    .hud.br {
      transform: scale(0.7);
      transform-origin: bottom right;
      bottom: 190px !important;
    }
    .map {
      transform: scale(0.55);
      transform-origin: top right;
    }
    .lights {
      transform: translateX(-50%) scale(0.6) !important;
      transform-origin: top center;
    }
    .mirror {
      top: 6px;
    }
  }
  .car-state {
    top: 214px;
    left: 20px;
    width: 240px !important;
    background: rgba(8, 18, 38, 0.6);
    padding: 8px 12px;
    border-radius: 6px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    width: 220px;
  }
  .gauge {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 12px;
  }
  .gauge .lbl {
    width: 56px;
    font-weight: 800;
    letter-spacing: 0.1em;
    color: #ffd200;
  }
  .gauge .val {
    opacity: 0.85;
    white-space: nowrap;
  }
  .fuelbar {
    flex: 1;
    height: 10px;
    background: rgba(255, 255, 255, 0.15);
    border-radius: 5px;
    overflow: hidden;
  }
  .fuelbar span {
    display: block;
    height: 100%;
    background: #3fb950;
  }
  .fuelbar span.low {
    background: #e5484d;
  }
  .tyres {
    display: grid;
    grid-template-columns: repeat(2, 26px);
    gap: 3px;
  }
  .tyres span {
    font-size: 10px;
    font-weight: 800;
    color: #111;
    text-align: center;
    border-radius: 3px;
    padding: 1px 0;
  }
  .cond {
    font-size: 11px;
    opacity: 0.8;
    font-style: italic;
  }
  .pitstop {
    position: fixed;
    top: 30%;
    left: 50%;
    transform: translateX(-50%);
    background: rgba(8, 18, 38, 0.85);
    border: 2px solid #ffd200;
    border-radius: 10px;
    padding: 14px 26px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    color: #fff;
    z-index: 4;
  }
  .pitguide {position:fixed;left:50%;top:19%;transform:translateX(-50%);z-index:4;background:rgba(8,18,38,.88);color:#fff;border:1px solid #d0ad35;border-radius:8px;padding:8px 12px;text-align:center;display:grid;gap:5px;max-width:94vw;}
  .pitguide b {color:#ffd65b;font-size:14px;letter-spacing:.05em;}
  .pitguide small {font-size:11px;color:#e3e4e6;}
  .pitchoices {display:flex;gap:4px;justify-content:center;}
  .pitchoices button {border:1px solid #48566a;border-radius:4px;background:#152135;color:#eee;padding:5px 8px;font-size:11px;cursor:pointer;white-space:nowrap;}
  .pitchoices button.chosen {border-color:#ffd65b;color:#ffd65b;background:#3b3525;}
  .pitstop b {
    font-size: 26px;
    font-style: italic;
    letter-spacing: 0.1em;
    color: #ffd200;
  }
  .pitstop .secs {
    font-size: 34px;
    font-weight: 900;
    font-variant-numeric: tabular-nums;
  }
  .pbar {
    width: 220px;
    height: 8px;
    background: rgba(255, 255, 255, 0.2);
    border-radius: 4px;
    overflow: hidden;
  }
  .pbar span {
    display: block;
    height: 100%;
    background: #ffd200;
  }
  .loading {
    position: fixed;
    inset: 0;
    z-index: 50;
    background: #0b1424;
    color: #fff;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 16px;
    font-size: 18px;
    font-style: italic;
    letter-spacing: 0.08em;
  }
  .spinner {
    width: 46px;
    height: 46px;
    border-radius: 50%;
    border: 4px solid rgba(255, 255, 255, 0.2);
    border-top-color: #f26b1d;
    animation: spin 0.9s linear infinite;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
  @media (max-width: 700px), (max-height: 500px) {
    .car-state {
      top: 128px;
      left: 10px;
      transform: scale(0.8);
      transform-origin: top left;
    }
  }
  .pausebox {
    position: fixed;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    z-index: 20;
    background: rgba(8, 18, 38, 0.92);
    border: 2px solid #f26b1d;
    border-radius: 12px;
    padding: 22px 30px;
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 10px;
    min-width: 240px;
    text-align: center;
    color: #fff;
  }
  .pausebox h2 {
    margin: 0;
    font-style: italic;
    font-size: 34px;
    letter-spacing: 0.1em;
  }
  .pausebox p {
    margin: 0 0 6px;
    font-size: 13px;
  }
  .go.small {
    font-size: 20px;
    padding: 10px 20px;
  }
  .ghost {
    background: transparent;
    color: #fff;
    border: 1px solid rgba(255, 255, 255, 0.4);
    border-radius: 8px;
    padding: 10px 16px;
    font: inherit;
    cursor: pointer;
  }
  .fps {
    font-size: 12px;
    opacity: 0.8;
  }
  .fps.slow {
    color: #ff8a80;
  }
  .dial {
    width: 150px;
    height: 150px;
    display: block;
    margin-left: auto;
  }
  .dim.small {
    font-size: 12px;
  }
  /* small warnings (low fuel): centred, outlined glow, fades out */
  .notice {
    position: fixed;
    top: 34%;
    left: 50%;
    transform: translateX(-50%);
    padding: 6px 16px;
    border: 2px solid #ffb02e;
    border-radius: 8px;
    color: #ffd27a;
    font-size: 17px;
    font-weight: 800;
    letter-spacing: 0.14em;
    white-space: nowrap;
    background: rgba(8, 18, 38, 0.35);
    text-shadow: 0 0 8px rgba(255, 176, 46, 0.9), 0 0 18px rgba(255, 120, 20, 0.6);
    box-shadow: 0 0 12px rgba(255, 176, 46, 0.65), inset 0 0 10px rgba(255, 176, 46, 0.35);
    pointer-events: none;
    animation: notice-fade 4s ease-out forwards;
    z-index: 4;
  }
  @keyframes notice-fade {
    0% {
      opacity: 0;
      transform: translateX(-50%) scale(0.92);
    }
    8% {
      opacity: 1;
      transform: translateX(-50%) scale(1);
    }
    20%,
    40% {
      box-shadow: 0 0 18px rgba(255, 176, 46, 0.9), inset 0 0 12px rgba(255, 176, 46, 0.45);
    }
    30% {
      box-shadow: 0 0 6px rgba(255, 176, 46, 0.4), inset 0 0 6px rgba(255, 176, 46, 0.2);
    }
    65% {
      opacity: 1;
    }
    100% {
      opacity: 0;
    }
  }
  @media (max-width: 700px) {
    .notice {
      font-size: 13px;
      top: 30%;
    }
  }
  .mobile-steering { flex-wrap: nowrap; align-items: center; }
  .standard-steering > .steer-option, .standard-steering > .tilt-error { position: absolute; bottom: calc(100% + 8px); left: 0; white-space: nowrap; }
  .standard-steering > .tilt-error { bottom: calc(100% + 54px); white-space: normal; width: 170px; }
  .touch.top { top: 42%; }
  @media (max-height: 480px) and (orientation: landscape) { .touch.top { top: 28%; gap: 4px; } .touch.top button { height: 30px; font-size: 10px; } }
  .touch .steer-option { width: auto; height: auto; min-height: 30px; padding: 6px 10px; font-size: 11px; border-radius: 8px; }
  .steer-option small { display: block; font-size: 10px; }
  .tilt-guide { display: flex; align-items: center; gap: 8px; color: white; font-size: 12px; text-shadow: 0 1px 4px black; }
  .tilt-phone { display: inline-block; font-size: 32px; }
  .tilt-error { color: white; background: #222; padding: 4px; }
  .touch .virtual-wheel { width: 84px; height: 84px; border-radius: 50%; font-size: 48px; }
</style>
