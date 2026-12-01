// src/lib/game/track.js  [codebase: waterfront-racer]
// Wellington waterfront street circuit, loosely modelled on the 1993–96 layout.
// Coordinates are metres: x = east, z = south. Origin ≈ Frank Kitts Park.
// Layout is APPROXIMATE — trace properly from LINZ/Retrolens aerials later
// by editing CONTROL_POINTS below.
import * as THREE from 'three';

export const TRACK_WIDTH = 13; // metres, kerb to kerb
export const SAMPLES = 2400;

// Jervois Quay helper: s = metres along the southbound carriageway from Hunter St,
// off = metres sideways toward the harbour (+) or the city (−).
const D = { x: 0.5, z: 0.866 }; // southbound direction (SSE)
const E = { x: 0.866, z: -0.5 }; // toward harbour
const SB0 = { x: -160, z: -270 }; // southbound lanes near Hunter St
const LANE_GAP = 20; // centre-to-centre, northbound vs southbound carriageway
export const jq = (s, off = 0) => [SB0.x + D.x * s + E.x * off, SB0.z + D.z * s + E.z * off];

// Hairpin geometry (north end, near Queens Wharf)
const hpC = jq(-30, LANE_GAP / 2);
const hpR = LANE_GAP / 2;
const hp = (a, b) => [hpC[0] - D.x * hpR * a + E.x * hpR * b, hpC[1] - D.z * hpR * a + E.z * hpR * b];

// Corner names are for the HUD / your reference.
export const CORNERS = [];
const pts = [];
const add = (p, name) => {
  if (name) CORNERS.push({ name, index: pts.length });
  pts.push(p);
};

// --- Start/finish straight, Jervois Quay southbound -------------------------
add(jq(200), 'Start / Finish');
add(jq(250));
// T1: chicane across the median
add(jq(295));
add(jq(312, 7), 'Median Chicane');
add(jq(328, 7));
add(jq(345));
add(jq(430));
add(jq(530));
add(jq(600));
// --- Into Cable Street ---------------------------------------------------
add([180, 296], 'Cable St Kink');
add([240, 316]);
add([320, 322]);
add([384, 322]);
// --- 90° left into the museum carpark, Barnett Chicane ----------------------
add([410, 316], 'Carpark Left');
add([420, 292]);
add([421, 255]);
add([427, 232], 'Barnett Chicane');
add([426, 213]);
add([419, 192]);
add([419, 160]);
// --- Quick left at the water, west along the wharf -------------------------
add([414, 130], 'Waterside');
add([394, 117]);
add([340, 115]);
add([280, 118]);
add([240, 122]);
// --- Union corner: slow left, long slow right --------------------------------
add([217, 128], 'Union Corner');
add([205, 143]);
add([202, 160]);
add([193, 173]);
add([177, 177]);
add([161, 166]);
add([151, 146]);
add([148, 118]);
// --- North along Taranaki St wharf, over the lagoon inlet --------------------
add([146, 88], 'Taranaki Wharf');
add([141, 55]);
add([131, 20], 'Lagoon Bridge');
add([110, -25]);
// --- Frank Kitts Park waterside -------------------------------------------
add([85, -75], 'Frank Kitts');
add([60, -125]);
add([38, -170]);
add([18, -203]);
// --- TSB Arena chicane, rejoin Jervois northbound ---------------------------
add([-6, -214], 'Arena Chicane');
add([-34, -206]);
add([-60, -214]);
add([-86, -223]);
add(jq(60, LANE_GAP));
add(jq(25, LANE_GAP));
add(jq(-10, LANE_GAP));
// --- First-gear hairpin -----------------------------------------------------
add(jq(-30, LANE_GAP), 'Hairpin');
add(hp(0.72, 0.72));
add(hp(1, 0));
add(hp(0.72, -0.72));
add(jq(-30, 0));
add(jq(-8, 0));
add(jq(20, 0));
// --- Hunter St chicane, then back to the line ------------------------------
add(jq(45, 0), 'Hunter St Chicane');
add(jq(60, -6));
add(jq(76, -6));
add(jq(92, 0));
add(jq(135, 0));
add(jq(170, 0));

export const CONTROL_POINTS = pts;

// Build the closed spline and sample it evenly.
const curve = new THREE.CatmullRomCurve3(
  pts.map(([x, z]) => new THREE.Vector3(x, 0, z)),
  true,
  'centripetal'
);

export const samples = curve.getSpacedPoints(SAMPLES).slice(0, SAMPLES); // last == first
export const length = curve.getLength();
export const ds = length / SAMPLES;

// Tangents, normals (pointing to the car's right when driving), curvature
export const tangents = [];
export const normals = [];
export const curvature = new Float32Array(SAMPLES);
for (let i = 0; i < SAMPLES; i++) {
  const a = samples[(i - 1 + SAMPLES) % SAMPLES];
  const b = samples[(i + 1) % SAMPLES];
  const t = new THREE.Vector3().subVectors(b, a).normalize();
  tangents.push(t);
  // right-hand normal in x/z plane (y up): right = (−t.z, 0, t.x)
  normals.push(new THREE.Vector3(-t.z, 0, t.x));
}
for (let i = 0; i < SAMPLES; i++) {
  const t0 = tangents[(i - 2 + SAMPLES) % SAMPLES];
  const t1 = tangents[(i + 2) % SAMPLES];
  const ang = Math.atan2(t0.x * t1.z - t0.z * t1.x, t0.x * t1.x + t0.z * t1.z);
  curvature[i] = ang / (4 * ds); // signed: + = right-hand turn
}

// Map corner names to sample indices (nearest sample to the control point)
for (const c of CORNERS) {
  const [x, z] = pts[c.index];
  c.sample = nearestGlobal(x, z);
}

/** Nearest sample index, searching the whole track. */
export function nearestGlobal(x, z) {
  let best = 0;
  let bd = Infinity;
  for (let i = 0; i < SAMPLES; i++) {
    const dx = samples[i].x - x;
    const dz = samples[i].z - z;
    const d = dx * dx + dz * dz;
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return best;
}

/** Nearest sample index, searching a window around a previous index. */
export function nearestLocal(x, z, prev, window = 40) {
  let best = prev;
  let bd = Infinity;
  for (let k = -window; k <= window; k++) {
    const i = (prev + k + SAMPLES) % SAMPLES;
    const dx = samples[i].x - x;
    const dz = samples[i].z - z;
    const d = dx * dx + dz * dz;
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return best;
}

/** Signed lateral offset of (x,z) from the centreline at sample i (+ = right). */
export function lateral(x, z, i) {
  const p = samples[i];
  const n = normals[i];
  return (x - p.x) * n.x + (z - p.z) * n.z;
}

/** Position at a distance along the track (wraps), with lateral offset. */
export function pointAt(dist, off = 0, out = new THREE.Vector3()) {
  let f = ((dist % length) + length) % length;
  const fi = f / ds;
  const i0 = Math.floor(fi) % SAMPLES;
  const i1 = (i0 + 1) % SAMPLES;
  const t = fi - Math.floor(fi);
  out.lerpVectors(samples[i0], samples[i1], t);
  const n = normals[i0];
  out.x += n.x * off;
  out.z += n.z * off;
  return out;
}

export function headingAt(dist) {
  const f = ((dist % length) + length) % length;
  const i = Math.floor(f / ds) % SAMPLES;
  const t = tangents[i];
  return Math.atan2(t.x, t.z);
}

/** Distance from a point to the nearest centreline sample (coarse, for scenery placement). */
const GRID = 25;
const grid = new Map();
for (let i = 0; i < SAMPLES; i += 2) {
  const k = `${Math.floor(samples[i].x / GRID)},${Math.floor(samples[i].z / GRID)}`;
  if (!grid.has(k)) grid.set(k, []);
  grid.get(k).push(samples[i]);
}
export function distToTrack(x, z) {
  const gx = Math.floor(x / GRID);
  const gz = Math.floor(z / GRID);
  let bd = Infinity;
  for (let a = -2; a <= 2; a++)
    for (let b = -2; b <= 2; b++) {
      const cell = grid.get(`${gx + a},${gz + b}`);
      if (!cell) continue;
      for (const p of cell) {
        const d = Math.hypot(p.x - x, p.z - z);
        if (d < bd) bd = d;
      }
    }
  return bd; // Infinity if > ~50 m away
}

// Rough 1990s coastline (land is to the south/west). Clockwise from far north-west.
export const COASTLINE = [
  [-900, -1000],
  [-330, -620],
  [-150, -360],
  // Queens Wharf
  [40, -365],
  [95, -430],
  [130, -415],
  [85, -330],
  [34, -250],
  // Frank Kitts Park edge
  [52, -170],
  [80, -110],
  [108, -55],
  // Whairepo lagoon bite
  [118, -20],
  [150, -5],
  [158, 40],
  // Taranaki St wharf
  [166, 50],
  [170, 104],
  // Te Papa / carpark waterfront
  [450, 103],
  [470, 40],
  [560, 60],
  // Oriental Bay heading east
  [700, 140],
  [1000, 160],
  [1600, 260],
  [1600, 1600],
  [-1600, 1600],
  [-1600, -1000]
];

export function onLand(x, z) {
  let inside = false;
  const P = COASTLINE;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [xi, zi] = P[i];
    const [xj, zj] = P[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
