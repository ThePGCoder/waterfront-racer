// src/lib/game/track.js  [codebase: waterfront-racer]
// Wellington waterfront street circuits by era. Coordinates are metres:
// x = east, z = south, origin ≈ Frank Kitts Park.
// Layouts are APPROXIMATE (from published circuit maps) — refine by editing
// the point lists against LINZ / Retrolens aerials.
import * as THREE from 'three';

export const TRACK_WIDTH = 13; // metres, kerb to kerb
export const SAMPLES = 2400;

// Jervois Quay helper: s = metres along the southbound carriageway from Hunter St,
// off = metres sideways toward the harbour (+) or the city (−).
const D = { x: 0.5, z: 0.866 };
const E = { x: 0.866, z: -0.5 };
const SB0 = { x: -160, z: -270 };
const LANE_GAP = 20; // centre-to-centre, northbound vs southbound carriageway
export const jq = (s, off = 0) => [SB0.x + D.x * s + E.x * off, SB0.z + D.z * s + E.z * off];
export const JQ_ROT = Math.atan2(D.x, D.z);

/** Semicircular hairpin at the north end of Jervois Quay, from northbound to southbound. */
function hairpin(add, s) {
  const c = jq(s, LANE_GAP / 2);
  const r = LANE_GAP / 2;
  const hp = (a, b) => [c[0] - D.x * r * a + E.x * r * b, c[1] - D.z * r * a + E.z * r * b];
  add(jq(s, LANE_GAP), 'Northern Hairpin');
  add(hp(0.72, 0.72));
  add(hp(1, 0));
  add(hp(0.72, -0.72));
  add(jq(s, 0));
}

// ---------------------------------------------------------------------------
// Layouts
// ---------------------------------------------------------------------------
export const LAYOUTS = {
  // 1985–86: Jervois Quay out and back, Cable St to the Taranaki St gates.
  original: {
    name: 'Original circuit',
    era: '1985–86',
    build(add) {
      add(jq(150), 'Start / Finish');
      add(jq(230));
      add(jq(330));
      add(jq(430));
      add(jq(520));
      add([135, 240], 'Town Hall Corner');
      add([160, 278]);
      add([196, 296], 'Cable Street');
      add([222, 300]);
      add([236, 288], 'Taranaki St Gates');
      add([239, 250]);
      add([236, 205]);
      add([222, 178]);
      add([196, 166], 'Wharf Loop');
      add([160, 162]);
      add(jq(470, LANE_GAP));
      add(jq(400, LANE_GAP));
      add(jq(300, LANE_GAP), 'Dunlop Bridge');
      add(jq(180, LANE_GAP));
      add(jq(60, LANE_GAP));
      add(jq(-60, LANE_GAP));
      add(jq(-140, LANE_GAP));
      hairpin(add, -160);
      add(jq(-130, 0));
      add(jq(-40, 0));
      add(jq(60, 0));
      add(jq(110, 0));
    }
  },

  // 1987–92: the classic Grand Prix circuit, out to Chaffers St, Herd St and
  // the Overseas Passenger Terminal, back along the waterfront Loop Walk.
  grandprix: {
    name: 'Grand Prix circuit',
    era: '1987–92',
    build(add) {
      add(jq(150), 'Start / Finish');
      add(jq(250));
      add(jq(350));
      add(jq(450));
      add(jq(530));
      add([135, 240], 'Town Hall Corner');
      add([162, 280]);
      add([205, 306], 'Cable Street');
      add([280, 320]);
      add([380, 326]);
      add([470, 328]);
      add([530, 326], 'Chaffers Street');
      add([556, 310]);
      add([564, 270]);
      add([568, 215], 'Herd Street');
      add([580, 175]);
      add([602, 150], 'OPT Sweeper');
      add([612, 126]);
      add([600, 110]);
      add([570, 108]);
      add([520, 116], 'Loop Walk');
      add([440, 126]);
      add([360, 134]);
      add([290, 140]);
      add([250, 143], 'Nissan Mobil Chicane');
      add([234, 151]);
      add([214, 146]);
      add([192, 152]);
      add([160, 150]);
      add([128, 146]);
      add(jq(455, LANE_GAP));
      add(jq(380, LANE_GAP));
      add(jq(290, LANE_GAP));
      add(jq(225, LANE_GAP), 'Dunlop Bridge');
      add(jq(120, LANE_GAP));
      add(jq(0, LANE_GAP));
      add(jq(-120, LANE_GAP));
      add(jq(-230, LANE_GAP));
      hairpin(add, -255);
      add(jq(-225, 0));
      add(jq(-130, 0));
      add(jq(-20, 0));
      add(jq(80, 0));
    }
  },

  // 1993–96: revised for the Events Centre and Te Papa — museum carpark,
  // Taranaki St wharf, Frank Kitts Park waterside.
  revised: {
    name: 'Revised Grand Prix circuit',
    era: '1993–96',
    build(add) {
      add(jq(200), 'Start / Finish');
      add(jq(250));
      add(jq(295));
      add(jq(312, 7), 'Median Chicane');
      add(jq(328, 7));
      add(jq(345));
      add(jq(430));
      add(jq(530));
      add(jq(600));
      add([180, 296], 'Cable St Kink');
      add([240, 316]);
      add([320, 322]);
      add([384, 322]);
      add([410, 316], 'Barnett Street');
      add([420, 292]);
      add([421, 255]);
      add([427, 232], 'Barnett Chicane');
      add([426, 213]);
      add([419, 192]);
      add([419, 160]);
      add([414, 130], 'Waterside');
      add([394, 117]);
      add([340, 115]);
      add([280, 118]);
      add([240, 122]);
      add([217, 128], 'Union Corner');
      add([205, 143]);
      add([202, 160]);
      add([193, 173]);
      add([177, 177]);
      add([161, 166]);
      add([151, 146]);
      add([148, 118]);
      add([146, 88], 'Taranaki St Terminal');
      add([141, 55]);
      add([131, 20], 'Lagoon Bridge');
      add([110, -25]);
      add([85, -75], 'Frank Kitts Park');
      add([60, -125]);
      add([38, -170]);
      add([18, -203]);
      add([-6, -214], 'Arena Chicane');
      add([-34, -206]);
      add([-60, -214]);
      add([-86, -223]);
      add(jq(60, LANE_GAP));
      add(jq(25, LANE_GAP));
      add(jq(-10, LANE_GAP));
      hairpin(add, -30);
      add(jq(-8, 0));
      add(jq(20, 0));
      add(jq(45, 0), 'Hunter St Chicane');
      add(jq(60, -6));
      add(jq(76, -6));
      add(jq(92, 0));
      add(jq(135, 0));
      add(jq(170, 0));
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

    // spatial grid for scenery placement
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

  /** Track distance of a Jervois Quay reference (for placing bridges etc). */
  distOfJq(s, off = 0) {
    return this.nearestGlobal(...jq(s, off)) * this.ds;
  }
}

// ---------------------------------------------------------------------------
// Land / harbour
// ---------------------------------------------------------------------------
export const COASTLINE = [
  [-900, -1000],
  [-360, -640],
  [-170, -380],
  [40, -365],
  [95, -430],
  [130, -415],
  [85, -330],
  [34, -250],
  [52, -170],
  [80, -110],
  [108, -55],
  [118, -20],
  [150, -5],
  [158, 40],
  [166, 50],
  [170, 104],
  [450, 96],
  [470, 40],
  [560, 60],
  [640, 82],
  [700, 140],
  [1000, 160],
  [1600, 260],
  [1600, 1600],
  [-1600, 1600],
  [-1600, -1000]
];

export function pointInPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
export const onLand = (x, z) => pointInPoly(x, z, COASTLINE);
