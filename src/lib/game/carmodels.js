// src/lib/game/carmodels.js  [codebase: waterfront-racer]
// Real 3D car models (static/cars/*.glb) with the period liveries painted on.
// loadCarModels() once at start-up; makeCar(livery) then builds a car with the same
// interface as the old lofted body (userData.wheels for animateWheels). If a model
// failed to load, makeCar falls back to the lofted body so the game still runs.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MODELS, DIMS, LIVERIES, makeCarMesh, paintSide, topDecals } from './car.js';

// Which materials in each file are the paint and the wheels.
const SOURCES = {
  m3: {
    url: '/cars/m3.glb',
    paint: ['BMW_E30_M3_PAINT'],
    wheel: ['BMW_E30_M3_RIM', 'BMW_E30_M3_TIRE'],
    tyre: 'BMW_E30_M3_TIRE'
  },
  skyline: {
    url: '/cars/skyline.glb',
    paint: ['car_paint'],
    wheel: ['wheel_metal', 'rubber.001'],
    tyre: 'rubber.001'
  },
  sierra: {
    url: '/cars/sierra.glb',
    paint: ['body'],
    wheel: ['material', 'tire0', 'inner_rim'],
    tyre: 'tire0'
  }
};

const templates = {};

// driver's eye in car space (x + = left). The NZ Sierra and Skyline were right-hand drive, the
// Schnitzer/European M3s left-hand drive.
const EYES = {
  m3: new THREE.Vector3(0.36, 1.14, -0.15),
  skyline: new THREE.Vector3(-0.38, 1.14, -0.15),
  sierra: new THREE.Vector3(-0.38, 1.14, -0.2)
};
let loading = null;

/** Resolves when all models are loaded (or have failed and will use the fallback). */
export function loadCarModels() {
  if (loading) return loading;
  const loader = new GLTFLoader();
  loading = Promise.all(
    Object.entries(SOURCES).map(([id, src]) =>
      loader
        .loadAsync(src.url)
        .then((gltf) => {
          templates[id] = prepare(id, src, gltf.scene);
        })
        .catch((e) => console.warn(`car model ${id} failed to load, using built-in body`, e))
    )
  );
  return loading;
}

export const carModelsReady = () => Object.keys(templates).length === Object.keys(SOURCES).length;

/** Non-indexed copy with only position + normal, baked into `m`. */
function bake(geo, m) {
  let g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  g.applyMatrix4(m);
  return g;
}
/** Same but keeping UVs (for textured parts like rims). */
function bakeKeep(geo, m) {
  const g = geo.clone();
  g.applyMatrix4(m);
  return g;
}

/** Split a non-indexed geometry's triangles by a key function on the triangle centroid. */
function splitTris(geo, keyOf) {
  const out = new Map();
  const attrs = Object.keys(geo.attributes);
  const P = geo.attributes.position;
  const n = P.count / 3;
  for (let t = 0; t < n; t++) {
    const cx = (P.getX(t * 3) + P.getX(t * 3 + 1) + P.getX(t * 3 + 2)) / 3;
    const cy = (P.getY(t * 3) + P.getY(t * 3 + 1) + P.getY(t * 3 + 2)) / 3;
    const cz = (P.getZ(t * 3) + P.getZ(t * 3 + 1) + P.getZ(t * 3 + 2)) / 3;
    const k = keyOf(cx, cy, cz);
    if (!out.has(k)) out.set(k, Object.fromEntries(attrs.map((a) => [a, []])));
    const o = out.get(k);
    for (const a of attrs) {
      const A = geo.attributes[a];
      for (let v = 0; v < 3; v++) for (let c = 0; c < A.itemSize; c++) o[a].push(A.array[(t * 3 + v) * A.itemSize + c]);
    }
  }
  const res = new Map();
  for (const [k, o] of out) {
    const g = new THREE.BufferGeometry();
    for (const a of attrs) g.setAttribute(a, new THREE.Float32BufferAttribute(o[a], geo.attributes[a].itemSize));
    res.set(k, g);
  }
  return res;
}

// badge / emblem / model-script parts in the source models: kept as shapes, but painted the car's
// body colour (makeCar) so they read as part of the paintwork, not as a maker's logo
const BADGE = /emblem|^logo\d*$|^badge$/i;

// makers' logos printed into texture images: painted over with the colour around them.
// [centre x, centre y, radius x, radius y] as fractions of the image (y down), per model and material.
const TEX_PATCHES = {
  sierra: {
    nodmg: [[0.262, 0.832, 0.085, 0.045]], // grille oval
    material: [[0.663, 0.4, 0.21, 0.12]], // wheel centre caps
    interior: [[0.639, 0.611, 0.05, 0.028]] // steering wheel / dash oval
  }
};
function patchTexture(tex, patches) {
  const img = tex?.image;
  if (!img || tex.userData.patched) return;
  const w = img.width;
  const h = img.height;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  for (const [cx, cy, rx, ry] of patches) {
    // average colour of a ring just outside the logo
    const px = g.getImageData(0, 0, w, h).data;
    let r = 0, gg = 0, b = 0, n = 0;
    for (let k = 0; k < 48; k++) {
      const a = (k / 48) * Math.PI * 2;
      const x = Math.round((cx + Math.cos(a) * rx * 1.25) * w);
      const y = Math.round((cy + Math.sin(a) * ry * 1.35) * h);
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const i = (y * w + x) * 4;
      r += px[i];
      gg += px[i + 1];
      b += px[i + 2];
      n++;
    }
    if (!n) continue;
    g.fillStyle = `rgb(${Math.round(r / n)},${Math.round(gg / n)},${Math.round(b / n)})`;
    g.beginPath();
    g.ellipse(cx * w, cy * h, rx * w, ry * h, 0, 0, Math.PI * 2);
    g.fill();
  }
  tex.image = c;
  tex.userData.patched = true;
  tex.needsUpdate = true;
}

function prepare(id, src, scene) {
  scene.updateMatrixWorld(true);
  const meshes = [];
  scene.traverse((o) => {
    if (o.isMesh) meshes.push(o);
  });
  const patches = TEX_PATCHES[id];
  if (patches)
    for (const o of meshes)
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (patches[m.name]) patchTexture(m.map, patches[m.name]);
  const matName = (o) => (Array.isArray(o.material) ? o.material[0] : o.material).name;

  // overall size → uniform scale to the real car length, origin on the ground at the centre
  const box = new THREE.Box3();
  for (const o of meshes) box.expandByObject(o);
  const tyreBox = new THREE.Box3();
  for (const o of meshes) if (matName(o) === src.tyre) tyreBox.expandByObject(o);
  const len = box.max.z - box.min.z;
  const s = DIMS[id].L / len;
  const N = new THREE.Matrix4()
    .makeScale(s, s, s)
    .multiply(new THREE.Matrix4().makeTranslation(-(box.min.x + box.max.x) / 2, -tyreBox.min.y, -(box.min.z + box.max.z) / 2));
  const zMid = 0; // after normalisation the car is centred on z = 0

  // paint → one geometry per side; wheels → per corner; everything else kept as-is
  const paint = [];
  const wheelParts = []; // { geo, material, tyre }
  const rest = []; // { geo, material }
  for (const o of meshes) {
    const mat = Array.isArray(o.material) ? o.material[0] : o.material;
    const M = new THREE.Matrix4().multiplyMatrices(N, o.matrixWorld);
    if (src.paint.includes(mat.name)) paint.push(bake(o.geometry, M));
    else if (src.wheel.includes(mat.name)) wheelParts.push({ geo: bakeKeep(o.geometry, M), material: mat, tyre: mat.name === src.tyre });
    else if (BADGE.test(mat.name)) rest.push({ geo: bakeKeep(o.geometry, M), material: mat, badge: true }); // painted body colour per livery
    else rest.push({ geo: bakeKeep(o.geometry, M), material: mat });
  }

  const paintAll = mergeGeometries(paint, false);
  // profile UVs: u = metres along the car, v = metres up (same frame as the livery canvases)
  const P = paintAll.attributes.position;
  const uv = new Float32Array(P.count * 2);
  for (let i = 0; i < P.count; i++) {
    uv[i * 2] = P.getZ(i);
    uv[i * 2 + 1] = P.getY(i);
  }
  paintAll.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  // white vertex colours: crash scuffs darken them (damage.js)
  paintAll.setAttribute('color', new THREE.BufferAttribute(new Float32Array(P.count * 3).fill(1), 3));
  const sides = splitTris(paintAll, (x) => (x >= 0 ? 'L' : 'R'));

  // wheels: split every wheel part by corner, centre each corner on its tyre
  const corners = new Map(); // key → { parts: [{geo, material}], box }
  for (const wp of wheelParts) {
    const g = wp.geo.index ? wp.geo.toNonIndexed() : wp.geo;
    for (const [k, part] of splitTris(g, (x, y, z) => `${z > zMid ? 'F' : 'R'}${x >= 0 ? 'L' : 'R'}`)) {
      if (!corners.has(k)) corners.set(k, { parts: [], box: new THREE.Box3() });
      const c = corners.get(k);
      c.parts.push({ geo: part, material: wp.material });
      if (wp.tyre) {
        part.computeBoundingBox();
        c.box.union(part.boundingBox);
      }
    }
  }
  const wheels = [];
  for (const [k, c] of corners) {
    const centre = c.box.getCenter(new THREE.Vector3());
    for (const p of c.parts) p.geo.translate(-centre.x, -centre.y, -centre.z);
    wheels.push({ key: k, centre, radius: (c.box.max.y - c.box.min.y) / 2, front: k[0] === 'F', parts: c.parts });
  }
  const fz = wheels.filter((w) => w.front).reduce((a, w) => a + w.centre.z, 0) / 2;
  const rz = wheels.filter((w) => !w.front).reduce((a, w) => a + w.centre.z, 0) / 2;
  // the livery artwork places sponsors relative to the wheels: use the model's real axle lines
  MODELS[id].wheels = [fz, rz];

  // shared materials: make sure glass is see-through but still drawn, everything casts shadows
  for (const r of rest) {
    const m = r.material;
    if (/window|glass|windscreen/i.test(m.name) && !m.transparent) {
      // some models ship their windows as solid black panels
      m.transparent = true;
      m.opacity = 0.35;
      m.color.setRGB(0.12, 0.14, 0.16);
      m.roughness = 0.05;
      m.metalness = 0.4;
    }
    if (m.transmission > 0) {
      // real refraction needs an extra render pass per frame: fake it with tinted glass
      m.transmission = 0;
      m.transparent = true;
      m.opacity = Math.min(m.opacity, 0.35);
      m.color.multiplyScalar(0.55);
    }
    if (m.transparent) m.depthWrite = false;
  }
  const paintSide2 = meshes.some((o) => src.paint.includes(matName(o)) && o.material.side === THREE.DoubleSide);

  const bounds = new THREE.Box3().setFromBufferAttribute(paintAll.attributes.position);
  return { id, sides, wheels, rest, bounds, doubleSided: paintSide2 };
}

// ---------------------------------------------------------------------------
// Paint: side livery from the canvas, horizontal surfaces from a plan-view
// canvas carrying the top colour + bonnet and roof decals.
// ---------------------------------------------------------------------------
function planTexture(livery, model, bounds) {
  const S = 128;
  const x0 = bounds.min.x - 0.05;
  const x1 = bounds.max.x + 0.05;
  const z0 = bounds.min.z - 0.05;
  const z1 = bounds.max.z + 0.05;
  const c = document.createElement('canvas');
  c.width = Math.ceil((x1 - x0) * S);
  c.height = Math.ceil((z1 - z0) * S);
  const g = c.getContext('2d');
  g.fillStyle = livery.top;
  g.fillRect(0, 0, c.width, c.height);
  const d = topDecals(livery);
  // decal art has its top edge towards the back of the car (readable from the front, like the TV shots)
  const put = (tex, zFront, zRear, w) => {
    const img = tex.image;
    const cx = (0 - x0) * S;
    const top = (1 - (zFront - z0) / (z1 - z0)) * c.height;
    const bottom = (1 - (zRear - z0) / (z1 - z0)) * c.height;
    g.save();
    g.translate(cx, bottom);
    g.scale(1, -1);
    g.drawImage(img, -(w * S) / 2, 0, w * S, bottom - top);
    g.restore();
  };
  const W = bounds.max.x - bounds.min.x;
  put(d.bonnet, model.bonnet[0][0] - 0.12, model.bonnet[1][0] + 0.05, W - 0.5);
  put(d.roof, model.roof[0][0] - 0.05, model.roof[1][0] + 0.05, Math.min(W - 0.6, model.cabinWidth - 0.3));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return { tex: t, origin: new THREE.Vector2(x0, z0), size: new THREE.Vector2(x1 - x0, z1 - z0) };
}

function paintMaterial(sideTex, plan, doubleSided) {
  const m = new THREE.MeshStandardMaterial({ map: sideTex, vertexColors: true, roughness: 0.25, metalness: 0.3, side: doubleSided ? THREE.DoubleSide : THREE.FrontSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uPlan = { value: plan.tex };
    sh.uniforms.uPlanO = { value: plan.origin };
    sh.uniforms.uPlanS = { value: plan.size };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObjN;\nvarying vec3 vObjP;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvObjN = objectNormal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObjP = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObjN;\nvarying vec3 vObjP;\nuniform sampler2D uPlan;\nuniform vec2 uPlanO;\nuniform vec2 uPlanS;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          vec3 topC = sRGBTransferEOTF(texture2D(uPlan, (vObjP.xz - uPlanO) / uPlanS)).rgb;
          float sideW = smoothstep(0.35, 0.65, abs(normalize(vObjN).x));
          diffuseColor.rgb = mix(topC, diffuseColor.rgb, sideW);
        }`
      );
  };
  m.customProgramCacheKey = () => 'glb-paint-v1';
  return m;
}

const liveryCache = new Map();
function liveryMaterials(livery, tpl) {
  if (liveryCache.has(livery.id)) return liveryCache.get(livery.id);
  const model = MODELS[livery.model];
  const plan = planTexture(livery, model, tpl.bounds);
  const mats = {
    L: paintMaterial(paintSide(model, livery, true, true), plan, tpl.doubleSided),
    R: paintMaterial(paintSide(model, livery, false, true), plan, tpl.doubleSided)
  };
  liveryCache.set(livery.id, mats);
  return mats;
}

/** A car for the given livery (object or id). Local forward is +z, origin on the ground. */
export function makeCar(liveryOrId) {
  const livery = typeof liveryOrId === 'string' ? LIVERIES.find((l) => l.id === liveryOrId) : liveryOrId;
  const tpl = templates[livery.model];
  if (!tpl) return makeCarMesh(livery);
  const car = new THREE.Group();
  const mats = liveryMaterials(livery, tpl);
  for (const [side, geo] of tpl.sides) {
    const m = new THREE.Mesh(geo, mats[side]);
    m.castShadow = true;
    m.userData.paint = true;
    car.add(m);
  }
  const badgePaint = new THREE.MeshStandardMaterial({ color: livery.top, metalness: 0.35, roughness: 0.4 });
  for (const r of tpl.rest) {
    const m = new THREE.Mesh(r.geo, r.badge ? badgePaint : r.material);
    m.castShadow = !r.material.transparent;
    m.userData.glass = !!r.material.transparent; // hidden from the driver's seat
    car.add(m);
  }
  const wheels = [];
  for (const w of tpl.wheels) {
    const pivot = new THREE.Group();
    pivot.position.copy(w.centre);
    const spin = new THREE.Group();
    for (const p of w.parts) {
      const m = new THREE.Mesh(p.geo, p.material);
      m.castShadow = true;
      spin.add(m);
    }
    pivot.add(spin);
    car.add(pivot);
    wheels.push({ pivot, wheel: spin, front: w.front, radius: w.radius });
  }
  car.userData.wheels = wheels;
  car.userData.model = livery.model;
  car.userData.glb = true;
  car.userData.eye = EYES[livery.model];
  return car;
}
