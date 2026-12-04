// src/lib/game/terrain.js  [codebase: waterfront-racer]
// Real ground heights.
//  • Central city: LINZ Wellington City LiDAR 1 m DEM (2025, CC BY 4.0), sampled at ~4.7 m in the
//    wellington-world repo and copied to static/terrain/cbd-dem.json (decimetres).
//  • Everything else (Mt Victoria, Kelburn, the hills round the harbour): Mapbox Terrain-DEM tiles,
//    fetched live in the browser when a public Mapbox token is available (VITE_MAPBOX_TOKEN in .env,
//    or typed into the menu). Without a token the land beyond the LiDAR area stays flat.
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

const MAPBOX_Z = 14;
// the area the game ever shows: the harbour basin and the hills round it
const EXTENT = { minX: -3200, maxX: 4800, minZ: -4200, maxZ: 3600 };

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

async function loadMapbox(token, urlTemplate) {
  const corners = [
    [EXTENT.minX, EXTENT.minZ],
    [EXTENT.maxX, EXTENT.minZ],
    [EXTENT.maxX, EXTENT.maxZ],
    [EXTENT.minX, EXTENT.maxZ]
  ].map(([x, z]) => tileXY(...toLonLat(x, z), MAPBOX_Z));
  const tx0 = Math.floor(Math.min(...corners.map((c) => c[0])));
  const tx1 = Math.floor(Math.max(...corners.map((c) => c[0])));
  const ty0 = Math.floor(Math.min(...corners.map((c) => c[1])));
  const ty1 = Math.floor(Math.max(...corners.map((c) => c[1])));
  const tiles = new Map();
  const jobs = [];
  for (let tx = tx0; tx <= tx1; tx++)
    for (let ty = ty0; ty <= ty1; ty++) {
      const url = urlTemplate.replace('{z}', MAPBOX_Z).replace('{x}', tx).replace('{y}', ty).replace('{token}', token);
      jobs.push(
        fetch(url)
          .then((r) => {
            if (!r.ok) throw new Error(`Mapbox tile ${tx}/${ty}: HTTP ${r.status}`);
            return r.blob();
          })
          .then((b) => createImageBitmap(b))
          .then((img) => {
            const c = new OffscreenCanvas(img.width, img.height);
            const g = c.getContext('2d', { willReadFrequently: true });
            g.drawImage(img, 0, 0);
            const px = g.getImageData(0, 0, img.width, img.height).data;
            const h = new Float32Array(img.width * img.height);
            // Terrain-RGB: height = -10000 + (R·65536 + G·256 + B) · 0.1
            for (let i = 0; i < h.length; i++) h[i] = -10000 + (px[i * 4] * 65536 + px[i * 4 + 1] * 256 + px[i * 4 + 2]) * 0.1;
            tiles.set(`${tx},${ty}`, { w: img.width, h: img.height, data: h });
          })
      );
    }
  const results = await Promise.allSettled(jobs);
  const failed = results.filter((r) => r.status === 'rejected');
  if (!tiles.size) throw failed[0]?.reason ?? new Error('no terrain tiles');
  if (failed.length) console.warn(`${failed.length} terrain tiles missing`, failed[0].reason);
  return {
    at(x, z) {
      const [fx, fy] = tileXY(...toLonLat(x, z), MAPBOX_Z);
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

let loading = null;
let loadingKey = null;

/**
 * Load the ground model. Resolves to { elevation(x, z) → metres ASL | null, status }.
 * Never rejects: if a source fails the game falls back to flat ground there.
 */
export function loadTerrain({ mapboxToken = '', mapboxUrl = '' } = {}) {
  const token = mapboxToken || import.meta.env.VITE_MAPBOX_TOKEN || '';
  if (loading && loadingKey === token + mapboxUrl) return loading;
  loadingKey = token + mapboxUrl;
  const urlT = mapboxUrl || import.meta.env.VITE_TERRAIN_TILES || 'https://api.mapbox.com/v4/mapbox.mapbox-terrain-dem-v1/{z}/{x}/{y}.pngraw?access_token={token}';
  loading = (async () => {
    const status = { lidar: false, mapbox: token || mapboxUrl ? 'loading' : 'no token', tiles: 0 };
    let dem = null;
    let mb = null;
    try {
      dem = await loadDEM();
      status.lidar = true;
    } catch (e) {
      console.warn('LiDAR terrain unavailable', e);
    }
    if (token || import.meta.env.VITE_TERRAIN_TILES || mapboxUrl) {
      try {
        mb = await loadMapbox(token, urlT);
        status.mapbox = 'ok';
        status.tiles = mb.count;
      } catch (e) {
        console.warn('Mapbox terrain unavailable', e);
        status.mapbox = 'failed: ' + e.message;
      }
    }
    return {
      status,
      hasHills: !!mb,
      /** metres above sea level at world (x, z), or null where no source covers it */
      elevation(x, z) {
        const [lx, lz] = toLocal(x, z);
        const a = dem?.at(lx, lz) ?? null;
        const b = mb?.at(x, z) ?? null;
        if (a == null) return b;
        if (b == null) return a;
        const w = dem.weight(lx, lz); // feather LiDAR into Mapbox at the edge of the LiDAR area
        return a * w + b * (1 - w);
      },
      /** true where the LiDAR covers (useful for falloff without Mapbox) */
      lidarBounds: dem?.bounds ?? null
    };
  })();
  return loading;
}

export const TERRAIN_EXTENT = EXTENT;
