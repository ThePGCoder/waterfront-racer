// src/lib/game/track.js  [codebase: waterfront-racer]
// Wellington waterfront street circuits by era, laid on the real streets traced
// from the 1993 aerial (see geodata.js). World metres: x = east, z = south,
// origin = Whairepo lagoon.
import * as THREE from 'three';
import { STREETS, WATER, AERIAL, AERIAL_BOUNDS, COVER88, WATER88 } from './geodata.js';

export const TRACK_WIDTH = 11; // metres, kerb to kerb (one carriageway)
export const SAMPLES = 2400;

// ---------------------------------------------------------------------------
// Geometry helpers on the street centrelines
// ---------------------------------------------------------------------------
const S = AERIAL.metresPerPx;
/** aerial pixel (u = column, v = row) → world [x, z] */
export const px = (u, v) => [(v - AERIAL.v0) * S, -(u - AERIAL.u0) * S];
export const LANE = 6.75; // Jervois: carriageway centre offset from the median
export const CLANE = 7.0; // Cable St

function poly(points) {
  const cum = [0];
  for (let i = 1; i < points.length; i++)
    cum.push(cum[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  return { points, cum, length: cum[cum.length - 1] };
}
/** [x, z, dirX, dirZ] at distance s along a polyline, offset to the right of travel.
 *  Directions are blended through vertices so parallel offsets stay parallel in bends. */
function along(Pl, s, off = 0) {
  const { points, cum } = Pl;
  let i = 1;
  while (i < points.length - 1 && cum[i] < s) i++;
  const a = points[i - 1];
  const b = points[i];
  const len = cum[i] - cum[i - 1];
  const t = (s - cum[i - 1]) / len;
  const seg = (k) => {
    k = Math.max(1, Math.min(points.length - 1, k));
    const p = points[k - 1];
    const q = points[k];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    return [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
  };
  const d0 = seg(i);
  const dPrev = seg(i - 1);
  const dNext = seg(i + 1);
  const avg = (p, q) => {
    const x = p[0] + q[0];
    const z = p[1] + q[1];
    const l = Math.hypot(x, z) || 1;
    return [x / l, z / l];
  };
  const nA = i > 1 ? avg(dPrev, d0) : d0; // direction at vertex a
  const nB = i < points.length - 1 ? avg(d0, dNext) : d0; // direction at vertex b
  let dx = nA[0] + (nB[0] - nA[0]) * Math.max(0, Math.min(1, t));
  let dz = nA[1] + (nB[1] - nA[1]) * Math.max(0, Math.min(1, t));
  const dl = Math.hypot(dx, dz);
  dx /= dl;
  dz /= dl;
  return [a[0] + (b[0] - a[0]) * t - dz * off, a[1] + (b[1] - a[1]) * t + dx * off, dx, dz];
}
/** distance along a polyline where coordinate `key` (0 = x, 1 = z) equals value */
function sAt(Pl, key, value) {
  const { points, cum } = Pl;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1][key];
    const b = points[i][key];
    if (a !== b && (value - a) * (value - b) <= 0) return cum[i - 1] + ((value - a) / (b - a)) * (cum[i] - cum[i - 1]);
  }
  const first = points[0][key];
  const dir = points[1][key] - first;
  return (value - first) * Math.sign(dir) < 0 ? 0 : Pl.length;
}
const JERVOIS = poly(STREETS.jervois); // south → north; + offset = harbour side
const CABLE = poly(STREETS.cable); // west → east; + offset = south side
const zOfU = (u) => -(u - AERIAL.u0) * S;
const xOfV = (v) => (v - AERIAL.v0) * S;
/** Jervois/Customhouse Quay at aerial column u (+off = harbour side / northbound lanes) */
export const J = (u, off = 0) => along(JERVOIS, sAt(JERVOIS, 1, zOfU(u)), off).slice(0, 2);
/** Jervois direction (unit, heading north) at aerial column u */
export const Jdir = (u) => along(JERVOIS, sAt(JERVOIS, 1, zOfU(u)), 0).slice(2);
/** Cable St at aerial row v (+off = south side / eastbound lanes) */
export const C = (v, off = 0) => along(CABLE, sAt(CABLE, 0, xOfV(v)), off).slice(0, 2);
/** raw aerial pixel */
export const P = (u, v) => px(u, v);

/** Hairpin at the north end: northbound (+LANE) round to southbound (−LANE). */
function hairpin(add, u) {
  const s = sAt(JERVOIS, 1, zOfU(u));
  const [cx, cz, dx, dz] = along(JERVOIS, s, 0);
  const r = LANE + 0.5;
  const pt = (a, b) => [cx + dx * r * a - dz * r * b, cz + dz * r * a + dx * r * b];
  add(along(JERVOIS, s, LANE).slice(0, 2), 'Northern Hairpin');
  add(pt(0.75, 0.72));
  add(pt(1.05, 0));
  add(pt(0.75, -0.72));
  add(along(JERVOIS, s, -LANE).slice(0, 2));
}

// ---------------------------------------------------------------------------
// Layouts (control points in order of travel)
// ---------------------------------------------------------------------------
/** Control points every `step` aerial px along Jervois (u0 → u1), optional labels by u */
function jRun(add, u0, u1, off, labels = {}, step = 100) {
  const d = Math.sign(u1 - u0) * step;
  for (let u = u0; (u1 - u) * Math.sign(d) >= 0; u += d) add(J(u, off), labels[u]);
}
/** Control points every `step` aerial px along Cable St (v0 → v1) */
function cRun(add, v0, v1, off, labels = {}, step = 110) {
  const d = Math.sign(v1 - v0) * step;
  for (let v = v0; (v1 - v) * Math.sign(d) >= 0; v += d) add(C(v, off), labels[v]);
}

export const LAYOUTS = {
  // 1985–86: Jervois Quay out and back, Cable St to the Taranaki St gates.
  original: {
    name: 'Original circuit',
    era: '1985–86',
    build(add) {
      jRun(add, 2150, 1350, -LANE, { 2150: 'Start / Finish' });
      add(J(1250, -LANE), 'Town Hall Corner');
      cRun(add, 1650, 1980, CLANE, { 1870: 'Cable Street' });
      add(C(2050, CLANE), 'Taranaki St Gates');
      add(P(915, 2085));
      add(P(975, 2070));
      add(P(1000, 2015));
      add(P(992, 1950), 'Wharf Loop');
      cRun(add, 1880, 1680, -CLANE);
      jRun(add, 1260, 3460, LANE, { 1760: 'Dunlop Bridge' });
      hairpin(add, 3560);
      jRun(add, 3460, 2250, -LANE);
    }
  },

  // 1987–92: the classic Grand Prix circuit — Cable St to Chaffers St, Herd St,
  // the OPT sweeper, back along the waterfront Loop Walk.
  grandprix: {
    name: 'Grand Prix circuit',
    era: '1987–92',
    build(add) {
      jRun(add, 2350, 1350, -LANE, { 2350: 'Start / Finish' });
      add(J(1250, -LANE), 'Town Hall Corner');
      // east end re-plotted on the 26 Feb 1988 aerial (roads as they were for the Grand Prix years)
      cRun(add, 1650, 2790, CLANE, { 1980: 'Cable Street' });
      add(P(590, 2870));
      add(P(640, 2908));
      add(P(696, 2948));
      add(P(713, 3000));
      add(P(713, 3100));
      add(P(714, 3190));
      add(P(722, 3245), 'Chaffers Street');
      add(P(765, 3300));
      add(P(820, 3322), 'Herd Street');
      add(P(875, 3322));
      add(P(900, 3298), 'OPT Sweeper');
      add(P(903, 3230));
      add(P(902, 3120), 'Loop Walk');
      add(P(900, 3000));
      add(P(899, 2880));
      add(P(898, 2760));
      add(P(912, 2650));
      add(P(940, 2560));
      add(P(985, 2480));
      add(P(1008, 2400));
      add(P(1018, 2320));
      add(P(1015, 2220), 'Nissan Mobil Chicane');
      add(P(1040, 2165));
      add(P(1002, 2110));
      add(P(975, 2040));
      cRun(add, 1930, 1710, -CLANE);
      jRun(add, 1260, 3460, LANE, { 1760: 'Dunlop Bridge' });
      hairpin(add, 3560);
      jRun(add, 3460, 2450, -LANE);
    }
  },

  // 1993–96: revised for the Events Centre and Te Papa — Barnett St, the Taranaki
  // St wharf waterside, the lagoon bridge and the Frank Kitts promenade
  // (per the 1996 circuit map the park sits between Jervois Quay and the track).
  revised: {
    name: 'Revised Grand Prix circuit',
    era: '1993–96',
    build(add) {
      jRun(add, 2250, 1350, -LANE, { 2250: 'Start / Finish' });
      add(J(1250, -LANE), 'Town Hall Corner');
      cRun(add, 1650, 2640, CLANE, { 1980: 'Cable Street' });
      add(C(2700, CLANE));
      add(P(600, 2790), 'Barnett Street');
      add(P(690, 2785));
      add(P(770, 2770), 'Barnett Chicane');
      add(P(830, 2795));
      add(P(900, 2775));
      add(P(990, 2760));
      add(P(1090, 2735), 'Waterside');
      add(P(1170, 2690));
      add(P(1203, 2600));
      add(P(1207, 2450));
      add(P(1207, 2300));
      add(P(1205, 2150), 'Taranaki St Terminal');
      add(P(1210, 2045));
      add(P(1238, 1985));
      add(P(1310, 1962));
      add(P(1450, 1955));
      add(P(1560, 1935));
      add(P(1625, 1885));
      add(P(1650, 1815));
      add(P(1690, 1752), 'Lagoon Bridge');
      add(P(1790, 1718));
      add(P(1950, 1705), 'Frank Kitts Park');
      add(P(2120, 1698));
      add(P(2260, 1680));
      add(P(2330, 1630), 'Arena Chicane');
      add(P(2368, 1560));
      add(P(2408, 1492));
      add(P(2440, 1440)); // onto Jervois before the Bond Store, not through it
      jRun(add, 2480, 3460, LANE);
      hairpin(add, 3560);
      jRun(add, 3460, 2350, -LANE);
    }
  }
};

export const YEARS = [1985, 1986, 1987, 1988, 1989, 1990, 1991, 1992, 1993, 1994, 1996];

// Winners per the Wikipedia "Wellington 500" article.
export const WINNERS = {
  1985: 'Delcourt / Francevic — Volvo 240T',
  1986: 'Brock / Moffat — Holden VK Commodore',
  1987: 'Ludwig / Niedzwiedz — Ford Sierra RS500 (WTCC)',
  1988: 'Pirro / Ravaglia — BMW M3',
  1989: 'Pirro / Ravaglia — BMW M3',
  1990: 'Pirro / Cecotto — BMW M3',
  1991: 'Pirro / Winkelhock — BMW M3 Evolution',
  1992: 'Longhurst / Morris — BMW M3 Evolution',
  1993: 'Evans / Eichmann — Porsche 911 RS',
  1994: 'Tim Harvey — BMW 318i',
  1996: 'John Bowe — Ford EF Falcon'
};

export const layoutForYear = (y) => (y <= 1986 ? 'original' : y <= 1992 ? 'grandprix' : 'revised');

// ---------------------------------------------------------------------------
// Track: sampled centreline + queries
// ---------------------------------------------------------------------------
const GRID = 25;

export class Track {
  constructor(layoutId = 'revised') {
    const layout = LAYOUTS[layoutId];
    this.id = layoutId;
    this.name = layout.name;
    this.key = layoutId;
    this.era = layout.era;
    const pts = [];
    const corners = [];
    layout.build((p, name) => {
      if (name) corners.push({ name, index: pts.length });
      pts.push(p);
    });
    this.controlPoints = pts;

    const curve = new THREE.CatmullRomCurve3(
      pts.map(([x, z]) => new THREE.Vector3(x, 0, z)),
      true,
      'centripetal'
    );
    this.samples = curve.getSpacedPoints(SAMPLES).slice(0, SAMPLES);
    this.length = curve.getLength();
    this.ds = this.length / SAMPLES;

    this.tangents = [];
    this.normals = []; // points to the driver's right
    for (let i = 0; i < SAMPLES; i++) {
      const a = this.samples[(i - 1 + SAMPLES) % SAMPLES];
      const b = this.samples[(i + 1) % SAMPLES];
      const t = new THREE.Vector3().subVectors(b, a).normalize();
      this.tangents.push(t);
      this.normals.push(new THREE.Vector3(-t.z, 0, t.x));
    }
    this.curvature = new Float32Array(SAMPLES); // + = right-hand turn
    for (let i = 0; i < SAMPLES; i++) {
      const t0 = this.tangents[(i - 2 + SAMPLES) % SAMPLES];
      const t1 = this.tangents[(i + 2) % SAMPLES];
      const ang = Math.atan2(t0.x * t1.z - t0.z * t1.x, t0.x * t1.x + t0.z * t1.z);
      this.curvature[i] = ang / (4 * this.ds);
    }

    this._grid = new Map();
    for (let i = 0; i < SAMPLES; i += 2) {
      const k = `${Math.floor(this.samples[i].x / GRID)},${Math.floor(this.samples[i].z / GRID)}`;
      if (!this._grid.has(k)) this._grid.set(k, []);
      this._grid.get(k).push(this.samples[i]);
    }

    this.corners = corners.map((c) => {
      const [x, z] = pts[c.index];
      return { name: c.name, sample: this.nearestGlobal(x, z) };
    });
    this.corners.sort((a, b) => a.sample - b.sample);

    this.loopPoly = [];
    for (let i = 0; i < SAMPLES; i += 6) this.loopPoly.push([this.samples[i].x, this.samples[i].z]);
  }

  nearestGlobal(x, z) {
    let best = 0;
    let bd = Infinity;
    for (let i = 0; i < SAMPLES; i++) {
      const dx = this.samples[i].x - x;
      const dz = this.samples[i].z - z;
      const d = dx * dx + dz * dz;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return best;
  }

  nearestLocal(x, z, prev, window = 40) {
    let best = prev;
    let bd = Infinity;
    for (let k = -window; k <= window; k++) {
      const i = (prev + k + SAMPLES) % SAMPLES;
      const dx = this.samples[i].x - x;
      const dz = this.samples[i].z - z;
      const d = dx * dx + dz * dz;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return best;
  }

  /** Signed lateral offset of (x,z) from the centreline at sample i (+ = right). */
  lateral(x, z, i) {
    const p = this.samples[i];
    const n = this.normals[i];
    return (x - p.x) * n.x + (z - p.z) * n.z;
  }

  sampleAt(dist) {
    const f = ((dist % this.length) + this.length) % this.length;
    return Math.floor(f / this.ds) % SAMPLES;
  }

  pointAt(dist, off = 0, out = new THREE.Vector3()) {
    const f = ((dist % this.length) + this.length) % this.length;
    const fi = f / this.ds;
    const i0 = Math.floor(fi) % SAMPLES;
    const i1 = (i0 + 1) % SAMPLES;
    const t = fi - Math.floor(fi);
    out.lerpVectors(this.samples[i0], this.samples[i1], t);
    const n0 = this.normals[i0];
    const n1 = this.normals[i1];
    out.x += (n0.x + (n1.x - n0.x) * t) * off;
    out.z += (n0.z + (n1.z - n0.z) * t) * off;
    return out;
  }

  headingAt(dist) {
    const t = this.tangents[this.sampleAt(dist)];
    return Math.atan2(t.x, t.z);
  }

  /** Distance to the nearest centreline sample (Infinity if more than ~50 m away). */
  distTo(x, z) {
    const gx = Math.floor(x / GRID);
    const gz = Math.floor(z / GRID);
    let bd = Infinity;
    for (let a = -2; a <= 2; a++)
      for (let b = -2; b <= 2; b++) {
        const cell = this._grid.get(`${gx + a},${gz + b}`);
        if (!cell) continue;
        for (const p of cell) {
          const d = Math.hypot(p.x - x, p.z - z);
          if (d < bd) bd = d;
        }
      }
    return bd;
  }
}

// ---------------------------------------------------------------------------
// Land / harbour
// ---------------------------------------------------------------------------
export function pointInPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

// Beyond the edge of the 1993 photo (from the modern map, approximate)
export const EAST_LAND = [
  [AERIAL_BOUNDS.maxX, 128],
  [520, 135],
  [590, 148],
  [590, 8],
  [632, 8],
  [640, 290],
  [660, 292],
  [720, 300],
  [900, 330],
  [1500, 420],
  [4000, 600],
  [4000, 3000],
  [AERIAL_BOUNDS.maxX, 3000]
];
export const NORTH_SHORE_X = 300; // north of the photo, land is west of this

export function onLand(x, z) {
  const B = AERIAL_BOUNDS;
  const in93 = x >= B.minX && x <= B.maxX && z >= B.minZ && z <= B.maxZ;
  if (in93) {
    for (const w of WATER) if (pointInPoly(x, z, w)) return false;
    return true;
  }
  if (pointInPoly(x, z, COVER88)) {
    for (const w of WATER88) if (pointInPoly(x, z, w)) return false;
    return true;
  }
  if (x < B.minX || z > B.maxZ) return true; // west / south: city and hills
  if (z < B.minZ) return x < NORTH_SHORE_X; // north: Thorndon shore
  return pointInPoly(x, z, EAST_LAND);
}
