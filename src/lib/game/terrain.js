// src/lib/game/terrain.js  [codebase: waterfront-racer]
// Real ground heights.
//  • Central city: LINZ Wellington City LiDAR 1 m DEM (2025, CC BY 4.0), sampled at ~4.7 m in the
//    wellington-world repo and copied to static/terrain/cbd-dem.json (decimetres).
//  • Everything else (Mt Victoria, Kelburn, the hills round the harbour, and the far hills — Kaukau,
//    the Hutt hills, Eastbourne, the Orongorongos): height tiles fetched live in the browser.
//    Mapbox Terrain-DEM when a public token is set (VITE_MAPBOX_TOKEN in .env, or the menu);
//    otherwise the free AWS Terrain Tiles (no token; NZ heights from LINZ's 8 m DEM).
// Heights are metres above sea level; the game's ground (y = 0) is the waterfront, ~2.5 m above it.
import { GEO } from './geodata.js';

const LON0 = GEO.origin.lon;
const LAT0 = GEO.origin.lat;
const M_LAT = 111132;
const M_LON = 111320 * Math.cos((LAT0 * Math.PI) / 180);
const COS = Math.cos(GEO.rot);
const SIN = Math.sin(GEO.rot);

/** world (x, z) → wellington-world legacy local metres (east, south) */
export function toLocal(x, z) {
  return [COS * x - SIN * z + GEO.t[0], SIN * x + COS * z + GEO.t[1]];
}
/** world (x, z) → longitude / latitude */
export function toLonLat(x, z) {
  const [lx, lz] = toLocal(x, z);
  return [LON0 + lx / M_LON, LAT0 - lz / M_LAT];
}

// the near area: the harbour basin and the hills round the city (detailed tiles)
const EXTENT = { minX: -3200, maxX: 4800, minZ: -4200, maxZ: 3600 };
// the far ring: everything you can see from the waterfront — Kaukau, the Hutt hills, Eastbourne,
// the Orongorongos, Miramar (coarse tiles, seen through haze)
const FAR = { minX: -22000, maxX: 24000, minZ: -26000, maxZ: 16000 };
const NEAR_Z = 14;
const FAR_Z = 11;

// Height tile sources, tried in order. Both are fetched by the browser, never stored in the repo.
//  • Mapbox Terrain-DEM (needs a public token)
//  • AWS Terrain Tiles / Mapzen "terrarium" (free, no token; NZ comes from LINZ's 8 m DEM)
const MAPBOX_URL = 'https://api.mapbox.com/v4/mapbox.mapbox-terrain-dem-v1/{z}/{x}/{y}.pngraw?access_token={token}';
const TERRARIUM_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
const decodeMapbox = (r, g, b) => -10000 + (r * 65536 + g * 256 + b) * 0.1;
const decodeTerrarium = (r, g, b) => r * 256 + g + b / 256 - 32768;

function tileXY(lon, lat, z) {
  const n = 2 ** z;
  const r = (lat * Math.PI) / 180;
  return [((lon + 180) / 360) * n, ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n];
}

async function loadDEM() {
  const res = await fetch('/terrain/cbd-dem.json');
  if (!res.ok) throw new Error('cbd-dem.json ' + res.status);
  const d = await res.json();
  const { minX, maxX, minZ, maxZ } = d.bounds;
  const cols = d.columns;
  const rows = d.rows;
  const data = Float32Array.from(d.dm, (v) => (v == null ? NaN : v / 10));
  return {
    bounds: d.bounds,
    /** metres above sea level at legacy local (lx, lz), or null outside */
    at(lx, lz) {
      if (lx < minX || lx > maxX || lz < minZ || lz > maxZ) return null;
      const fx = ((lx - minX) / (maxX - minX)) * (cols - 1);
      const fz = ((lz - minZ) / (maxZ - minZ)) * (rows - 1);
      const x0 = Math.min(cols - 2, Math.floor(fx));
      const z0 = Math.min(rows - 2, Math.floor(fz));
      const tx = fx - x0;
      const tz = fz - z0;
      const g = (c, r) => data[r * cols + c];
      const v = (g(x0, z0) * (1 - tx) + g(x0 + 1, z0) * tx) * (1 - tz) + (g(x0, z0 + 1) * (1 - tx) + g(x0 + 1, z0 + 1) * tx) * tz;
      return Number.isNaN(v) ? null : v;
    },
    /** 0 at the edge of the LiDAR area, 1 once 60 m inside it */
    weight(lx, lz) {
      const d = Math.min(lx - minX, maxX - lx, lz - minZ, maxZ - lz);
      return Math.max(0, Math.min(1, d / 60));
    }
  };
}

/** Fetch the height tiles covering `ext` at zoom z. Resolves to { at(x, z), count } or rejects. */
async function loadTiles(urlTemplate, decode, Z, ext, token = '') {
  const corners = [
    [ext.minX, ext.minZ],
    [ext.maxX, ext.minZ],
    [ext.maxX, ext.maxZ],
    [ext.minX, ext.maxZ]
  ].map(([x, z]) => tileXY(...toLonLat(x, z), Z));
  const tx0 = Math.floor(Math.min(...corners.map((c) => c[0])));
  const tx1 = Math.floor(Math.max(...corners.map((c) => c[0])));
  const ty0 = Math.floor(Math.min(...corners.map((c) => c[1])));
  const ty1 = Math.floor(Math.max(...corners.map((c) => c[1])));
  const tiles = new Map();
  const jobs = [];
  for (let tx = tx0; tx <= tx1; tx++)
    for (let ty = ty0; ty <= ty1; ty++) {
      const url = urlTemplate.replace('{z}', Z).replace('{x}', tx).replace('{y}', ty).replace('{token}', token);
      jobs.push(
        fetch(url)
          .then((r) => {
            if (!r.ok) throw new Error(`height tile ${Z}/${tx}/${ty}: HTTP ${r.status}`);
            return r.blob();
          })
          .then((b) => createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }))
          .then((img) => {
            const c = new OffscreenCanvas(img.width, img.height);
            const g = c.getContext('2d', { willReadFrequently: true });
            g.drawImage(img, 0, 0);
            const px = g.getImageData(0, 0, img.width, img.height).data;
            const h = new Float32Array(img.width * img.height);
            for (let i = 0; i < h.length; i++) h[i] = decode(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]);
            tiles.set(`${tx},${ty}`, { w: img.width, h: img.height, data: h });
          })
      );
    }
  const results = await Promise.allSettled(jobs);
  const failed = results.filter((r) => r.status === 'rejected');
  if (!tiles.size) throw failed[0]?.reason ?? new Error('no height tiles');
  if (failed.length) console.warn(`${failed.length} height tiles missing`, failed[0].reason);
  return {
    at(x, z) {
      const [fx, fy] = tileXY(...toLonLat(x, z), Z);
      const t = tiles.get(`${Math.floor(fx)},${Math.floor(fy)}`);
      if (!t) return null;
      const px = (fx - Math.floor(fx)) * (t.w - 1);
      const py = (fy - Math.floor(fy)) * (t.h - 1);
      const x0 = Math.floor(px);
      const y0 = Math.floor(py);
      const x1 = Math.min(t.w - 1, x0 + 1);
      const y1 = Math.min(t.h - 1, y0 + 1);
      const ax = px - x0;
      const ay = py - y0;
      const g = (c, r) => t.data[r * t.w + c];
      return (g(x0, y0) * (1 - ax) + g(x1, y0) * ax) * (1 - ay) + (g(x0, y1) * (1 - ax) + g(x1, y1) * ax) * ay;
    },
    count: tiles.size
  };
}

/** Try each source in turn for this area; returns { tiles, source } or null. */
async function firstWorking(sources, Z, ext) {
  for (const s of sources) {
    try {
      return { tiles: await loadTiles(s.url, s.decode, Z, ext, s.token), source: s.name };
    } catch (e) {
      console.warn(`${s.name} heights unavailable`, e);
    }
  }
  return null;
}

/** Stitch Mapbox satellite tiles covering `ext` at zoom Z into one canvas. Resolves to { canvas, uvOf } or rejects. */
async function loadImagery(token, Z, ext) {
  const corners = [
    [ext.minX, ext.minZ],
    [ext.maxX, ext.minZ],
    [ext.maxX, ext.maxZ],
    [ext.minX, ext.maxZ]
  ].map(([x, z]) => tileXY(...toLonLat(x, z), Z));
  const tx0 = Math.floor(Math.min(...corners.map((c) => c[0])));
  const tx1 = Math.floor(Math.max(...corners.map((c) => c[0])));
  const ty0 = Math.floor(Math.min(...corners.map((c) => c[1])));
  const ty1 = Math.floor(Math.max(...corners.map((c) => c[1])));
  const nx = tx1 - tx0 + 1;
  const ny = ty1 - ty0 + 1;
  const T = 256;
  const canvas = document.createElement('canvas');
  canvas.width = nx * T;
  canvas.height = ny * T;
  const g = canvas.getContext('2d');
  g.fillStyle = '#8c8a80';
  g.fillRect(0, 0, canvas.width, canvas.height);
  const jobs = [];
  for (let tx = tx0; tx <= tx1; tx++)
    for (let ty = ty0; ty <= ty1; ty++) {
      const url = `https://api.mapbox.com/v4/mapbox.satellite/${Z}/${tx}/${ty}.jpg90?access_token=${token}`;
      jobs.push(
        fetch(url)
          .then((r) => {
            if (!r.ok) throw new Error(`satellite ${Z}/${tx}/${ty}: HTTP ${r.status}`);
            return r.blob();
          })
          .then((b) => createImageBitmap(b))
          .then((im) => g.drawImage(im, (tx - tx0) * T, (ty - ty0) * T, T, T))
      );
    }
  const res = await Promise.allSettled(jobs);
  const ok = res.filter((r) => r.status === 'fulfilled').length;
  if (!ok) throw res[0]?.reason ?? new Error('no satellite tiles');
  return {
    canvas,
    count: ok,
    /** world (x, z) → texture uv (flipY) */
    uvOf(x, z) {
      const [fx, fy] = tileXY(...toLonLat(x, z), Z);
      return [(fx - tx0) / nx, 1 - (fy - ty0) / ny];
    }
  };
}

let loading = null;
let loadingKey = null;

/**
 * Load the ground model. Resolves to { elevation(x, z), farElevation(x, z), status }.
 * Never rejects: if every source fails, the land there stays flat.
 */
export function loadTerrain({ mapboxToken = '', mapboxUrl = '' } = {}) {
  const token = mapboxToken || import.meta.env.VITE_MAPBOX_TOKEN || import.meta.env.VITE_MAPBOX_ACCESS_TOKEN || '';
  const key = token + '|' + mapboxUrl;
  if (loading && loadingKey === key) return loading;
  loadingKey = key;
  const sources = [];
  if (mapboxUrl || import.meta.env.VITE_TERRAIN_TILES) sources.push({ name: 'custom', url: mapboxUrl || import.meta.env.VITE_TERRAIN_TILES, decode: decodeMapbox, token });
  else if (token) sources.push({ name: 'Mapbox', url: MAPBOX_URL, decode: decodeMapbox, token });
  sources.push({ name: 'AWS Terrain Tiles', url: import.meta.env.VITE_TERRARIUM_TILES || TERRARIUM_URL, decode: decodeTerrarium });
  loading = (async () => {
    const status = { lidar: false, hills: 'loading', source: null, tiles: 0, far: false, satellite: 'no token' };
    const sat = token && typeof document !== 'undefined';
    const [demR, nearR, farR, imgNearR, imgFarR] = await Promise.allSettled([
      loadDEM(),
      firstWorking(sources, NEAR_Z, EXTENT),
      firstWorking(sources, FAR_Z, FAR),
      sat ? loadImagery(token, 15, EXTENT) : Promise.reject(new Error('no token')),
      sat ? loadImagery(token, 12, FAR) : Promise.reject(new Error('no token'))
    ]);
    const imagery = {
      near: imgNearR.status === 'fulfilled' ? imgNearR.value : null,
      far: imgFarR.status === 'fulfilled' ? imgFarR.value : null
    };
    if (sat && !imagery.near) console.warn('Mapbox satellite unavailable', imgNearR.reason);
    status.satellite = imagery.near ? 'on' : sat ? 'failed' : 'no token';
    const dem = demR.status === 'fulfilled' ? demR.value : null;
    if (!dem) console.warn('LiDAR terrain unavailable', demR.reason);
    status.lidar = !!dem;
    const near = nearR.status === 'fulfilled' ? nearR.value : null;
    const far = farR.status === 'fulfilled' ? farR.value : null;
    status.hills = near ? 'ok' : 'unavailable';
    status.source = near?.source ?? far?.source ?? null;
    status.tiles = (near?.tiles.count ?? 0) + (far?.tiles.count ?? 0);
    status.far = !!far;
    // kept for the menu's older wording
    status.mapbox = near?.source === 'Mapbox' ? 'ok' : token ? 'failed' : 'no token';
    const nearAt = (x, z) => near?.tiles.at(x, z) ?? far?.tiles.at(x, z) ?? null;
    return {
      status,
      hasHills: !!(near || far),
      /** metres above sea level at world (x, z), or null where no source covers it */
      elevation(x, z) {
        const [lx, lz] = toLocal(x, z);
        const a = dem?.at(lx, lz) ?? null;
        const b = nearAt(x, z);
        if (a == null) return b;
        if (b == null) return a;
        const w = dem.weight(lx, lz); // feather the LiDAR into the tiles at the edge of the LiDAR area
        return a * w + b * (1 - w);
      },
      /** coarse heights for the far ring */
      farElevation(x, z) {
        return far?.tiles.at(x, z) ?? near?.tiles.at(x, z) ?? null;
      },
      lidarBounds: dem?.bounds ?? null,
      /** Mapbox satellite canvases + uv mappers (null without a token) */
      imagery
    };
  })();
  return loading;
}

export const TERRAIN_FAR = FAR;
export const TERRAIN_EXTENT = EXTENT;
