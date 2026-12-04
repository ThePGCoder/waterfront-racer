<!-- src/routes/+page.svelte  [codebase: waterfront-racer] -->
<script>
  import { onMount, onDestroy } from 'svelte';
  import * as THREE from 'three';
  import { Game } from '$lib/game/Game.js';
  import { MODELS, LIVERIES } from '$lib/game/car.js';
  import { loadCarModels, makeCar } from '$lib/game/carmodels.js';
  import { loadTerrain } from '$lib/game/terrain.js';
  import { YEARS, WINNERS, LAYOUTS, layoutForYear } from '$lib/game/track.js';

  let canvas;
  let mapCanvas;
  let previewCanvas;
  let hud = $state(null);
  let inMenu = $state(true);
  let year = $state(1990);
  let model = $state('m3');
  let game;
  let outline = [];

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

  async function startRace() {
    await carsPromise;
    const terrain = await loadTerrain();
    stopPreview();
    inMenu = false;
    hud = null;
    game?.destroy();
    game = new Game(canvas, (h) => {
      hud = h;
      drawMap(h.map);
    }, { year, model, terrain });
    outline = game.outline();
    setupMap(outline);
    window.__game = game;
  }

  function backToMenu() {
    game?.destroy();
    game = null;
    hud = null;
    inMenu = true;
    requestAnimationFrame(startPreview);
  }

  onMount(() => {
    startPreview();
    const esc = (e) => {
      if (e.key === 'Escape' && !inMenu) backToMenu();
    };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  });
  onDestroy(() => {
    stopPreview();
    game?.destroy();
  });

  const layout = $derived(LAYOUTS[layoutForYear(year)]);
</script>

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
    <div class="tacho">
      <div class="bar" style="width:{Math.min(100, (hud.rpm / hud.redline) * 100)}%" class:red={hud.rpm > hud.redline * 0.9}></div>
    </div>
    <div class="rpm">{hud.rpm} rpm · GEAR {hud.gear}</div>
    {#if hud.boost !== null}
      <div class="boost"><span style="width:{hud.boost * 100}%"></span></div>
    {/if}
    <div class="speed">{hud.speed}<span>km/h</span></div>
    <div class="carname">{hud.car}</div>
  </div>

  <canvas class="map" bind:this={mapCanvas} width={MW} height={MH}></canvas>

  {#if hud.lights >= 0}
    <div class="lights">
      {#each [0, 1, 2, 3, 4] as k}
        <span class:on={k < hud.lights}></span>
      {/each}
    </div>
  {/if}
  {#if hud.message}
    <div class="message">{hud.message}</div>
  {/if}
  {#if hud.state === 'finished'}
    <div class="finish">
      <h2>Chequered flag — P{hud.position}</h2>
      <p>Best lap {fmt(hud.bestLap)}</p>
      <p class="dim"><kbd>Enter</kbd> race again · <kbd>Esc</kbd> menu</p>
    </div>
  {/if}
{/if}

{#if inMenu}
  <div class="menu">
    <header class="hero">
      <nav class="topbar">
        <div class="logo">
          <svg class="flag" viewBox="0 0 64 40" aria-hidden="true">
            <path d="M4 34 L18 6 L60 6 L46 34 Z" fill="none" stroke="#fff" stroke-width="3" />
            {#each [0, 1, 2, 3] as i}
              <rect x={20 + i * 10} y="8" width="5" height="6" fill="#fff" transform="skewX(-26)" />
              <rect x={25 + i * 10} y="14" width="5" height="6" fill="#fff" transform="skewX(-26)" />
              <rect x={20 + i * 10} y="20" width="5" height="6" fill="#fff" transform="skewX(-26)" />
              <rect x={25 + i * 10} y="26" width="5" height="6" fill="#fff" transform="skewX(-26)" />
            {/each}
          </svg>
          <div>
            <b>WATERFRONT 500</b>
            <span>WELLINGTON STREET RACES</span>
          </div>
        </div>
        <div class="navlinks"><span class="on">Race</span><span>Hill Climb</span><span>Port Road</span></div>
      </nav>
      <div class="herotext">
        <p class="eyebrow">— WELLINGTON HARBOUR —</p>
        <h1>STREET RACES</h1>
        <p class="tagline">THE CAPITAL'S ICONIC CIRCUIT</p>
        <p class="pill">JERVOIS QUAY · 1985–1996 · TOURING CARS</p>
      </div>
      <div class="facts">
        <div><b>Wellington Waterfront</b><span>Historic street racing</span></div>
        <div><b>{layout.name}</b><span>{layout.era}</span></div>
        <div><b>Winners {year}</b><span>{WINNERS[year]}</span></div>
      </div>
    </header>

    <section>
      <h3>YEAR</h3>
      <div class="years">
        {#each YEARS as y}
          <button class:sel={y === year} onclick={() => (year = y)}>{y}</button>
        {/each}
      </div>
    </section>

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

    <button class="go" onclick={startRace}>{carsLoaded ? 'RACE →' : 'LOADING CARS…'}</button>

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
            <span>Waterloo Quay and Aotea Quay, through the port gates</span>
          </div>
        </div>
      </div>
    </section>

    <p class="terrain">{terrainStatus || 'Loading terrain…'}</p>
    <p class="keys">
      <kbd>W</kbd>/<kbd>↑</kbd> throttle · <kbd>S</kbd>/<kbd>↓</kbd> brake · <kbd>A</kbd><kbd>D</kbd> steer ·
      <kbd>Space</kbd> handbrake · <kbd>C</kbd> camera · <kbd>R</kbd> reset · <kbd>M</kbd> mute · <kbd>O</kbd> shading · <kbd>P</kbd> 1993 photo · <kbd>F</kbd> free camera (WASD, Q/E, Shift, drag, wheel = speed) ·<kbd>Esc</kbd> menu<br />
      Mouse: drag to look around · wheel to zoom · double-click to recentre
    </p>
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
    overflow: auto;
    background: #0b1424;
    color: #fff;
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 0 0 28px;
    gap: 20px;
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
  }
  .flag {
    width: 58px;
    height: 36px;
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
    gap: 28px;
    font-size: 17px;
  }
  .navlinks span {
    opacity: 0.85;
    padding-bottom: 4px;
  }
  .navlinks .on {
    opacity: 1;
    border-bottom: 3px solid var(--orange);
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
</style>
