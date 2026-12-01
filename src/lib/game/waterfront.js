// src/lib/game/waterfront.js  [codebase: waterfront-racer]
// Frank Kitts Park (from 1990; carparks before), and BP House on Customhouse Quay.
// Positions use the Jervois Quay frame: jq(s, off) — s along the quay from
// Hunter St, off = metres toward the harbour.
import * as THREE from 'three';
import { jq } from './track.js';
import { pohutukawaGeometry, cabbageTreeGeometry, plantTrees } from './nature.js';

const HARBOUR = Math.atan2(0.866, -0.5); // rotation that points local +z at the harbour

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const shadowed = (o) => {
  o.traverse((m) => {
    if (m.isMesh) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
  });
  return o;
};

/**
 * clear(x, z, r) → true if a footprint of radius r at (x,z) is clear of the track.
 * Returns { avoid: [...] } so the city generator keeps out.
 */
export function buildFrankKitts(scene, year, rand, clear, onLand) {
  const avoid = [];
  if (year < 1990) {
    // pre-park: harbour board carparks with rows of 80s cars
    const spots = [];
    for (let s = 120; s <= 400; s += 6)
      for (const off of [40, 46, 60, 66, 80, 86]) {
        if (rand() < 0.35) continue;
        const [x, z] = jq(s, off);
        if (onLand(x, z) && clear(x, z, 4)) spots.push([x, z]);
      }
    const g = new THREE.BoxGeometry(1.7, 1.3, 4.3);
    g.translate(0, 0.65, 0);
    const mesh = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.3 }), spots.length);
    const cols = ['#9b1c1c', '#e8e4d8', '#2a3f6b', '#5a5a5a', '#8a7a3a', '#1f4d2e', '#d8c49a', '#222'];
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), HARBOUR);
    const one = new THREE.Vector3(1, 1, 1);
    const c = new THREE.Color();
    spots.forEach(([x, z], k) => {
      m4.compose(new THREE.Vector3(x, 0, z), q, one);
      mesh.setMatrixAt(k, m4);
      mesh.setColorAt(k, c.set(cols[k % cols.length]));
    });
    mesh.castShadow = true;
    scene.add(mesh);
    return { avoid };
  }

  const grassTop = new THREE.MeshStandardMaterial({ color: '#6a9e48', roughness: 1 });
  const wallMat = new THREE.MeshStandardMaterial({ color: '#c9c2b2', roughness: 0.9 });
  const place = (obj, s, off, extraRot = 0) => {
    const [x, z] = jq(s, off);
    obj.position.set(x, obj.position.y, z);
    obj.rotation.y = HARBOUR + extraRot;
    scene.add(shadowed(obj));
    return [x, z];
  };

  // --- raised lawns with low concrete edges ---------------------------------
  const lawns = [];
  for (let s = 126; s <= 390; s += 48)
    for (const [o0, o1] of [
      [30, 66],
      [72, 110]
    ]) {
      if (s >= 230 && s <= 280 && o0 === 70) continue; // amphitheatre goes here
      if (s < 150 && o0 === 70) continue; // playground
      lawns.push([s, (o0 + o1) / 2, o1 - o0, 44]);
    }
  for (const [s, off, wOff, len] of lawns) {
    const [x, z] = jq(s, off);
    // every corner and edge midpoint must be on land and clear of the track
    let ok = true;
    for (const ds of [-0.5, 0, 0.5])
      for (const dOff of [-0.5, 0, 0.5]) {
        const [cx, cz] = jq(s + ds * len, off + dOff * wOff);
        if (!onLand(cx, cz) || !clear(cx, cz, 1.5)) ok = false;
      }
    if (!ok) continue;
    const h = 0.6 + rand() * 0.5;
    const box = new THREE.Mesh(new THREE.BoxGeometry(len, h, wOff), [wallMat, wallMat, grassTop, wallMat, wallMat, wallMat]);
    box.position.y = h / 2;
    // box local x along the quay, local z toward the harbour
    place(box, s, off, 0); // local x runs along the quay, local z toward the harbour
  }

  // --- amphitheatre: stepped grass terraces around a harbour-facing stage --
  {
    const g = new THREE.Group();
    const steps = 6;
    const ampGrass = grassTop.clone();
    ampGrass.side = THREE.DoubleSide; // annulus caps wind inward
    const ampWall = wallMat.clone();
    ampWall.side = THREE.DoubleSide;
    for (let i = 0; i < steps; i++) {
      const r0 = 7 + i * 2.6;
      const r1 = r0 + 2.6;
      const sh = new THREE.Shape();
      sh.absarc(0, 0, r1, Math.PI / 2, (Math.PI * 3) / 2, false);
      sh.absarc(0, 0, r0, (Math.PI * 3) / 2, Math.PI / 2, true);
      const h = 0.35 + i * 0.32;
      const geo = new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false, curveSegments: 24 });
      geo.rotateX(-Math.PI / 2); // shape x/y → world x/−z, depth → +y
      const m = new THREE.Mesh(geo, [ampGrass, ampWall]);
      g.add(m);
    }
    // stage
    const stage = new THREE.Mesh(new THREE.CylinderGeometry(6.5, 6.5, 0.3, 32, 1, false, 0, Math.PI), wallMat);
    stage.position.y = 0.15;
    g.add(stage);
    // seats open toward local +x → rotate so +x faces the harbour
    const [x, z] = place(g, 255, 88, -Math.PI / 2);
    avoid.push({ x, z, r: 26 });
  }

  // --- playground near the Events Centre end --------------------------------
  {
    const g = new THREE.Group();
    const soft = new THREE.Mesh(new THREE.CylinderGeometry(13, 13, 0.08, 40), new THREE.MeshStandardMaterial({ color: '#2f6fb5', roughness: 1 }));
    soft.position.y = 0.04;
    g.add(soft);
    const blue = new THREE.MeshStandardMaterial({ color: '#2a76d2', roughness: 0.5 });
    const orange = new THREE.MeshStandardMaterial({ color: '#f28a1c', roughness: 0.5 });
    const red = new THREE.MeshStandardMaterial({ color: '#d6402a', roughness: 0.5 });
    // tower
    const tower = new THREE.Mesh(new THREE.BoxGeometry(3, 4, 3), blue);
    tower.position.set(-2, 2, 0);
    g.add(tower);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(2.6, 2, 4), red);
    roof.position.set(-2, 5, 0);
    roof.rotation.y = Math.PI / 4;
    g.add(roof);
    // slide
    const slide = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.2, 6), orange);
    slide.position.set(-2, 1.9, 4.2);
    slide.rotation.x = 0.55;
    g.add(slide);
    // climbing frame
    for (const [x, z] of [
      [4, -3],
      [8, -3],
      [4, 3],
      [8, 3]
    ]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 3), orange);
      p.position.set(x, 1.5, z);
      g.add(p);
    }
    const bar = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.15, 6.4), blue);
    bar.position.set(6, 3, 0);
    g.add(bar);
    const [x, z] = place(g, 128, 84);
    if (!clear(x, z, 14)) scene.remove(g);
    else avoid.push({ x, z, r: 15 });
  }

  // --- fountain plaza at the lagoon end -------------------------------------
  {
    const g = new THREE.Group();
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(7, 7.4, 0.7, 40), wallMat);
    rim.position.y = 0.35;
    g.add(rim);
    const pool = new THREE.Mesh(new THREE.CylinderGeometry(6.4, 6.4, 0.72, 40), new THREE.MeshStandardMaterial({ color: '#3d7d93', roughness: 0.1, metalness: 0.3 }));
    pool.position.y = 0.37;
    g.add(pool);
    const sculpt = new THREE.Mesh(new THREE.TorusKnotGeometry(1.2, 0.3, 64, 8), new THREE.MeshStandardMaterial({ color: '#c9cdd2', metalness: 0.9, roughness: 0.25 }));
    sculpt.position.y = 2.6;
    g.add(sculpt);
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.6, 1.6), wallMat);
    plinth.position.y = 1.1;
    g.add(plinth);
    const [x, z] = place(g, 412, 70);
    if (!clear(x, z, 9)) scene.remove(g);
    else avoid.push({ x, z, r: 10 });
  }

  // --- viewing pier off the promenade ---------------------------------------
  {
    const g = new THREE.Group();
    const deck = new THREE.Mesh(new THREE.BoxGeometry(5, 0.4, 28), new THREE.MeshStandardMaterial({ color: '#8a7a64', roughness: 0.9 }));
    deck.position.set(0, 0.1, 14);
    g.add(deck);
    const rail = new THREE.MeshStandardMaterial({ color: '#e8e8e8', metalness: 0.5, roughness: 0.4 });
    for (const sx of [-2.4, 2.4]) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1, 28), rail);
      r.position.set(sx, 0.8, 14);
      g.add(r);
    }
    for (let k = 0; k < 6; k++) {
      const pile = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 3), new THREE.MeshStandardMaterial({ color: '#4a4036' }));
      pile.position.set(k % 2 ? 2 : -2, -1.4, 4 + Math.floor(k / 2) * 9);
      g.add(pile);
    }
    g.position.y = 0;
    // start just off the coast near the middle of the park
    place(g, 300, 128);
  }

  // --- trees: clusters of pōhutukawa and cabbage trees around the lawns ----
  const spots = [];
  for (let k = 0; k < 600 && spots.length < 75; k++) {
    const s = 110 + rand() * 300;
    const off = 28 + rand() * 80;
    const [x, z] = jq(s, off);
    if (!onLand(x, z) || !clear(x, z, 7)) continue;
    if (avoid.some((a) => Math.hypot(a.x - x, a.z - z) < a.r)) continue;
    // keep the middle of each lawn open, trees at lawn edges/paths
    const inLawnCore = lawns.some(([ls, lo, lw, ll]) => Math.abs(s - ls) < ll / 2 - 5 && Math.abs(off - lo) < lw / 2 - 4);
    if (inLawnCore && rand() < 0.85) continue;
    spots.push([x, z, 0.8 + rand() * 0.45]);
  }
  plantTrees(scene, spots, [pohutukawaGeometry, pohutukawaGeometry, pohutukawaGeometry, cabbageTreeGeometry], rand);

  return { avoid };
}

/** BP House (1968), 12 storeys on Customhouse Quay, with the big BP shield on the roof. */
export function buildBPHouse(scene, year) {
  const g = new THREE.Group();
  const floors = 12;
  const W = 34;
  const D = 22;
  const H = floors * 3.5;
  const facade = canvasTex(512, 512, (c, w, h) => {
    c.fillStyle = '#1c2630';
    c.fillRect(0, 0, w, h);
    for (let f = 0; f < floors; f++) {
      const y = (f / floors) * h;
      c.fillStyle = '#d8d6cf'; // spandrel bands
      c.fillRect(0, y, w, (h / floors) * 0.28);
      c.fillStyle = 'rgba(150,180,200,0.18)';
      c.fillRect(0, y + (h / floors) * 0.3, w, (h / floors) * 0.25);
    }
    c.fillStyle = '#bfbdb6';
    for (let x = 0; x < w; x += w / 16) c.fillRect(x, 0, 3, h); // mullions
  });
  const side = new THREE.MeshStandardMaterial({ map: facade, roughness: 0.35, metalness: 0.3 });
  const roofM = new THREE.MeshStandardMaterial({ color: '#8f8d86' });
  const body = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), [side, side, roofM, roofM, side, side]);
  body.position.y = H / 2 + 4;
  g.add(body);
  // podium / ground floor
  const podium = new THREE.Mesh(new THREE.BoxGeometry(W + 4, 4, D + 4), new THREE.MeshStandardMaterial({ color: '#6c6a64', roughness: 0.8 }));
  podium.position.y = 2;
  g.add(podium);
  // plant room
  const plant = new THREE.Mesh(new THREE.BoxGeometry(14, 4, 10), roofM);
  plant.position.y = H + 4 + 2;
  g.add(plant);

  // rooftop BP shield sign, facing both ways
  const shield = canvasTex(512, 600, (c, w, h) => {
    const path = () => {
      c.beginPath();
      c.moveTo(w * 0.06, h * 0.04);
      c.lineTo(w * 0.94, h * 0.04);
      c.lineTo(w * 0.94, h * 0.55);
      c.quadraticCurveTo(w * 0.94, h * 0.85, w * 0.5, h * 0.97);
      c.quadraticCurveTo(w * 0.06, h * 0.85, w * 0.06, h * 0.55);
      c.closePath();
    };
    c.clearRect(0, 0, w, h);
    path();
    c.fillStyle = '#f5d000';
    c.fill();
    c.save();
    c.translate(w / 2, h / 2);
    c.scale(0.88, 0.9);
    c.translate(-w / 2, -h / 2);
    path();
    c.fillStyle = '#007a3d';
    c.fill();
    c.restore();
    c.fillStyle = '#f5d000';
    c.font = '900 250px Arial Black, Arial';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('BP', w / 2, h * 0.46);
  });
  const signMat = new THREE.MeshBasicMaterial({ map: shield, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide, toneMapped: false });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(12, 14), signMat);
  sign.position.set(0, H + 4 + 4 + 7.5, D / 2 - 3);
  g.add(sign);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(10, 1, 0.6), roofM);
  frame.position.set(0, H + 4 + 4.4, D / 2 - 3.4);
  g.add(frame);

  const [x, z] = jq(-118, -42);
  g.position.set(x, 0, z);
  g.rotation.y = HARBOUR;
  scene.add(shadowed(g));
  void year;
  return { x, z, r: 30 };
}
