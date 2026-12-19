// src/lib/game/car.js  [codebase: waterfront-racer]
// Group A-style touring cars, named by engine: 2.3 L four, 2.6 L twin-turbo six, 2.0 L turbo four.
// Bodies are extruded side profiles; liveries are painted on canvases that map
// onto the body sides. Also: per-model handling + the player physics.
import * as THREE from 'three';
import { TRACK_WIDTH } from './track.js';
import { pitBounds, PIT_SPEED } from './pitlane.js';

// ---------------------------------------------------------------------------
// Model definitions. Profile coords: x = metres along the car (front +),
// y = metres up. lower = body below the beltline (with arch cutouts added
// automatically), cabin = glasshouse polygon, glass = side window polygon.
// ---------------------------------------------------------------------------
export const MODELS = {
  m3: {
    name: '2.3 L Four',
    blurb: 'Rear-wheel drive · ~300 hp · light and nimble, revs to 8,800 rpm',
    width: 1.78,
    cabinWidth: 1.42,
    wheelR: 0.31,
    wheels: [1.3, -1.26],
    rim: '#d8d8d8',
    lower: [[-2.18, 0.22], [-2.21, 0.55], [-2.14, 0.9], [-1.5, 0.95], [0.82, 0.98], [2.05, 0.88], [2.18, 0.74], [2.21, 0.36], [2.12, 0.22]],
    cabin: [[-1.52, 0.93], [-1.0, 1.33], [0.24, 1.35], [0.88, 0.96]],
    glass: [[-1.36, 0.99], [-0.96, 1.28], [0.2, 1.29], [0.74, 1.0]],
    windscreen: [[0.88, 0.97], [0.24, 1.35]],
    rearScreen: [[-1.0, 1.33], [-1.52, 0.94]],
    bonnet: [[2.05, 0.88], [0.9, 0.98]],
    roof: [[0.2, 1.355], [-0.95, 1.335]],
    boot: [[-1.5, 0.955], [-2.12, 0.905]],
    wing: { x: -2.02, y: 1.12, w: 1.62, d: 0.32, color: '#111' },
    tail: 'rect',
    belt: 0.97,
    // handling
    accel: 13.4,
    vmax: 64,
    maxLat: 17,
    grip: 10,
    lock: 0.66,
    brake: 25,
    turbo: 0,
    oversteer: 0.65,
    wheelspin: 0.85,
    sound: 'm3'
  },
  skyline: {
    name: '2.6 L Twin-Turbo Six',
    blurb: 'All-wheel drive · ~600 hp · huge traction out of corners',
    width: 1.8,
    cabinWidth: 1.44,
    wheelR: 0.32,
    wheels: [1.36, -1.25],
    rim: '#f2f2f2',
    lower: [[-2.27, 0.22], [-2.29, 0.6], [-2.21, 0.94], [-1.62, 0.98], [0.92, 0.98], [2.1, 0.86], [2.27, 0.7], [2.28, 0.38], [2.2, 0.22]],
    cabin: [[-1.64, 0.96], [-1.02, 1.31], [0.2, 1.33], [0.98, 0.96]],
    glass: [[-1.5, 1.0], [-0.98, 1.27], [0.16, 1.28], [0.84, 1.0]],
    windscreen: [[0.98, 0.97], [0.2, 1.33]],
    rearScreen: [[-1.02, 1.31], [-1.64, 0.97]],
    bonnet: [[2.1, 0.86], [1.0, 0.98]],
    roof: [[0.17, 1.335], [-0.98, 1.315]],
    boot: [[-1.62, 0.985], [-2.2, 0.945]],
    wing: { x: -2.1, y: 1.13, w: 1.6, d: 0.3, color: '#1c4fa0' },
    tail: 'round',
    belt: 0.98,
    accel: 16.6,
    vmax: 72,
    maxLat: 16.4,
    grip: 11,
    lock: 0.56,
    brake: 24,
    turbo: 0.35,
    oversteer: 0.25,
    wheelspin: 0.5,
    awd: true,
    sound: 'skyline'
  },
  sierra: {
    name: '2.0 L Turbo Four',
    blurb: 'Rear-wheel drive · ~550 hp · big boost, big lag, loves to slide',
    width: 1.8,
    cabinWidth: 1.44,
    wheelR: 0.32,
    wheels: [1.32, -1.29],
    rim: '#f4f4f4',
    lower: [[-2.23, 0.22], [-2.26, 0.5], [-2.2, 0.88], [-1.9, 0.98], [1.0, 0.98], [2.12, 0.82], [2.26, 0.68], [2.28, 0.4], [2.2, 0.22]],
    cabin: [[-2.18, 0.9], [-1.02, 1.35], [0.3, 1.37], [1.06, 0.96]],
    glass: [[-1.82, 1.0], [-0.98, 1.3], [0.27, 1.31], [0.92, 1.0]],
    windscreen: [[1.06, 0.97], [0.3, 1.37]],
    rearScreen: [[-1.02, 1.35], [-2.15, 0.92]],
    bonnet: [[2.12, 0.82], [1.06, 0.98]],
    roof: [[0.27, 1.375], [-0.98, 1.355]],
    boot: null,
    wing: { x: -1.62, y: 1.32, w: 1.5, d: 0.34, color: '#f4f4f4', lower: true },
    tail: 'wide',
    belt: 0.98,
    accel: 16,
    vmax: 71,
    maxLat: 15,
    grip: 7.5,
    lock: 0.62,
    brake: 23,
    turbo: 0.7,
    oversteer: 1,
    wheelspin: 1.15,
    sound: 'sierra'
  }
};

// Real-world dimensions (Group A ride height). L/W/H/wheelbase in metres.
export const DIMS = {
  m3: { L: 4.345, W: 1.68, H: 1.3, WB: 2.565, cab: 1.3 }, // Bavaria S14
  skyline: { L: 4.545, W: 1.755, H: 1.3, WB: 2.615, cab: 1.36 }, // Kanto Thunder R
  sierra: { L: 4.46, W: 1.72, H: 1.34, WB: 2.61, cab: 1.34 } // Dagenham Cyclone 3-door
};
for (const [id, m] of Object.entries(MODELS)) {
  const d = DIMS[id];
  const all = [...m.lower, ...m.cabin];
  const xmin = Math.min(...all.map((p) => p[0]));
  const xmax = Math.max(...all.map((p) => p[0]));
  const ymax = Math.max(...all.map((p) => p[1]));
  const cx = (xmin + xmax) / 2;
  const sx = d.L / (xmax - xmin);
  const sy = d.H / ymax;
  const P = ([x, y]) => [(x - cx) * sx, y * sy];
  for (const k of ['lower', 'cabin', 'glass', 'windscreen', 'rearScreen', 'bonnet', 'roof', 'boot']) if (m[k]) m[k] = m[k].map(P);
  m.wing = { ...m.wing, x: (m.wing.x - cx) * sx, y: m.wing.y * sy };
  const mid = ((m.wheels[0] - cx) * sx + (m.wheels[1] - cx) * sx) / 2;
  m.wheels = [mid + d.WB / 2, mid - d.WB / 2];
  m.width = d.W;
  m.cabinWidth = d.cab;
  m.belt *= sy;
}

// ---------------------------------------------------------------------------
// Liveries
// ---------------------------------------------------------------------------
export const LIVERIES = [
  { id: 'm3-1', model: 'm3', name: 'White #1', number: '1', paint: 'sony', top: '#f6f6f6' },
  { id: 'skyline-1', model: 'skyline', name: 'Red #1', number: '1', paint: 'nissan', top: '#d71920' },
  { id: 'sierra-05', model: 'sierra', name: 'White #05', number: '05', paint: 'mobil', top: '#f6f6f6' },
  { id: 'm3-2', model: 'm3', name: 'White #2', number: '2', paint: 'sony', top: '#f6f6f6' },
  { id: 'skyline-2', model: 'skyline', name: 'Red #2', number: '2', paint: 'nissan', top: '#d71920' },
  { id: 'sierra-6', model: 'sierra', name: 'Black #6', number: '6', paint: 'texaco', top: '#1a1a1a' }
];

const S = 220; // canvas px per metre

/**
 * Draws one side of a livery. mirror=true for the car's left side (front on the left of the canvas).
 * glb=true paints the full rectangle (no silhouette clip, glass or shut lines) for the 3D models,
 * which bring their own windows and panel gaps.
 */
export function paintSide(model, livery, mirror, glb = false) {
  const pts = [...model.lower, ...model.cabin];
  const xmin = Math.min(...pts.map((p) => p[0])) - 0.02;
  const xmax = Math.max(...pts.map((p) => p[0])) + 0.02;
  const ymin = 0.2;
  const ymax = 1.42;
  const W = Math.ceil((xmax - xmin) * S);
  const H = Math.ceil((ymax - ymin) * S);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const px = (x) => (mirror ? (xmax - x) * S : (x - xmin) * S);
  const py = (y) => (ymax - y) * S;
  const poly = (p, fill) => {
    g.fillStyle = fill;
    g.beginPath();
    p.forEach(([x, y], i) => (i ? g.lineTo(px(x), py(y)) : g.moveTo(px(x), py(y))));
    g.closePath();
    g.fill();
  };
  const rect = (x0, y0, x1, y1, fill) => poly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], fill);
  // text centred at profile (x,y), height in metres, never mirrored
  const text = (str, x, y, h, fill, { font = 'Arial Black, Arial', weight = '900', italic = false, maxW = 99 } = {}) => {
    g.save();
    g.font = `${italic ? 'italic ' : ''}${weight} ${h * S}px ${font}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = fill;
    const w = g.measureText(str).width;
    const sc = Math.min(1, (maxW * S) / w);
    g.translate(px(x), py(y));
    g.scale(sc, 1);
    g.fillText(str, 0, 0);
    g.restore();
  };
  const numberBox = (x, y, h, bg = '#fff', fg = '#111', round = false) => {
    g.fillStyle = bg;
    g.beginPath();
    if (round) g.arc(px(x), py(y), h * 0.62 * S, 0, Math.PI * 2);
    else g.rect(px(x) - h * 0.55 * S, py(y) - h * 0.6 * S, h * 1.1 * S, h * 1.2 * S);
    g.fill();
    text(livery.number, x, y + 0.01, h * 0.95, fg, { maxW: h * 1.0 });
  };

  // body silhouette as clip
  g.save();
  if (!glb) {
    g.beginPath();
    [model.lower, model.cabin].forEach((p) => {
      p.forEach(([x, y], i) => (i ? g.lineTo(px(x), py(y)) : g.moveTo(px(x), py(y))));
      g.closePath();
    });
    g.clip();
  }

  const fw = model.wheels[0];
  const rw = model.wheels[1];
  switch (livery.paint) {
    case 'sony': {
      rect(-3, 0, 3, 2, '#f6f6f6');
      // works tricolour sweeping up behind the front wheel
      const cols = ['#5aa9e6', '#2c2a86', '#d6202a'];
      cols.forEach((col, k) => {
        const b0 = fw - 0.52 - k * 0.2;
        poly([[b0, 0.2], [b0 - 0.2, 0.2], [b0 - 0.78, 1.45], [b0 - 0.58, 1.45]], col);
      });
      text('SONIQ', -0.28, 0.68, 0.3, '#14215e', { maxW: 1.3 });
      text('HI-FI', -0.28, 0.43, 0.12, '#d6202a', { italic: true, maxW: 1.0 });
      numberBox(-1.0, 0.7, 0.38, '#ffffff', '#111');
      text('Petrolux', rw - 0.55, 0.62, 0.11, '#0b3c9e', { font: 'Arial', weight: '700' });
      text('Motorsport', fw + 0.15, 0.55, 0.07, '#333', { font: 'Arial', weight: '700' });
      text('TREADLINE', rw + 0.05, 0.3, 0.07, '#d7000f', { font: 'Arial', weight: '700' });
      break;
    }
    case 'nissan': {
      rect(-3, 0, 3, 2, '#f6f6f6');
      // red upper body
      poly([[-3, 0.76], [3, 0.76], [3, 2], [-3, 2]], '#d71920');
      // blue pinstripe at the colour split
      rect(-3, 0.73, 3, 0.76, '#1c4fa0');
      text('NOVA', -0.1, 0.52, 0.2, '#222', { maxW: 1.5 });
      numberBox(-0.85, 0.92, 0.26, '#ffffff', '#111', true);
      text('AURALUX', rw - 0.45, 0.58, 0.1, '#222', { maxW: 0.7 });
      text('Velocity Oil', fw + 0.2, 0.55, 0.09, '#007a3d', { font: 'Arial', weight: '700', italic: true });
      text('TREADLINE', -0.1, 0.32, 0.07, '#d7000f', { font: 'Arial', weight: '700' });
      text('KRS', fw - 0.62, 0.89, 0.08, '#ffffff');
      break;
    }
    case 'mobil': {
      rect(-3, 0, 3, 2, '#f6f6f6');
      rect(-3, 0.2, 3, 0.4, '#1d3f94'); // blue sill band
      rect(-3, 0.42, 3, 0.455, '#d71920'); // red pinstripe
      // "Petrolux" with a red x
      text('Petrolux', -0.32, 0.7, 0.28, '#0b3c9e', { maxW: 1.4 });
      // 05 panel on the front of the door
      {
        const x = 0.62;
        rect(x - 0.24, 0.5, x + 0.24, 0.92, '#111');
        rect(x - 0.22, 0.52, x + 0.22, 0.9, '#fff');
        text(livery.number, x, 0.71, 0.3, '#111', { maxW: 0.4 });
      }
      text('STONEGRIP', fw + 0.1, 0.84, 0.07, '#111', { font: 'Arial', weight: '700' });
      text('SPARKO', fw + 0.15, 0.62, 0.1, '#d71920');
      text('CHROMAX', rw + 0.05, 0.84, 0.08, '#d71920', { font: 'Arial', weight: '800', italic: true });
      text('AQUAJET', rw - 0.25, 0.6, 0.11, '#111');
      text('WRT', -1.0, 0.3, 0.09, '#ffffff');
      break;
    }
    case 'texaco': {
      rect(-3, 0, 3, 2, '#f2f2f2');
      rect(-3, 0.2, 3, 0.5, '#111');
      rect(-3, 0.5, 3, 0.58, '#d71920');
      poly([[-3, 0.9], [3, 0.9], [3, 2], [-3, 2]], '#1a1a1a');
      text('STARFUEL', -0.3, 0.72, 0.2, '#d71920', { maxW: 1.4 });
      numberBox(0.62, 0.72, 0.28, '#ffffff', '#111');
      text('CYCLONE WORKS', -0.3, 0.36, 0.08, '#ffffff', { font: 'Arial', weight: '700' });
      text('RS', rw - 0.3, 0.72, 0.12, '#1d3f94', { font: 'Georgia', weight: '700', italic: true });
      break;
    }
  }

  if (glb) {
    g.restore();
    return finishSideTex(c, xmin, xmax, ymin, ymax, mirror);
  }
  // shut lines
  g.strokeStyle = 'rgba(0,0,0,0.35)';
  g.lineWidth = 2;
  for (const x of [fw - 0.5, -0.75]) {
    g.beginPath();
    g.moveTo(px(x), py(0.25));
    g.lineTo(px(x), py(1.0));
    g.stroke();
  }
  // side glass
  poly(model.glass, '#1b232b');
  g.fillStyle = 'rgba(160,190,210,0.25)';
  g.beginPath();
  model.glass.forEach(([x, y], i) => (i ? g.lineTo(px(x), py(y) + 6) : g.moveTo(px(x), py(y) + 6)));
  g.fill();
  // B-pillar
  rect(-0.95, 0.98, -0.86, 1.3, livery.top === '#d71920' ? '#d71920' : '#222');
  g.restore();
  return finishSideTex(c, xmin, xmax, ymin, ymax, mirror);
}

function finishSideTex(c, xmin, xmax, ymin, ymax, mirror) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  // map profile coords → [0,1]
  const sx = xmax - xmin;
  const sy = ymax - ymin;
  if (mirror) {
    t.repeat.set(-1 / sx, 1 / sy);
    t.offset.set(xmax / sx, -ymin / sy);
  } else {
    t.repeat.set(1 / sx, 1 / sy);
    t.offset.set(-xmin / sx, -ymin / sy);
  }
  return t;
}

/** Small canvas texture for bonnet / roof / windscreen decals. Top of canvas = toward the rear. */
function decalTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const centreText = (g, str, x, y, size, color, font = 'Arial Black, Arial', weight = '900') => {
  g.font = `${weight} ${size}px ${font}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = color;
  g.fillText(str, x, y);
};

export function topDecals(livery) {
  const n = livery.number;
  switch (livery.paint) {
    case 'sony':
      return {
        bonnet: decalTex(256, 256, (g, w, h) => {
          g.fillStyle = '#f6f6f6';
          g.fillRect(0, 0, w, h);
          ['#5aa9e6', '#2c2a86', '#d6202a'].forEach((c, k) => {
            g.fillStyle = c;
            g.fillRect(0, 20 + k * 22, w, 22);
          });
          centreText(g, 'SONIQ', w / 2, 170, 70, '#14215e');
        }),
        roof: roofNumber(n, '#f6f6f6'),
        sun: 'SONIQ Car Audio',
        sunBg: '#f6f6f6',
        sunFg: '#14215e'
      };
    case 'nissan':
      return {
        bonnet: decalTex(256, 256, (g, w, h) => {
          g.fillStyle = '#d71920';
          g.fillRect(0, 0, w, h);
          centreText(g, 'NOVA', w / 2, 70, 52, '#ffffff');
          g.fillStyle = '#fff';
          g.fillRect(w / 2 - 34, 120, 68, 80);
          centreText(g, n, w / 2, 162, 64, '#111');
        }),
        roof: roofNumber(n, '#d71920'),
        sun: 'NOVA',
        sunBg: '#ffffff',
        sunFg: '#d71920'
      };
    case 'mobil':
      return {
        bonnet: decalTex(256, 256, (g, w, h) => {
          g.fillStyle = '#f6f6f6';
          g.fillRect(0, 0, w, h);
          g.fillStyle = '#1d3f94';
          g.fillRect(0, 200, w, 56);
          centreText(g, 'Petrolux', w / 2, 110, 64, '#0b3c9e');
        }),
        roof: roofNumber(n, '#f6f6f6'),
        sun: 'Petrolux One',
        sunBg: '#f6f6f6',
        sunFg: '#0b3c9e'
      };
    default:
      return {
        bonnet: decalTex(256, 256, (g, w, h) => {
          g.fillStyle = '#1a1a1a';
          g.fillRect(0, 0, w, h);
          g.fillStyle = '#d71920';
          g.beginPath();
          g.arc(w / 2, 120, 60, 0, Math.PI * 2);
          g.fill();
          centreText(g, 'STARFUEL', w / 2, 120, 34, '#fff');
        }),
        roof: roofNumber(n, '#1a1a1a'),
        sun: 'STARFUEL',
        sunBg: '#d71920',
        sunFg: '#ffffff'
      };
  }
}
function roofNumber(n, bg) {
  return decalTex(256, 256, (g, w, h) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(w / 2, h / 2, 90, 0, Math.PI * 2);
    g.fill();
    g.save();
    g.translate(w / 2, h / 2);
    g.rotate(Math.PI); // readable from the side/front in TV shots
    centreText(g, n, 0, 6, 110, '#111');
    g.restore();
  });
}

// ---------------------------------------------------------------------------
// Mesh building
// ---------------------------------------------------------------------------
/**
 * Lofted body: rounded cross-sections along the car, tumblehome on the glasshouse,
 * rounded nose/tail in plan, arches cut into the sills. Sides take the livery
 * texture (UV = profile coords); near-horizontal surfaces blend to the top colour.
 */
function buildBody(model, livery, texR, texL) {
  const polys = [model.lower, model.cabin];
  const topAt = (x) => {
    let best = -1;
    for (const P of polys)
      for (let i = 0; i < P.length; i++) {
        const a = P[i];
        const b = P[(i + 1) % P.length];
        if (a[0] === b[0] || (a[0] - x) * (b[0] - x) > 0) continue;
        best = Math.max(best, a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]));
      }
    return best;
  };
  const xs = model.lower.map((p) => p[0]);
  const xmin = Math.min(...xs) + 0.004;
  const xmax = Math.max(...xs) - 0.004;
  const ybase = Math.min(...model.lower.map((p) => p[1]));
  const W2 = model.width / 2;
  const C2 = model.cabinWidth / 2;
  const R = model.wheelR + 0.1;
  const N = 96;

  const rings = [];
  for (let k = 0; k < N; k++) {
    const z = xmin + ((xmax - xmin) * k) / (N - 1);
    const yt = topAt(z);
    let yb = ybase;
    for (const wz of model.wheels) {
      const dz = z - wz;
      if (Math.abs(dz) < R) yb = Math.max(yb, ybase + Math.sqrt(R * R - dz * dz));
    }
    yb = Math.min(yb, yt - 0.14);
    const e = Math.max(0, 1 - Math.min(xmax - z, z - xmin) / 0.5);
    const hw = W2 - 0.12 * e * e;
    const hc = Math.min(hw - 0.05, C2) - 0.05 * e * e;
    const ybl = Math.min(model.belt, yt);
    const p5 = ybl - 0.05;
    const p3 = Math.min(yb + 0.07, p5 - 0.02);
    const ring = [
      [0, yb],
      [hw - 0.07, yb],
      [hw - 0.015, Math.min(yb + 0.025, p3 - 0.01)],
      [hw, p3],
      [hw + 0.006, (p3 + p5) / 2],
      [hw, p5],
      [hw - 0.02, ybl]
    ];
    const cabin = yt - ybl > 0.06;
    for (let j = 1; j <= 4; j++) {
      const t = j / 5;
      if (cabin) ring.push([hw - 0.03 + (hc - (hw - 0.03)) * t, ybl + (yt - 0.05 - ybl) * t]);
      else ring.push([hw - 0.02 - 0.1 * t, ybl + (yt - ybl) * t]);
    }
    if (cabin) ring.push([hc - 0.05, yt - 0.01], [hc * 0.5, yt], [0, yt + 0.005]);
    else ring.push([hw - 0.14, yt], [(hw - 0.14) * 0.5, yt + 0.008], [0, yt + 0.012]);
    rings.push({ z, pts: ring });
  }
  const M = rings[0].pts.length;

  const topCol = new THREE.Color(livery.top);
  const sideMat = (tex) => {
    const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.28, metalness: 0.25 });
    m.userData.uTop = { value: topCol };
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uTop = m.userData.uTop;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vObjN;')
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvObjN = objectNormal;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vObjN;\nuniform vec3 uTop;')
        .replace(
          '#include <map_fragment>',
          '#include <map_fragment>\n{ float sideW = smoothstep(0.3, 0.6, abs(normalize(vObjN).x)); diffuseColor.rgb = mix(uTop, diffuseColor.rgb, sideW); }'
        );
    };
    m.customProgramCacheKey = () => 'car-body-v1';
    return m;
  };

  const half = (sign, tex) => {
    const pos = [];
    const uv = [];
    for (const r of rings)
      for (const [x, y] of r.pts) {
        pos.push(sign * x, y, r.z);
        uv.push(r.z, y);
      }
    const idx = [];
    for (let k = 0; k < N - 1; k++)
      for (let j = 0; j < M - 1; j++) {
        const a = k * M + j;
        const b = (k + 1) * M + j;
        const c = b + 1;
        const d = a + 1;
        idx.push(a, b, d, b, c, d);
      }
    // make faces point outward: test a mid-side quad
    const P = (i) => new THREE.Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
    const k0 = Math.floor(N / 2) * M + 4;
    const nrm = new THREE.Vector3().crossVectors(P(k0 + M).sub(P(k0)), P(k0 + 1).sub(P(k0)));
    if (Math.sign(nrm.x) !== sign) for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, sideMat(tex));
    mesh.castShadow = true;
    return mesh;
  };

  // end caps (nose + tail faces), plain top colour
  const capPos = [];
  for (const r of [rings[0], rings[N - 1]]) {
    const loop = [...r.pts.map(([x, y]) => [x, y]), ...r.pts.slice(1, -1).reverse().map(([x, y]) => [-x, y])];
    const cy = loop.reduce((s, p) => s + p[1], 0) / loop.length;
    for (let i = 0; i < loop.length; i++) {
      const a = loop[i];
      const b = loop[(i + 1) % loop.length];
      capPos.push(0, cy, r.z, a[0], a[1], r.z, b[0], b[1], r.z);
    }
  }
  const capG = new THREE.BufferGeometry();
  capG.setAttribute('position', new THREE.Float32BufferAttribute(capPos, 3));
  capG.computeVertexNormals();
  const caps = new THREE.Mesh(capG, new THREE.MeshStandardMaterial({ color: livery.top, roughness: 0.3, metalness: 0.25, side: THREE.DoubleSide }));

  const g = new THREE.Group();
  g.add(half(1, texL), half(-1, texR), caps);
  return g;
}

/** Plane lying on a profile segment (front point, rear point), centred across the car. */
function segmentPlane(front, rear, width, material, lift = 0.006) {
  const [xf, yf] = front;
  const [xr, yr] = rear;
  const len = Math.hypot(xf - xr, yf - yr);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(width, len), material);
  const a = Math.atan2(yr - yf, xf - xr);
  m.rotation.x = -Math.PI / 2 + a;
  m.position.set(0, (yf + yr) / 2 + Math.cos(a) * lift, (xf + xr) / 2 + Math.sin(a) * lift);
  return m;
}

/** Build a car mesh. Local forward is +z, origin on the ground under the car's centre. */
export function makeCarMesh(liveryOrId) {
  const livery = typeof liveryOrId === 'string' ? LIVERIES.find((l) => l.id === liveryOrId) : liveryOrId;
  const model = MODELS[livery.model];
  const car = new THREE.Group();
  const W = model.width;
  const Wc = model.cabinWidth;
  const top = new THREE.MeshStandardMaterial({ color: livery.top, roughness: 0.32, metalness: 0.25 });
  const black = new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.5, metalness: 0.2 });
  const glassMat = new THREE.MeshStandardMaterial({ color: '#1b232b', roughness: 0.08, metalness: 0.85 });

  const body = buildBody(model, livery, paintSide(model, livery, false), paintSide(model, livery, true));
  car.add(body);

  // bonnet / roof / glass decals
  const d = topDecals(livery);
  car.add(segmentPlane(model.bonnet[0], model.bonnet[1], W - 0.42, new THREE.MeshStandardMaterial({ map: d.bonnet, roughness: 0.3, metalness: 0.2 }), 0.02));
  car.add(segmentPlane(model.roof[0], model.roof[1], Wc - 0.24, new THREE.MeshStandardMaterial({ map: d.roof, roughness: 0.3 }), 0.02));
  const ws = decalTex(256, 128, (g, w, h) => {
    g.fillStyle = '#1b232b';
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(150,180,200,0.25)';
    g.fillRect(0, h * 0.55, w, h * 0.45);
    g.fillStyle = d.sunBg;
    g.fillRect(0, 0, w, 30);
    centreText(g, d.sun, w / 2, 16, 22, d.sunFg, 'Arial', '800');
  });
  car.add(segmentPlane(model.windscreen[0], model.windscreen[1], Wc - 0.14, new THREE.MeshStandardMaterial({ map: ws, roughness: 0.08, metalness: 0.7 }), 0.02));
  car.add(segmentPlane(model.rearScreen[0], model.rearScreen[1], Wc - 0.16, glassMat, 0.02));

  const add = (geo, mat, x, y, z) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    car.add(m);
    return m;
  };
  const front = model.lower[model.lower.length - 3][0];
  const rear = model.lower[0][0];
  // splitter, skirts, mirrors
  add(new THREE.BoxGeometry(W + 0.02, 0.06, 0.3), black, 0, 0.24, front + 0.02);
  for (const s of [-1, 1]) {
    const skirtLen = model.wheels[0] - model.wheels[1] - 2 * (model.wheelR + 0.16);
    add(new THREE.BoxGeometry(0.05, 0.06, skirtLen), black, s * (W / 2 - 0.03), 0.23, (model.wheels[0] + model.wheels[1]) / 2);
    add(new THREE.BoxGeometry(0.16, 0.1, 0.12), top, s * (W / 2 + 0.02), model.belt + 0.06, model.windscreen[0][0] - 0.12);
  }

  // headlights / grille
  const lamp = new THREE.MeshStandardMaterial({ color: '#fff8dc', emissive: '#6b6550', roughness: 0.1 });
  // x of the silhouette's front/back face at height y
  const faceAt = (y, front) => {
    let best = front ? -9 : 9;
    const P = model.lower;
    for (let i = 0; i < P.length; i++) {
      const a = P[i];
      const b = P[(i + 1) % P.length];
      if (a[1] === b[1] || (a[1] - y) * (b[1] - y) > 0) continue;
      const x = a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]);
      best = front ? Math.max(best, x) : Math.min(best, x);
    }
    return best;
  };
  const nose = Math.max(...model.lower.map((p) => p[0])) - 0.02;
  const fz = (y) => faceAt(y, true) - 0.01; // lamp face sits on the nose surface
  const lampX = W / 2 - 0.42; // inboard of the rounded front corners
  if (model.sound === 'm3') {
    for (const s of [-1, 1]) {
      for (const k of [lampX - 0.12, lampX + 0.06]) add(new THREE.CylinderGeometry(0.075, 0.075, 0.04, 16), lamp, s * k, 0.6, fz(0.6)).rotation.x = Math.PI / 2;
      add(new THREE.BoxGeometry(0.12, 0.17, 0.04), black, s * 0.08, 0.6, fz(0.6)); // kidney
    }
  } else if (model.sound === 'skyline') {
    for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.38, 0.1, 0.04), lamp, s * lampX, 0.62, fz(0.62));
    add(new THREE.BoxGeometry(0.6, 0.08, 0.04), black, 0, 0.62, fz(0.62));
    add(new THREE.BoxGeometry(1.0, 0.13, 0.04), black, 0, 0.4, fz(0.4));
  } else {
    for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.44, 0.12, 0.04), lamp, s * lampX, 0.6, fz(0.6));
    add(new THREE.BoxGeometry(0.5, 0.11, 0.04), black, 0, 0.6, fz(0.6));
    add(new THREE.BoxGeometry(1.1, 0.17, 0.04), black, 0, 0.38, fz(0.38)); // big RS500 intake
  }
  // tail lights
  const tailMat = new THREE.MeshStandardMaterial({ color: '#8a0000', emissive: '#3a0000', roughness: 0.2 });
  const tz = Math.min(...model.lower.map((p) => p[0])) + 0.01;
  const rz = (y) => faceAt(y, false) + 0.01;
  const tailX = W / 2 - 0.38;
  if (model.tail === 'round') {
    for (const s of [-1, 1])
      for (const k of [tailX - 0.24, tailX]) add(new THREE.CylinderGeometry(0.085, 0.085, 0.05, 18), tailMat, s * k, 0.74, rz(0.74)).rotation.x = Math.PI / 2;
  } else if (model.tail === 'wide') {
    for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.46, 0.19, 0.04), tailMat, s * tailX, 0.7, rz(0.7));
  } else {
    for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.44, 0.14, 0.04), tailMat, s * tailX, 0.76, rz(0.76));
  }
  // rear valance + number plate
  add(new THREE.BoxGeometry(W - 0.34, 0.18, 0.06), black, 0, 0.3, tz);
  add(new THREE.BoxGeometry(0.52, 0.12, 0.02), new THREE.MeshStandardMaterial({ color: '#f2f2f2' }), 0, 0.5, tz - 0.01);
  // rear wing(s)
  const wing = model.wing;
  const wingMat = new THREE.MeshStandardMaterial({ color: wing.color, roughness: 0.4 });
  add(new THREE.BoxGeometry(wing.w, 0.05, wing.d), wingMat, 0, wing.y, wing.x);
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.04, 0.16, wing.d), wingMat, s * wing.w / 2, wing.y - 0.07, wing.x);
  if (wing.lower) add(new THREE.BoxGeometry(W - 0.2, 0.05, 0.3), wingMat, 0, model.belt - 0.06, tz + 0.12); // RS500 lower lip
  else for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.04, 0.16, 0.06), black, s * 0.55, wing.y - 0.1, wing.x);

  // wheels
  const r = model.wheelR;
  const tyre = new THREE.MeshStandardMaterial({ color: '#111', roughness: 0.9 });
  const rimMat = new THREE.MeshStandardMaterial({ color: model.rim, roughness: 0.3, metalness: 0.6 });
  const wheelG = new THREE.CylinderGeometry(r, r, 0.27, 20);
  wheelG.rotateZ(Math.PI / 2);
  const rimG = new THREE.CylinderGeometry(r * 0.68, r * 0.68, 0.28, 12);
  rimG.rotateZ(Math.PI / 2);
  const spokeG = new THREE.BoxGeometry(0.285, r * 1.3, 0.04);
  const wheels = [];
  model.wheels.forEach((z, k) => {
    for (const s of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(s * (W / 2 - 0.15), r, z);
      const w = new THREE.Mesh(wheelG, tyre);
      w.castShadow = true;
      w.add(new THREE.Mesh(rimG, rimMat));
      for (let a = 0; a < 3; a++) {
        const sp = new THREE.Mesh(spokeG, black);
        sp.rotation.x = (a * Math.PI) / 3;
        w.add(sp);
      }
      pivot.add(w);
      car.add(pivot);
      wheels.push({ pivot, wheel: w, front: k === 0 });
    }
  });
  car.userData.wheels = wheels;
  car.userData.model = livery.model;
  return car;
}

export function animateWheels(mesh, speed, steer, dt, player = null) {
  for (const w of mesh.userData.wheels) {
    const driven = !w.front || (player?.spec.awd && !player.burnout);
    const contactSpeed = !player ? speed
      : !w.front && player.rearLocked ? 0
      : player.burnout && w.front ? 0
      : speed + (driven ? player.wheelspin : 0);
    w.wheel.rotation.x += (contactSpeed / (w.radius || 0.32)) * dt;
    if (w.front) w.pivot.rotation.y = -steer;
  }
}

// ---------------------------------------------------------------------------
// Player physics. Heading h: forward = (sin h, cos h) in x/z.
// ---------------------------------------------------------------------------
const HALF_W = 0.95;
export const DRAG = 0.0005;

export class PlayerCar {
  constructor(track, modelId) {
    this.T = track;
    this.spec = MODELS[modelId];
    this.x = this.z = this.h = 0;
    this.vx = this.vz = 0;
    this.steer = 0;
    this.idx = 0;
    this.dist = 0;
    this.speed = 0;
    this.boost = 0;
    this.slip = 0;
    this.wheelspin = 0; // extra driven-wheel surface speed (m/s)
    this.drift = 0; // rear grip loss, 0..1
    this.yawRate = 0;
    this.burnout = false;
    this.rearLocked = false;
    this.lastHit = 0;
    this.throttle = 0;
  }

  place(x, z, h) {
    this.x = x;
    this.z = z;
    this.h = h;
    this.inPit=false;
    this.clearMotion();
    this.idx = this.T.nearestGlobal(x, z);
  }

  resetToTrack() {
    const p = this.T.samples[this.idx];
    const t = this.T.tangents[this.idx];
    this.x = p.x;
    this.z = p.z;
    this.h = Math.atan2(t.x, t.z);
    this.inPit=false;
    this.clearMotion();
  }

  clearMotion() {
    this.vx = this.vz = this.speed = this.steer = this.slip = this.wheelspin = this.drift = this.yawRate = 0;
    this.boost = this.throttle = this.lastHit = 0;
    this.burnout = this.rearLocked = this.scraping = false;
    this.impact = null;
  }

  update(dt, input) {
    const sp = this.spec;
    const fx = Math.sin(this.h);
    const fz = Math.cos(this.h);
    let vf = this.vx * fx + this.vz * fz;
    let vl = this.vx * -fz + this.vz * fx;
    const speed = Math.hypot(vf, vl);
    const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
    const ease = (a, b, rate) => a + (b - a) * (1 - Math.exp(-rate * dt));
    const g = this.gripMul ?? 1; // weather and tyre wear

    // Disabled engines cannot make power or continue smoking the rear tyres.
    const dmg = Math.min(1, this.damage ?? 0);
    const health = dmg >= 0.999 ? 0 : 1 - 0.85 * dmg ** 1.6;
    const throttle = health && (this.fuel === undefined || this.fuel > 0) ? input.throttle : 0;
    this.throttle = throttle;
    const lock = sp.lock / (1 + Math.abs(vf) / 22);
    this.steer = ease(this.steer, input.steer * lock, 12);
    this.boost = sp.turbo > 0 ? ease(this.boost, throttle > 0 ? 1 : 0, throttle > 0 ? 1 / sp.turbo : 6) : throttle;
    const power = (sp.turbo > 0 ? 0.4 + 0.6 * this.boost : 1) * health;

    // Both pedals at low speed: hold the front brakes and spin the driven axle.
    // Brake alone still reverses. Releasing the brake launches the car.
    this.burnout = throttle > 0.55 && input.brake > 0.5 && speed < (this.burnout ? 5 : 3.5);
    this.rearLocked = !!input.handbrake && throttle < 0.35 && speed > 1;
    const launch = throttle * power * sp.wheelspin * clamp(1 - speed / 17, 0, 1) / g;
    const rollingSpin = input.handbrake && throttle > 0.45 && vf >= -0.5 ? throttle * power * clamp(1 - speed / 28, 0, 1) : 0;
    const spinTarget = this.burnout ? 26 * sp.wheelspin * power * throttle : Math.max(14 * launch, 20 * rollingSpin);
    this.wheelspin = ease(this.wheelspin, spinTarget, spinTarget > this.wheelspin ? 9 : 13);
    if (!throttle || this.rearLocked) this.wheelspin = 0;

    if (this.burnout) {
      vf = ease(vf, 0, 15);
      vl = ease(vl, 0, 15);
    } else {
      if (throttle > 0) vf += sp.accel * power * throttle * (1 - Math.max(0, vf) / sp.vmax) * (1 - Math.min(0.25, this.wheelspin / 80)) * dt;
      if (input.brake > 0) {
        if (vf > 0.5 || throttle > 0) vf = Math.max(0, vf - sp.brake * input.brake * dt);
        else vf = Math.max(-12, vf - 7 * input.brake * dt);
      }
      vf -= vf * Math.abs(vf) * DRAG * dt;
      if (throttle === 0 && input.brake === 0) vf -= Math.sign(vf) * Math.min(Math.abs(vf), 1.6 * dt);
      if (input.handbrake) vf -= Math.sign(vf) * Math.min(Math.abs(vf), (rollingSpin > 0 ? 3.0 : 8.5) * dt);
    }

    // Grip falls progressively as the rear tyres saturate. RWD cars break loose
    // under power, AWD is more planted; the handbrake deliberately releases grip.
    const steerDemand = Math.abs(vf * vf * Math.tan(this.steer) / 2.6) / (sp.maxLat * g);
    const powerSlide = sp.oversteer * throttle * power * clamp((speed - 5) / 12, 0, 1);
    const turnSlide = clamp((steerDemand - (0.9 - 0.48 * powerSlide)) / 0.8, 0, 1);
    const countersteering = input.steer * this.yawRate < -0.12;
    const driftTarget = this.burnout ? 0 : Math.max(
      input.handbrake && speed > 2 ? 1 : 0,
      turnSlide * (0.25 + 0.75 * powerSlide),
      throttle > 0.4 && !countersteering ? clamp(Math.abs(vl) / 5, 0, 1) * powerSlide : 0
    );
    this.drift = ease(this.drift, driftTarget, driftTarget > this.drift ? 8 : countersteering || throttle < 0.15 ? 6 : 3.2);
    let yaw = (vf / 2.6) * Math.tan(this.steer) * (1 + this.drift * (0.75 + powerSlide * 0.5));
    const yawLimit = Math.min(1.9, sp.maxLat * g * (1 + this.drift * 0.7) / Math.max(1, Math.abs(vf)));
    yaw = clamp(yaw, -yawLimit, yawLimit);
    if (this.burnout) yaw = 0;
    this.yawRate = ease(this.yawRate, yaw, countersteering ? 13 : 9);
    const turn = this.yawRate * dt;
    this.h -= turn;

    // Keep the momentum pointing where the car was actually travelling, not
    // where its nose just turned. Resolve it into the new heading before
    // applying lateral tyre grip; a sliding car now moves sideways.
    const c = Math.cos(turn), sn = Math.sin(turn);
    const nextVf = vf * c + vl * sn;
    vl = vl * c - vf * sn;
    vf = nextVf;
    const grip = Math.max(0.85, sp.grip * g * (1 - 0.83 * this.drift));
    vl *= Math.exp(-grip * dt);
    if (this.burnout && Math.abs(vf) < 0.02 && Math.abs(vl) < 0.02) vf = vl = 0;
    this.slip = Math.abs(vl) + (this.rearLocked ? Math.min(7, speed * 0.4) : input.brake > 0.7 && speed > 20 ? 1.5 : 0);

    const nfx = Math.sin(this.h);
    const nfz = Math.cos(this.h);
    this.vx = nfx * vf - nfz * vl;
    this.vz = nfz * vf + nfx * vl;

    if(this.inPit){const v=Math.hypot(this.vx,this.vz);if(v>PIT_SPEED){this.vx*=PIT_SPEED/v;this.vz*=PIT_SPEED/v;}}
    this.x += this.vx * dt;
    this.z += this.vz * dt;

    const T = this.T;
    const prev = this.idx;
    this.idx = T.nearestLocal(this.x, this.z, this.idx, 40);
    let di = this.idx - prev;
    if (di > T.samples.length / 2) di -= T.samples.length;
    if (di < -T.samples.length / 2) di += T.samples.length;
    this.dist += di * T.ds;

    this.lastHit = 0;
    const lat = T.lateral(this.x, this.z, this.idx);
    const lim = TRACK_WIDTH / 2 + 0.4 - HALF_W;
    const bounds=T.pit?pitBounds(T.pit,T,this.dist,lat,this.inPit,HALF_W):{min:-lim,max:lim,inPit:false};
    this.inPit=bounds.inPit;
    if (lat>bounds.max||lat<bounds.min) {
      const s=lat>bounds.max?1:-1;
      const n = T.normals[this.idx];
      const push = lat-(s>0?bounds.max:bounds.min);
      this.x -= n.x * push;
      this.z -= n.z * push;
      const vn = this.vx * n.x + this.vz * n.z;
      if (vn * s > 0 && Math.abs(vn) < 1.5) {
        // resting or leaning on the wall: just stop going into it (no crash, no bounce)
        this.vx -= n.x * vn;
        this.vz -= n.z * vn;
      } else if (vn * s > 0) {
        this.lastHit = Math.abs(vn);
        this.impact = { nx: n.x * s, nz: n.z * s, speed: Math.abs(vn) }; // towards the wall
        this.vx -= n.x * vn * 1.35;
        this.vz -= n.z * vn * 1.35;
        const scrub = Math.max(0.55, 1 - Math.abs(vn) * 0.03);
        this.vx *= scrub;
        this.vz *= scrub;
      }
      this.vx *= 1 - 0.6 * dt;
      this.vz *= 1 - 0.6 * dt;
      this.scraping = true;
    } else this.scraping = false;

    this.speed = this.vx * Math.sin(this.h) + this.vz * Math.cos(this.h);
  }
}
