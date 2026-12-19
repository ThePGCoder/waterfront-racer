// src/lib/game/citybuild.js  [codebase: waterfront-racer]
// Builds the buildings traced from the 1993 aerial (geodata.BUILDINGS):
// footprint walls with facade textures, flat roofs, octagonal towers, and the
// heritage styles (Bond Store mansard, banded brick) fitted to their footprints.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BUILDINGS } from './geodata.js';
import { bandedBrickBuilding } from './heritage.js';
import { createLandmark, LANDMARK_KINDS, EXTRA_LANDMARKS, REPLACED_TRACES, resetLandmarkMaterials } from './waterfrontLandmarks.js';

const BAY_W = 6;
const BAY_H = 3.6;

function tex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
// one 6 m × 3.6 m bay; pixel (1,1) is plain wall (roofs sample it)
const windowTex = () =>
  tex(64, 64, (g, w, h) => {
    g.fillStyle = '#fff';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#34404b';
    g.fillRect(6, 16, 52, 32);
    g.fillStyle = 'rgba(170,195,215,0.35)';
    g.fillRect(6, 16, 22, 32);
    g.fillStyle = '#e6e6e6';
    g.fillRect(31, 16, 2, 32);
  });
const glassTex = () =>
  tex(64, 64, (g, w, h) => {
    g.fillStyle = '#fff';
    g.fillRect(0, 0, w, h);
    const grd = g.createLinearGradient(0, 0, w, h);
    grd.addColorStop(0, '#b6c8d2');
    grd.addColorStop(1, '#6b8594');
    g.fillStyle = grd;
    g.fillRect(3, 6, 58, 56);
    g.fillStyle = 'rgba(255,255,255,0.25)';
    g.fillRect(3, 6, 58, 3);
  });
const shedTex = () =>
  tex(64, 64, (g, w, h) => {
    g.fillStyle = '#fff';
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(0,0,0,0.12)';
    for (let x = 0; x < w; x += 4) g.fillRect(x, 0, 1, h); // corrugations
    g.fillStyle = '#3b3b3b';
    g.fillRect(20, 30, 24, 34); // roller door
  });
const carparkTex = () =>
  tex(64, 64, (g, w, h) => {
    g.fillStyle = '#fff';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#2a2d31';
    g.fillRect(0, 18, w, 30); // open deck
    g.fillStyle = '#fff';
    g.fillRect(30, 18, 4, 30);
  });

const STYLES = {
  white: { group: 'win', wall: '#efece4', roof: '#cfccc4' },
  concrete: { group: 'win', wall: '#d6cdb9', roof: '#b9b2a4' },
  stone: { group: 'win', wall: '#e2d9c3', roof: '#a7a39a' },
  townhall: { group: 'win', wall: '#e4dcc6', roof: '#8d8b84' },
  library: { group: 'win', wall: '#e9e4d8', roof: '#b8c3c9' },
  brick: { group: 'win', wall: '#a4563f', roof: '#8e6b5a' },
  dark: { group: 'glass', wall: '#4a5561', roof: '#3f4750' },
  glass: { group: 'glass', wall: '#8ea4b0', roof: '#5f6a72' },
  octagon: { group: 'win', wall: '#a77b5e', roof: '#7c5a47' },
  warehouse: { group: 'shed', wall: '#cdbfa6', roof: '#9a9a95' },
  shed: { group: 'shed', wall: '#d8cdb5', roof: '#8a8c8a' },
  redroof: { group: 'shed', wall: '#efe7d6', roof: '#b8473a' },
  carpark: { group: 'park', wall: '#cfcac0', roof: '#7b7d80' },
  bp: { group: 'glass', wall: '#3b4a57', roof: '#8c8a84' }
};

/** walls + roof for a footprint polygon (world [x,z]) → BufferGeometry with uv + color */
function footprintGeometry(pts, h, wallCol, roofCol) { // h: approximate height, rounded to whole floors
  const pos = [];
  const uv = [];
  const col = [];
  const wc = new THREE.Color(wallCol);
  const rc = new THREE.Color(roofCol);
  // orient the ring so the wall triangles below face outward
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x0, z0] = pts[i];
    const [x1, z1] = pts[(i + 1) % pts.length];
    area += x0 * z1 - x1 * z0;
  }
  const ring = area > 0 ? [...pts].reverse() : pts;
  // whole floors only (no half windows at the top) + a plain parapet band above them
  const floors = Math.max(1, Math.round((h - 1) / BAY_H));
  const top = floors * BAY_H;
  const PARAPET = 1.0;
  const quad = (x0, z0, x1, z1, y0, y1, u0, u1, v0, v1, shade0, shade1) => {
    pos.push(x0, y0, z0, x1, y0, z1, x1, y1, z1, x0, y0, z0, x1, y1, z1, x0, y1, z0);
    uv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
    for (const sh of [shade0, shade0, shade1, shade0, shade1, shade1]) col.push(wc.r * sh, wc.g * sh, wc.b * sh);
  };
  for (let i = 0; i < ring.length; i++) {
    const [x0, z0] = ring[i];
    const [x1, z1] = ring[(i + 1) % ring.length];
    const L = Math.hypot(x1 - x0, z1 - z0);
    // each wall gets a whole number of bays, so windows never get sliced at corners
    const bays = L < 2.5 ? 0 : Math.max(1, Math.round(L / BAY_W));
    if (bays) quad(x0, z0, x1, z1, 0, top, 0, bays, 0, floors, 0.82, 1);
    else quad(x0, z0, x1, z1, 0, top, 0.02, 0.02, 0.02, 0.02, 0.82, 1);
    quad(x0, z0, x1, z1, top, top + PARAPET, 0.02, 0.02, 0.02, 0.02, 1, 1);
  }
  h = top + 0.25; // roof sits just below the parapet
  // roof
  const shape = new THREE.Shape(ring.map(([x, z]) => new THREE.Vector2(x, z)));
  const tri = THREE.ShapeUtils.triangulateShape(shape.getPoints(), []);
  const sp = shape.getPoints();
  for (const [a, b, c] of tri) {
    // keep roof triangles facing up whatever winding the triangulator returns
    const up = (sp[c].x - sp[a].x) * (sp[b].y - sp[a].y) - (sp[b].x - sp[a].x) * (sp[c].y - sp[a].y) > 0;
    for (const k of up ? [a, b, c] : [a, c, b]) {
      pos.push(sp[k].x, h, sp[k].y);
      uv.push(0.02, 0.02);
      col.push(rc.r, rc.g, rc.b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** oriented box of a footprint: centre, long-edge length/angle, depth */
function obb(pts, preferredAngle) {
  let best = 0;
  let ang = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x0, z0] = pts[i];
    const [x1, z1] = pts[(i + 1) % pts.length];
    const L = Math.hypot(x1 - x0, z1 - z0);
    if (L > best) {
      best = L;
      ang = Math.atan2(z1 - z0, x1 - x0);
    }
  }
  if (preferredAngle !== undefined) ang = preferredAngle;
  const ca = Math.cos(-ang);
  const sa = Math.sin(-ang);
  let minA = Infinity;
  let maxA = -Infinity;
  let minB = Infinity;
  let maxB = -Infinity;
  for (const [x, z] of pts) {
    const a = x * ca - z * sa;
    const b = x * sa + z * ca;
    minA = Math.min(minA, a);
    maxA = Math.max(maxA, a);
    minB = Math.min(minB, b);
    maxB = Math.max(maxB, b);
  }
  const ac = (minA + maxA) / 2;
  const bc = (minB + maxB) / 2;
  const cx = ac * Math.cos(ang) - bc * Math.sin(ang);
  const cz = ac * Math.sin(ang) + bc * Math.cos(ang);
  return { cx, cz, len: maxA - minA, dep: maxB - minB, ang };
}

/**
 * Add every traced building valid for `year` to the scene.
 * faceToward(x, z) → [x, z] point the heritage facades should face (the street).
 * Returns { avoid: [{x,z,r}], byName: Map }.
 */
/**
 * keepClear(pts) → pts nudged off the circuit (the 1993 roof outlines lean a metre or two
 * towards the road because of camera perspective, and the street racing needs its footpath).
 */
/** yAt(x, z): ground height there (buildings sit on the lowest corner of their footprint) */
/**
 * Michael Fowler Centre (Warren and Mahoney, 1983): a low drum of dark curtain glass under a rounded
 * silver eave, and above it the grey precast auditorium, eight big tilted panels framed by paired
 * concrete fins with slots near the top. r = foyer radius (m).
 */
function michaelFowlerCentre(r) {
  const g = new THREE.Group();
  const FOYER_H = 10;
  const TOP = 29;
  // foyer glass: dark panes, slim mullions, a transom two-thirds up
  const glass = tex(256, 128, (c, w, h) => {
    const grd = c.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, '#2a3440');
    grd.addColorStop(1, '#141a22');
    c.fillStyle = grd;
    c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(160,185,205,0.18)';
    c.fillRect(0, h * 0.08, w, h * 0.25);
    c.fillStyle = '#5b6168';
    for (let i = 0; i < 4; i++) c.fillRect((i * w) / 4, 0, 5, h);
    c.fillRect(0, h * 0.34, w, 4);
    c.fillRect(0, h - 6, w, 6);
  });
  const circ = 2 * Math.PI * r;
  glass.repeat.set(Math.round(circ / 9), 1);
  const glassMat = new THREE.MeshStandardMaterial({ map: glass, roughness: 0.15, metalness: 0.5 });
  const foyer = new THREE.Mesh(new THREE.CylinderGeometry(r - 1.2, r - 1.2, FOYER_H, 48, 1, true), glassMat);
  foyer.position.y = FOYER_H / 2;
  g.add(foyer);
  // Raised concrete base and the glazed foyer's repeated double-door entrances.
  const plinthMat = new THREE.MeshStandardMaterial({ color: '#969691', roughness: .9 });
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(r-1.0,r-1.0,.48,48),plinthMat);
  plinth.position.y=.24;g.add(plinth);
  const entryFrame = new THREE.MeshStandardMaterial({color:'#9b9d9c',roughness:.42,metalness:.35});
  const doorGlass = new THREE.MeshStandardMaterial({color:'#26343b',roughness:.2,metalness:.3});
  const entryParts = {frame:[],glass:[]};
  for(let i=0;i<8;i++){
    const a=(i+.5)*Math.PI/4, rad=r-1.06;
    const transform=(geo,x,y,z)=>{
      geo.translate(x,y,z);geo.rotateY(a);geo.translate(Math.sin(a)*rad,0,Math.cos(a)*rad);return geo;
    };
    for(const x of [-1.36,0,1.36])entryParts.frame.push(transform(new THREE.BoxGeometry(.09,2.85,.16),x,1.88,0));
    entryParts.frame.push(transform(new THREE.BoxGeometry(2.82,.12,.18),0,3.27,0));
    for(const x of [-.68,.68])entryParts.glass.push(transform(new THREE.BoxGeometry(1.26,2.62,.08),x,1.86,.04));
  }
  for(const [key,parts] of Object.entries(entryParts)){
    g.add(new THREE.Mesh(mergeGeometries(parts,false),key==='frame'?entryFrame:doorGlass));
    parts.forEach(p=>p.dispose());
  }
  // the rounded silver eave and the roof deck behind it
  const metal = new THREE.MeshStandardMaterial({ color: '#b9c0c7', roughness: 0.35, metalness: 0.75 });
  const eave = new THREE.Mesh(new THREE.TorusGeometry(r - 0.2, 1.25, 10, 64), metal);
  eave.rotation.x = Math.PI / 2;
  eave.scale.z = 0.85;
  eave.position.y = FOYER_H + 0.6;
  g.add(eave);
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.66, r - 0.2, 1.6, 48), metal);
  deck.position.y = FOYER_H + 1.2;
  g.add(deck);
  // auditorium panels: pale precast, horizontal joints, a seam down the middle of each face
  const panel = tex(128, 256, (c, w, h) => {
    c.fillStyle = '#a3a3a0';
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 400; i++) {
      c.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '60,60,60'},0.05)`;
      c.fillRect(Math.random() * w, Math.random() * h, 3, 3);
    }
    c.fillStyle = '#7c7c79';
    for (let i = 1; i < 7; i++) c.fillRect(0, (i * h) / 7, w, 2);
    c.fillRect(w / 2 - 1, 0, 3, h);
    c.fillStyle = 'rgba(0,0,0,0.12)';
    c.fillRect(0, 0, 6, h);
    c.fillRect(w - 6, 0, 6, h);
  });
  panel.wrapS = panel.wrapT = THREE.ClampToEdgeWrapping;
  const rb = r * 0.6;
  const rt = r * 0.66; // the faces lean out as they rise
  const bodyH = TOP - FOYER_H - 1;
  const bodyGeo = new THREE.CylinderGeometry(rt, rb, bodyH, 8, 1, true);
  {
    // one full texture per face
    const uv = bodyGeo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 8);
    panel.wrapS = THREE.RepeatWrapping;
  }
  const concrete = new THREE.MeshStandardMaterial({ map: panel, roughness: 0.9 });
  const body = new THREE.Mesh(bodyGeo, concrete);
  body.position.y = FOYER_H + 1 + bodyH / 2;
  g.add(body);
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(rt - 0.5, rt - 0.5, 0.8, 8), new THREE.MeshStandardMaterial({ color: '#6f706f', roughness: 0.9 }));
  lid.position.y = TOP - 0.2;
  g.add(lid);
  // paired fins at each corner, standing proud of the panels and above the roof line
  const finMat = new THREE.MeshStandardMaterial({ color: '#8a8782', roughness: 0.95 });
  const slotMat = new THREE.MeshStandardMaterial({ color: '#2b2c2e', roughness: 1 });
  const finH = TOP + 1.5 - FOYER_H;
  const finGeo = new THREE.BoxGeometry(1.1, finH, 4.2);
  const slotGeo = new THREE.BoxGeometry(0.9, 3.2, 3.2);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2; // CylinderGeometry corners (radialSegments 8, no offset)
    const rr = (rb + rt) / 2 + 1.2;
    const corner = new THREE.Group();
    corner.position.set(Math.sin(a) * rr, FOYER_H, Math.cos(a) * rr);
    corner.rotation.y = a;
    for (const side of [-1, 1]) {
      const f = new THREE.Mesh(finGeo, finMat);
      f.position.set(side * 1.05, finH / 2, 0);
      f.castShadow = true;
      corner.add(f);
    }
    const back = new THREE.Mesh(new THREE.BoxGeometry(1.0, finH, 1.2), finMat);
    back.position.set(0, finH / 2, -1.5);
    corner.add(back);
    for (const side of [-1, 1]) {
      const sl = new THREE.Mesh(slotGeo, slotMat);
      sl.position.set(side * 1.05, finH - 4.5, 0.6);
      sl.scale.x = 1.05;
      corner.add(sl);
    }
    g.add(corner);
  }
  g.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return g;
}

export function buildTracedCity(scene, year, faceToward, keepClear = (p) => p, yAt = () => 0, nearTrack = () => true) {
  const baseOf = (pts) => Math.min(...pts.map(([x, z]) => yAt(x, z)));
  const batches = { win: [], glass: [], shed: [], park: [] };
  const avoid = [];
  const byName = new Map();
  const add = (o) => {
    o.traverse((m) => {
      if (m.isMesh) {
        m.castShadow = true;
        m.receiveShadow = true;
      }
    });
    scene.add(o);
  };

  resetLandmarkMaterials();
  for (let b of [...BUILDINGS, ...EXTRA_LANDMARKS]) {
    if (REPLACED_TRACES.has(b.name)) continue;
    const kind = LANDMARK_KINDS[b.name];
    if (b.until && year > b.until) continue;
    if (b.from && year < b.from) continue;
    const st = STYLES[b.style];
    if (!b.distant && !kind && !nearTrack(b.pts ?? [[b.oct[0], b.oct[1]]])) continue; // only the buildings around this year's circuit

    if (b.oct) {
      const moved = keepClear([[b.oct[0], b.oct[1]]], b.oct[2]);
      if (!moved) continue;
      const [[x, z, rClear]] = moved;
      const r = rClear ?? b.oct[2];
      avoid.push({ x, z, r: r + 4 });
      if (b.style === 'mfc') {
        const g = michaelFowlerCentre(r);
        g.position.set(x, yAt(x, z), z);
        g.rotation.y = Math.PI / 8;
        g.name = b.name;
        add(g);
        byName.set(b.name, g);
        continue;
      }
      // octagonal office tower: window texture wrapped round 8 faces
      const floors = Math.max(2, Math.round(b.h / BAY_H));
      const hh = floors * BAY_H;
      const geo = new THREE.CylinderGeometry(r, r, hh, 8, 1, true);
      const uvA = geo.attributes.uv;
      const faceW = 2 * r * Math.sin(Math.PI / 8);
      const perFace = Math.max(1, Math.round(faceW / BAY_W));
      for (let i = 0; i < uvA.count; i++) uvA.setXY(i, uvA.getX(i) * 8 * perFace, uvA.getY(i) * floors);
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: windowTex(), color: st.wall, roughness: 0.8 }));
      m.position.set(x, hh / 2 + yAt(x, z), z);
      m.rotation.y = Math.PI / 8;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.3, r + 0.3, 1.2, 8), new THREE.MeshStandardMaterial({ color: st.roof, roughness: 0.9 }));
      cap.position.y = hh / 2 + 0.6;
      m.add(cap);
      add(m);
      byName.set(b.name, m);
      continue;
    }

    const cleared = keepClear(b.pts);
    if (!cleared) continue; // the circuit runs through it — leave the photo to show it
    b = { ...b, pts: cleared };
    const box = obb(b.pts, b.frontAngle);
    avoid.push({ x: box.cx, z: box.cz, r: Math.hypot(box.len, box.dep) / 2 + 3 });

    if (kind || b.style === 'banded') {
      // a fitted rectangle can poke back out where the footprint was trimmed: shrink it
      for (let it = 0; it < 4; it++) {
        const e1 = [Math.cos(box.ang), Math.sin(box.ang)];
        const e2 = [-e1[1], e1[0]];
        const corners = [];
        for (const sa of [-1, 1]) for (const sb of [-1, 1]) corners.push([sa, sb, box.cx + (e1[0] * sa * box.len + e2[0] * sb * box.dep) / 2, box.cz + (e1[1] * sa * box.len + e2[1] * sb * box.dep) / 2]);
        const moved = (keepClear.nudge || keepClear)(corners.map((c) => [c[2], c[3]]));
        let worst = null;
        moved.forEach(([x, z], k) => {
          const dx = x - corners[k][2];
          const dz = z - corners[k][3];
          const m = Math.hypot(dx, dz);
          if (m > 0.05 && (!worst || m > worst.m)) worst = { m, k, a: dx * e1[0] + dz * e1[1], b: dx * e2[0] + dz * e2[1] };
        });
        if (!worst) break;
        const [sa, sb] = corners[worst.k];
        // trim the side the push mostly points across
        if (Math.abs(worst.b) >= Math.abs(worst.a)) {
          const cut = Math.min(Math.abs(worst.b), box.dep * 0.6);
          box.dep -= cut;
          box.cx -= e2[0] * sb * cut / 2;
          box.cz -= e2[1] * sb * cut / 2;
        } else {
          const cut = Math.min(Math.abs(worst.a), box.len * 0.6);
          box.len -= cut;
          box.cx -= e1[0] * sa * cut / 2;
          box.cz -= e1[1] * sa * cut / 2;
        }
      }
      // built at the real footprint (no stretching): local x = frontage, local +z = street side
      if (box.len < 3 || box.dep < 3) continue;
      const grp = kind
        ? createLandmark(kind, { len: box.len, dep: box.dep, h: b.h })
        : bandedBrickBuilding({ len: box.len, dep: box.dep, floors: Math.max(2, Math.round(b.h / 3.6)) });
      grp.name = b.name;
      grp.position.set(box.cx, baseOf(b.pts), box.cz);
      // choose which long side faces the street
      const [fx, fz] = b.name === 'Railway Station' ? [box.cx, box.cz+100] : faceToward(box.cx, box.cz);
      const nx = -Math.sin(box.ang);
      const nz = Math.cos(box.ang); // one of the two long-side normals
      const facing = (fx - box.cx) * nx + (fz - box.cz) * nz > 0 ? 1 : -1;
      grp.rotation.y = Math.atan2(nx * facing, nz * facing);
      add(grp);
      byName.set(b.name, grp);
      continue;
    }

    const fg = footprintGeometry(b.pts, b.h, st.wall, st.roof);
    const y0 = baseOf(b.pts);
    if (y0) fg.translate(0, y0, 0);
    batches[st.group].push(fg);
    byName.set(b.name, { box, h: b.h });
  }

  const mats = {
    win: new THREE.MeshStandardMaterial({ map: windowTex(), vertexColors: true, roughness: 0.85 }),
    glass: new THREE.MeshStandardMaterial({ map: glassTex(), vertexColors: true, roughness: 0.3, metalness: 0.35 }),
    shed: new THREE.MeshStandardMaterial({ map: shedTex(), vertexColors: true, roughness: 0.9 }),
    park: new THREE.MeshStandardMaterial({ map: carparkTex(), vertexColors: true, roughness: 0.9 })
  };
  for (const [k, list] of Object.entries(batches)) {
    if (!list.length) continue;
    const m = new THREE.Mesh(mergeGeometries(list, false), mats[k]);
    add(m);
    list.forEach((g) => g.dispose());
  }
  return { avoid, byName };
}
