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

/**
 * Stone office with a blue mansard roof and two rows of dormers.
 * Local +z faces the street. Returns a Group sitting on y=0.
 */
export function mansardBuilding({ cols = 9, floors = 4 } = {}) {
  const W = cols * 3.6;
  const H = floors * 3.8;
  const Dp = 18;
  const g = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ color: '#e6dfcc', roughness: 0.9 });
  const front = new THREE.MeshStandardMaterial({ map: stoneFacade(cols, floors), roughness: 0.85 });
  const side = front.clone();
  side.map = stoneFacade(5, floors);
  const body = new THREE.Mesh(new THREE.BoxGeometry(W, H, Dp), [side, side, stone, stone, front, stone]);
  body.position.y = H / 2;
  g.add(body);

  // cornice
  const cornice = new THREE.Mesh(new THREE.BoxGeometry(W + 1, 0.8, 1.2), stone);
  cornice.position.set(0, H + 0.2, Dp / 2);
  g.add(cornice);

  // mansard: trapezoid profile extruded along the frontage
  const MH = 6.5;
  const inset = 2.6;
  const prof = new THREE.Shape();
  prof.moveTo(-Dp / 2, 0);
  prof.lineTo(Dp / 2, 0);
  prof.lineTo(Dp / 2 - inset, MH);
  prof.lineTo(-Dp / 2 + inset, MH);
  prof.closePath();
  const roofG = new THREE.ExtrudeGeometry(prof, { depth: W, bevelEnabled: false });
  roofG.translate(0, 0, -W / 2);
  roofG.rotateY(Math.PI / 2);
  const slate = new THREE.MeshStandardMaterial({ color: '#4a6c9e', roughness: 0.55, metalness: 0.25 });
  const roof = new THREE.Mesh(roofG, slate);
  roof.position.y = H + 0.6;
  g.add(roof);

  // dormers on the street slope (two rows like the photo)
  const white = new THREE.MeshStandardMaterial({ color: '#f4f1e8', roughness: 0.7 });
  const win = new THREE.MeshStandardMaterial({ color: '#2b3440', roughness: 0.2, metalness: 0.5 });
  const slope = inset / MH;
  for (const [row, count] of [
    [0, cols],
    [1, Math.max(3, cols - 3)]
  ]) {
    const yLocal = 1.0 + row * 3.0;
    const zFace = Dp / 2 - slope * yLocal;
    for (let k = 0; k < count; k++) {
      const x = (k - (count - 1) / 2) * (W / cols) * (row ? 1.15 : 1);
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
      d.position.set(x, H + 0.6 + yLocal - 0.6, zFace - 0.4);
      g.add(d);
    }
  }
  // central pediment
  const ped = prism(9, 2.6, 0.8, white);
  ped.rotation.y = Math.PI / 2;
  ped.position.set(0, H + 0.8, Dp / 2 + 0.2);
  g.add(ped);
  // flagpole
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
  return g;
}

/** Banded red-brick block with projecting oriel bays and a cornice. */
export function bandedBrickBuilding({ cols = 7, floors = 6 } = {}) {
  const W = cols * 3.5;
  const H = floors * 3.6;
  const Dp = 16;
  const g = new THREE.Group();
  const brick = new THREE.MeshStandardMaterial({ map: brickFacade(cols, floors), roughness: 0.9 });
  const brickSide = brick.clone();
  brickSide.map = brickFacade(4, floors);
  const plain = new THREE.MeshStandardMaterial({ color: '#8e3f30', roughness: 0.9 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(W, H, Dp), [brickSide, brickSide, plain, plain, brick, plain]);
  body.position.y = H / 2;
  g.add(body);

  // oriel bay windows on floors 2..n
  const bayMat = new THREE.MeshStandardMaterial({ map: brickFacade(1, floors - 1), roughness: 0.85 });
  const bayW = 3.2;
  for (const c of [1, Math.floor(cols / 2), cols - 2]) {
    const bay = new THREE.Mesh(new THREE.BoxGeometry(bayW, H - 3.6, 1.1), [plain, plain, plain, plain, bayMat, plain]);
    bay.position.set((c - (cols - 1) / 2) * 3.5, 3.6 + (H - 3.6) / 2, Dp / 2 + 0.55);
    g.add(bay);
  }
  // cornice + parapet
  const stone = new THREE.MeshStandardMaterial({ color: '#efe9dc', roughness: 0.8 });
  const cornice = new THREE.Mesh(new THREE.BoxGeometry(W + 1.2, 0.9, 1.6), stone);
  cornice.position.set(0, H, Dp / 2);
  g.add(cornice);
  const parapet = new THREE.Mesh(new THREE.BoxGeometry(W, 1.4, 0.5), stone);
  parapet.position.set(0, H + 1.1, Dp / 2 - 0.2);
  g.add(parapet);
  // ground floor shopfront awnings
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
