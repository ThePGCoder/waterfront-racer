// src/lib/game/heritage.js  [codebase: waterfront-racer]
// Detailed "key buildings" along the city side of Jervois Quay, modelled on
// period photos of the start straight: a stone office block with a blue
// mansard roof and dormers, and a banded red-brick block with oriel bays.
import * as THREE from 'three';

function tex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const glass = (g, x, y, w, h, arch = false) => {
  g.fillStyle = '#2b3440';
  g.beginPath();
  if (arch) {
    g.moveTo(x, y + h);
    g.lineTo(x, y + w / 2);
    g.arc(x + w / 2, y + w / 2, w / 2, Math.PI, 0);
    g.lineTo(x + w, y + h);
  } else g.rect(x, y, w, h);
  g.fill();
  g.fillStyle = 'rgba(170,200,220,0.28)';
  g.fillRect(x + 2, y + h * 0.35, w * 0.4, h * 0.6);
  g.strokeStyle = '#f2efe6';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(x + w / 2, y + (arch ? w / 2 : 0));
  g.lineTo(x + w / 2, y + h);
  g.moveTo(x, y + h * 0.55);
  g.lineTo(x + w, y + h * 0.55);
  g.stroke();
};

/** Stone facade with pilasters and arched ground floor. */
function stoneFacade(cols, floors) {
  return tex(cols * 64, floors * 64, (g, w, h) => {
    g.fillStyle = '#e9e2d0';
    g.fillRect(0, 0, w, h);
    // rusticated ground floor
    g.fillStyle = '#d9d0ba';
    g.fillRect(0, h - 64, w, 64);
    g.strokeStyle = 'rgba(120,110,90,0.35)';
    for (let y = h - 64; y < h; y += 10) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(w, y);
      g.stroke();
    }
    for (let c = 0; c < cols; c++) {
      for (let f = 0; f < floors; f++) {
        const ground = f === floors - 1;
        glass(g, c * 64 + 16, f * 64 + (ground ? 14 : 12), 32, ground ? 50 : 40, ground || f === 0);
        if (!ground) {
          // sill + hood moulding
          g.fillStyle = '#cfc5ad';
          g.fillRect(c * 64 + 12, f * 64 + 52, 40, 4);
          g.fillRect(c * 64 + 12, f * 64 + 7, 40, 4);
        }
      }
      // pilasters
      g.fillStyle = '#ddd4bf';
      g.fillRect(c * 64, 0, 6, h - 64);
    }
    // string course under top floor
    g.fillStyle = '#cdc2a8';
    g.fillRect(0, 60, w, 5);
  });
}

/** Red brick facade with white bands at each floor. */
function brickFacade(cols, floors) {
  return tex(cols * 64, floors * 64, (g, w, h) => {
    g.fillStyle = '#8e3f30';
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(0,0,0,0.12)';
    for (let y = 0; y < h; y += 4) for (let x = (y / 4) % 2 ? 0 : 6; x < w; x += 12) g.fillRect(x, y, 1, 4);
    for (let f = 0; f < floors; f++) {
      g.fillStyle = '#efe9dc';
      g.fillRect(0, f * 64 + 54, w, 8); // banding
      g.fillRect(0, f * 64 + 2, w, 4);
      for (let c = 0; c < cols; c++) glass(g, c * 64 + 14, f * 64 + 12, 36, 40, f === 0);
    }
  });
}

/** Plain facade for the white 60s/70s office blocks with balconies. */
function modernFacade(cols, floors) {
  return tex(cols * 64, floors * 64, (g, w, h) => {
    g.fillStyle = '#f0f0ec';
    g.fillRect(0, 0, w, h);
    for (let f = 0; f < floors; f++) {
      g.fillStyle = '#26303a';
      g.fillRect(0, f * 64 + 14, w, 36);
      g.fillStyle = '#e7e7e1';
      for (let c = 0; c <= cols * 2; c++) g.fillRect(c * 32 - 2, f * 64 + 14, 4, 36);
    }
  });
}

function prism(width, height, depth, mat) {
  // triangular prism: ridge along x
  const s = new THREE.Shape();
  s.moveTo(-depth / 2, 0);
  s.lineTo(depth / 2, 0);
  s.lineTo(0, height);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: width, bevelEnabled: false });
  g.translate(0, 0, -width / 2);
  g.rotateY(Math.PI / 2);
  return new THREE.Mesh(g, mat);
}

/** Hipped frustum: base W×D at y=0, top (W-2i)×(D-2i) at y=H, closed on top. */
export function hipGeometry(W, D, H, inset) {
  const b = [[-W / 2, -D / 2], [W / 2, -D / 2], [W / 2, D / 2], [-W / 2, D / 2]];
  const t = [[-W / 2 + inset, -D / 2 + inset], [W / 2 - inset, -D / 2 + inset], [W / 2 - inset, D / 2 - inset], [-W / 2 + inset, D / 2 - inset]];
  const pos = [];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    // outward-facing (counter-clockwise seen from outside)
    pos.push(b[i][0], 0, b[i][1], t[j][0], H, t[j][1], b[j][0], 0, b[j][1]);
    pos.push(b[i][0], 0, b[i][1], t[i][0], H, t[i][1], t[j][0], H, t[j][1]);
  }
  pos.push(t[0][0], H, t[0][1], t[2][0], H, t[2][1], t[1][0], H, t[1][1]);
  pos.push(t[0][0], H, t[0][1], t[3][0], H, t[3][1], t[2][0], H, t[2][1]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** Cornice ring + parapet all the way round a W×D block at height y. */
function crown(g, W, D, y, mat, { over = 0.6, thick = 0.8, parapet = 0 } = {}) {
  const c = new THREE.Mesh(new THREE.BoxGeometry(W + over * 2, thick, D + over * 2), mat);
  c.position.y = y + thick / 2;
  g.add(c);
  if (parapet > 0)
    for (const [w, d, x, z] of [
      [W, 0.45, 0, D / 2 - 0.2],
      [W, 0.45, 0, -D / 2 + 0.2],
      [0.45, D, W / 2 - 0.2, 0],
      [0.45, D, -W / 2 + 0.2, 0]
    ]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(w, parapet, d), mat);
      p.position.set(x, y + thick + parapet / 2, z);
      g.add(p);
    }
}

/**
 * Stone office with a blue hipped mansard roof and dormers (the Bond Store).
 * Built at its real footprint len × dep (local x × z), +z towards the street; windows on all four sides.
 */
export function mansardBuilding({ len, dep = 18, floors = 4, cols } = {}) {
  const W = len ?? (cols ?? 9) * 3.6;
  const Dp = dep;
  const fc = Math.max(2, Math.round(W / 3.6));
  const sc = Math.max(2, Math.round(Dp / 3.6));
  const H = floors * 3.8;
  const g = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ color: '#e6dfcc', roughness: 0.9 });
  const front = new THREE.MeshStandardMaterial({ map: stoneFacade(fc, floors), roughness: 0.85 });
  const side = new THREE.MeshStandardMaterial({ map: stoneFacade(sc, floors), roughness: 0.85 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(W, H, Dp), [side, side, stone, stone, front, front]);
  body.position.y = H / 2;
  g.add(body);
  crown(g, W, Dp, H - 0.2, stone, { over: 0.6, thick: 0.8 });

  // hipped mansard on all four sides
  const MH = 6.5;
  const inset = Math.min(2.6, Dp / 3);
  const slate = new THREE.MeshStandardMaterial({ color: '#4a6c9e', roughness: 0.55, metalness: 0.25 });
  const roof = new THREE.Mesh(hipGeometry(W, Dp, MH, inset), slate);
  roof.position.y = H + 0.6;
  g.add(roof);

  // dormers: two rows on the long slopes, one row on the ends
  const white = new THREE.MeshStandardMaterial({ color: '#f4f1e8', roughness: 0.7 });
  const win = new THREE.MeshStandardMaterial({ color: '#2b3440', roughness: 0.2, metalness: 0.5 });
  const slope = inset / MH;
  const dormer = () => {
    const d = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.8, 2.0, 1.6), white);
    box.position.y = 1.0;
    d.add(box);
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.3), win);
    pane.position.set(0, 1.0, 0.81);
    d.add(pane);
    const cap = prism(1.6, 0.9, 2.1, white);
    cap.rotation.y = Math.PI / 2;
    cap.position.y = 2.0;
    d.add(cap);
    return d;
  };
  for (const face of [0, 1, 2, 3]) {
    const along = face < 2 ? W : Dp; // length of this slope's eave
    const half = face < 2 ? Dp / 2 : W / 2; // distance from centre to this eave
    const rows = face < 2 ? [[0, fc], [1, Math.max(2, fc - 3)]] : [[0, Math.max(1, sc - 2)]];
    for (const [row, count] of rows) {
      const yLocal = 1.0 + row * 3.0;
      const off = half - slope * yLocal - 0.4;
      const usable = along - 2 * (inset + 1.2);
      for (let k = 0; k < count; k++) {
        const t = count === 1 ? 0 : (k / (count - 1) - 0.5) * usable;
        const d = dormer();
        d.rotation.y = [0, Math.PI, Math.PI / 2, -Math.PI / 2][face];
        const [x, z] = [[t, off], [t, -off], [off, t], [-off, t]][face];
        d.position.set(x, H + yLocal, z);
        g.add(d);
      }
    }
  }
  // central pediment on the street front
  const ped = prism(Math.min(9, W / 3), 2.6, 0.8, white);
  ped.rotation.y = Math.PI / 2;
  ped.position.set(0, H + 0.8, Dp / 2 + 0.2);
  g.add(ped);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 6), white);
  pole.position.set(0, H + MH + 3.5, 0);
  g.add(pole);

  g.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  g.userData.width = W;
  g.userData.depth = Dp;
  return g;
}

/** Banded red-brick block with oriel bays, built at its real footprint; brick and windows on all sides. */
export function bandedBrickBuilding({ len, dep = 16, floors = 6, cols } = {}) {
  const W = len ?? (cols ?? 7) * 3.5;
  const Dp = dep;
  const fc = Math.max(2, Math.round(W / 3.5));
  const sc = Math.max(2, Math.round(Dp / 3.5));
  const H = floors * 3.6;
  const g = new THREE.Group();
  const brick = new THREE.MeshStandardMaterial({ map: brickFacade(fc, floors), roughness: 0.9 });
  const brickSide = new THREE.MeshStandardMaterial({ map: brickFacade(sc, floors), roughness: 0.9 });
  const plain = new THREE.MeshStandardMaterial({ color: '#8e3f30', roughness: 0.9 });
  const roofMat = new THREE.MeshStandardMaterial({ color: '#6f6a62', roughness: 0.95 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(W, H, Dp), [brickSide, brickSide, roofMat, plain, brick, brick]);
  body.position.y = H / 2;
  g.add(body);

  // oriel bay windows on the street front
  const bayMat = new THREE.MeshStandardMaterial({ map: brickFacade(1, floors - 1), roughness: 0.85 });
  const bayW = 3.2;
  const bays = fc >= 6 ? [1, Math.floor(fc / 2), fc - 2] : [Math.floor(fc / 2)];
  for (const c of bays) {
    const bay = new THREE.Mesh(new THREE.BoxGeometry(bayW, H - 3.6, 1.1), [plain, plain, plain, plain, bayMat, plain]);
    bay.position.set((c - (fc - 1) / 2) * (W / fc), 3.6 + (H - 3.6) / 2, Dp / 2 + 0.55);
    g.add(bay);
  }
  const stone = new THREE.MeshStandardMaterial({ color: '#efe9dc', roughness: 0.8 });
  crown(g, W, Dp, H - 0.45, stone, { over: 0.6, thick: 0.9, parapet: 1.2 });
  // ground floor shopfront awning
  const awn = new THREE.Mesh(new THREE.BoxGeometry(W, 0.25, 2.4), new THREE.MeshStandardMaterial({ color: '#3a3f2c' }));
  awn.position.set(0, 3.4, Dp / 2 + 1.2);
  g.add(awn);

  g.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  g.userData.width = W;
  g.userData.depth = Dp;
  return g;
}

/** 1970s white office block with balcony bands. */
export function modernBlock({ cols = 8, floors = 7 } = {}) {
  const W = cols * 3.5;
  const H = floors * 3.4;
  const Dp = 18;
  const g = new THREE.Group();
  const f = new THREE.MeshStandardMaterial({ map: modernFacade(cols, floors), roughness: 0.6 });
  const s = f.clone();
  s.map = modernFacade(5, floors);
  const top = new THREE.MeshStandardMaterial({ color: '#d9d9d2' });
  const body = new THREE.Mesh(new THREE.BoxGeometry(W, H, Dp), [s, s, top, top, f, top]);
  body.position.y = H / 2;
  g.add(body);
  for (let k = 1; k < floors; k++) {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(W + 0.4, 0.3, 1.4), top);
    slab.position.set(0, k * 3.4 - 0.2, Dp / 2 + 0.7);
    g.add(slab);
  }
  g.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  g.userData.width = W;
  return g;
}
