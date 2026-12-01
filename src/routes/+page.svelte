<!-- src/routes/+page.svelte  [codebase: waterfront-racer] -->
<script>
  import { onMount } from 'svelte';
  import { Game, trackOutline } from '$lib/game/Game.js';

  let canvas;
  let mapCanvas;
  let hud = $state(null);
  let started = $state(false);
  let game;

  const fmt = (t) => {
    if (t == null) return '--:--.---';
    const m = Math.floor(t / 60);
    const s = (t % 60).toFixed(3).padStart(6, '0');
    return `${m}:${s}`;
  };

  // minimap projection (rotate so Jervois Quay runs up the screen)
  const outline = trackOutline(6);
  const ROT = -Math.atan2(0.5, 0.866) + Math.PI;
  const proj = (x, z) => [x * Math.cos(ROT) - z * Math.sin(ROT), x * Math.sin(ROT) + z * Math.cos(ROT)];
  const P = outline.map(([x, z]) => proj(x, z));
  const minX = Math.min(...P.map((p) => p[0]));
  const maxX = Math.max(...P.map((p) => p[0]));
  const minY = Math.min(...P.map((p) => p[1]));
  const maxY = Math.max(...P.map((p) => p[1]));
  const MW = 170;
  const MH = 220;
  const scale = Math.min((MW - 20) / (maxX - minX), (MH - 20) / (maxY - minY));
  const toMap = (x, z) => {
    const [a, b] = proj(x, z);
    return [10 + (a - minX) * scale, 10 + (b - minY) * scale];
  };

  function drawMap(cars) {
    if (!mapCanvas) return;
    const g = mapCanvas.getContext('2d');
    g.clearRect(0, 0, MW, MH);
    g.lineJoin = 'round';
    g.strokeStyle = 'rgba(255,255,255,0.9)';
    g.lineWidth = 5;
    g.beginPath();
    outline.forEach(([x, z], k) => {
      const [u, v] = toMap(x, z);
      k ? g.lineTo(u, v) : g.moveTo(u, v);
    });
    g.closePath();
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

  onMount(() => {
    game = new Game(canvas, (h) => {
      hud = h;
      drawMap(h.map);
    });
    // handy for poking at things from the console
    window.__game = game;
    return () => game.destroy();
  });
</script>

<canvas bind:this={canvas} class="view"></canvas>

{#if hud}
  <div class="hud tl">
    <div class="pos">P{hud.position}<span>/{hud.cars}</span></div>
    <div class="row"><b>LAP</b> {hud.lap}/{hud.laps}</div>
    <div class="row"><b>TIME</b> {fmt(hud.lapTime)}</div>
    <div class="row dim"><b>LAST</b> {fmt(hud.lastLap)}</div>
    <div class="row dim"><b>BEST</b> {fmt(hud.bestLap)}</div>
    <div class="corner">{hud.corner}</div>
  </div>

  <div class="hud br">
    <div class="speed">{hud.speed}<span>km/h</span></div>
    <div class="gear">GEAR {hud.gear}</div>
  </div>

  <canvas class="map" bind:this={mapCanvas} width="170" height="220"></canvas>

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
      <p class="dim">Press <kbd>Enter</kbd> to race again</p>
    </div>
  {/if}
{/if}

{#if !started}
  <button class="intro" onclick={() => {
    started = true;
    game?.startRace();
  }}>
    <h1>WATERFRONT 500</h1>
    <p class="sub">Wellington street circuit · c. 1996</p>
    <ul>
      <li><kbd>W</kbd>/<kbd>↑</kbd> throttle · <kbd>S</kbd>/<kbd>↓</kbd> brake/reverse</li>
      <li><kbd>A</kbd><kbd>D</kbd>/<kbd>←</kbd><kbd>→</kbd> steer · <kbd>Space</kbd> handbrake</li>
      <li><kbd>C</kbd> camera · <kbd>R</kbd> reset car · <kbd>M</kbd> mute · gamepad works too</li>
    </ul>
    <p class="go">Click to start — wait for the lights</p>
  </button>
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
  .corner {
    margin-top: 6px;
    font-size: 13px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    opacity: 0.85;
  }
  .br {
    right: 24px;
    bottom: 20px;
    text-align: right;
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
  .gear {
    font-size: 18px;
    color: #ffd200;
  }
  .map {
    position: fixed;
    right: 16px;
    top: 16px;
    background: rgba(20, 40, 60, 0.45);
    border-radius: 8px;
    pointer-events: none;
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
  .intro {
    position: fixed;
    inset: 0;
    border: 0;
    cursor: pointer;
    background: radial-gradient(circle at 50% 40%, rgba(11, 42, 107, 0.75), rgba(0, 0, 0, 0.85));
    color: #fff;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    font-family: inherit;
  }
  .intro h1 {
    font-size: 72px;
    font-style: italic;
    margin: 0;
    color: #ffd200;
    letter-spacing: 0.04em;
  }
  .sub {
    margin: 4px 0 20px;
    font-size: 20px;
    opacity: 0.85;
  }
  .intro ul {
    list-style: none;
    padding: 0;
    font-size: 17px;
    line-height: 2;
  }
  .go {
    margin-top: 16px;
    font-size: 20px;
    color: #ffd200;
  }
  kbd {
    background: #222;
    border: 1px solid #666;
    border-radius: 4px;
    padding: 1px 6px;
    font-size: 14px;
    margin: 0 2px;
  }
</style>
