// src/lib/game/scenery.js  [codebase: waterfront-racer]
// Builds the world: road, kerbs, barriers, fences, ground, harbour, buildings,
// 1990s waterfront landmarks, trees, hills, start gantry.
import * as THREE from 'three';
import { TRACK_WIDTH as W, SAMPLES, J, C, LANE, onLand, pointInPoly } from './track.js';
import { AERIAL, AERIAL_BOUNDS, WATER, AERIAL88, COVER88 } from './geodata.js';
import { TERRAIN_EXTENT, TERRAIN_FAR } from './terrain.js';
import { makeBuildingClearance } from './buildingClearance.js';
import { makeSatelliteMask, makeGroundGrain, prepareGround, cleanGroundMaterial, buildReconstructedStreets, buildStreetGuide } from './groundSurfaces.js';
import { buildFrankKittsPark } from './frankKittsPark.js';
import { buildTracedCity } from './citybuild.js';
import { activeBuildings, makeWharfGate, makeWharfCrane } from './waterfrontLandmarks.js';
import { freightContainer, forklift, flatbedTruck, telegraphPole, streetSign, yachtFleet, tePapaWorksite } from './chaffersScenery.js';
import { buildCrowd } from './crowd.js';
import { pitLayout, pitOpen, pitInside, pitReserved, buildPitLane } from './pitlane.js';
import { chooseRoadCar, carFootprint, addParkedCars } from './periodTraffic.js';
import { makeWater, makeRockWall, plantTrees, streetTreeGeometry, pohutukawaGeometry, cabbageTreeGeometry, makeSky } from './nature.js';

const S = AERIAL.metresPerPx;
const PX = (u, v) => [(v - AERIAL.v0) * S, -(u - AERIAL.u0) * S];

// ---------- small helpers --------------------------------------------------
function rng(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
let rand = rng(1996);
const pick = (arr) => arr[Math.floor(rand() * arr.length)];

function canvasTex(w, h, draw, repeat = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** Shape in the x/z plane → flat mesh at height y. */
function flatShape(points, y, material) {
  const shape = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, -z)));
  const g = new THREE.ShapeGeometry(shape);
  g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, material);
  m.position.y = y;
  m.receiveShadow = true;
  return m;
}

/** Ribbon following the track between two lateral offsets. */
function ribbon(T, latA, latB, y, vScale, from = 0, to = SAMPLES, step = 1, allow = () => true) {
  const pos = [];
  const uv = [];
  const idx = [];
  let n = 0;
  for (let k = from; k <= to; k += step) {
    const i = k % SAMPLES;
    const p = T.samples[i];
    const nm = T.normals[i];
    pos.push(p.x + nm.x * latA, y, p.z + nm.z * latA, p.x + nm.x * latB, y, p.z + nm.z * latB);
    const v = (k * T.ds) / vScale;
    uv.push(0, v, 1, v);
    if (n > 0 && allow((k - step / 2) * T.ds)) {
      const a = (n - 1) * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    n++;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // make sure faces point up / toward the track
  return g;
}

/** Vertical wall ribbon at a lateral offset. */
function wallRibbon(T, lat, y0, y1, vScale, step = 2, allow = () => true) {
  const pos = [];
  const uv = [];
  const idx = [];
  let n = 0;
  for (let k = 0; k <= SAMPLES; k += step) {
    const i = k % SAMPLES;
    const p = T.samples[i];
    const nm = T.normals[i];
    const x = p.x + nm.x * lat;
    const z = p.z + nm.z * lat;
    pos.push(x, y0, z, x, y1, z);
    const v = (k * T.ds) / vScale;
    uv.push(v, 0, v, 1);
    if (n > 0 && allow((k - step / 2) * T.ds)) {
      const a = (n - 1) * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
    n++;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ---------- textures ---------------------------------------------------------
const asphaltTex = () =>
  canvasTex(128, 512, (g, w, h) => {
    g.fillStyle = '#3a3b3d';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 6000; i++) {
      const c = 40 + Math.random() * 40;
      g.fillStyle = `rgb(${c},${c},${c + 2})`;
      g.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5);
    }
    // worn edge lines + city lane dashes (it's a public road the rest of the year)
    g.fillStyle = '#d8d8cc';
    g.fillRect(4, 0, 3, h);
    g.fillRect(w - 7, 0, 3, h);
    g.fillStyle = 'rgba(220,220,200,0.55)';
    g.fillRect(w / 2 - 1.5, 0, 3, h * 0.45);
    // rubber line
    g.fillStyle = 'rgba(15,15,15,0.35)';
    g.fillRect(w * 0.3, 0, w * 0.4, h);
  });

const kerbTex = () =>
  canvasTex(32, 64, (g, w, h) => {
    g.fillStyle = '#c8102e';
    g.fillRect(0, 0, w, h / 2);
    g.fillStyle = '#f2f2f2';
    g.fillRect(0, h / 2, w, h / 2);
  });

const concreteTex = () =>
  canvasTex(256, 64, (g, w, h) => {
    g.fillStyle = '#dcdad2';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1500; i++) {
      const c = 185 + Math.random() * 55;
      g.fillStyle = `rgb(${c},${c},${c - 6})`;
      g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
    g.fillStyle = '#7d7a72';
    g.fillRect(0, 0, 2, h); // block joint every ~3 m
    g.fillRect(w / 2, 0, 2, h);
  });

const fenceTex = () =>
  canvasTex(64, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = 'rgba(200,205,210,1)';
    g.lineWidth = 2;
    for (let i = -w; i < w * 2; i += 12) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i + h, h);
      g.stroke();
      g.beginPath();
      g.moveTo(i + h, 0);
      g.lineTo(i, h);
      g.stroke();
    }
    g.fillStyle = '#888';
    g.fillRect(0, 0, 4, h); // post
  });

const checkerTex = () =>
  canvasTex(256, 32, (g, w, h) => {
    const s = 16;
    for (let x = 0; x < w; x += s)
      for (let y = 0; y < h; y += s) {
        g.fillStyle = ((x + y) / s) % 2 ? '#111' : '#eee';
        g.fillRect(x, y, s, s);
      }
  });

const bannerTex = (text, bg, fg) =>
  canvasTex(
    512,
    64,
    (g, w, h) => {
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
      g.fillStyle = fg;
      g.font = 'bold 40px Arial Black, Arial, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(text, w / 2, h / 2 + 2);
    },
    false
  );

// ---------- building geometry (merged, UV-scaled boxes) ----------------------

// ---------- main builder ----------------------------------------------------
export function buildScenery(scene, T, year = 1996, terrain = null, historicGround = true) {
  rand = rng(1996);
  const out = { gantryLights: [] };
  const pit = T.pit = pitLayout(T);
  out.pit=pit;
  const pitClear=(x,z,pad=0)=>!pitReserved(pit,T,x,z,pad);
  const Y = {
    frankKitts: year >= 1990, // Frank Kitts Park
    library: year >= 1991,
    majestic: year >= 1991,
    civicSquare: year >= 1992,
    tePapa: year >= 1993,
    cityToSea: year >= 1994,
    arena: year >= 1995
  };

  // Ground height (game y) from the real terrain: 0 at the waterfront (≈2.5 m above sea level),
  // held flat for 40 m either side of the circuit and eased into the true slope beyond 120 m.
  const BASE = 2.5;
  const groundY = (x, z) => {
    const e = terrain?.elevation(x, z);
    if (e == null) return 0;
    const h = Math.max(0, e - BASE);
    if (h === 0) return 0;
    const d = T.distTo(x, z);
    const f = Math.min(1, Math.max(0, (d - 40) / 80));
    // The reclaimed Te Aro/Chaffers dockyards are flat even where the
    // revised circuit no longer reaches. Modern DEM includes later
    // redevelopment and is not a valid historic quay elevation.
    const dockDistance=Math.hypot(Math.max(65-x,0,x-680),Math.max(65-z,0,z-420));
    const q=Math.min(1,dockDistance/100);
    return h * f * f * (3 - 2 * f) * q*q*(3-2*q);
  };
  out.groundY = groundY;

  // --- sky, harbour, the 1993 aerial as ground, land beyond the photo ------
  out.sky = makeSky(scene);
  out.water = makeWater(scene, new THREE.Vector3(-160, 260, 120));
  const photo = { layers: [], extras: [] };
  const grain = makeGroundGrain();
  const satelliteMask = makeSatelliteMask(T,year);
  const satellite = terrain?.imagery?.near ? new THREE.CanvasTexture(terrain.imagery.near.canvas) : null;
  if(satellite){satellite.colorSpace=THREE.SRGBColorSpace;satellite.anisotropy=8;}
  const attachGround = (mesh,mask=null,park=false) => {
    const historical=mesh.material;
    prepareGround(mesh.geometry,terrain,satelliteMask,{park});
    const clean=cleanGroundMaterial(grain,park?null:satellite,mask);
    const mapbox=satellite?cleanGroundMaterial(grain,satellite,mask,{fullSatellite:true}):null;
    photo.layers.push({mesh,historical,clean,mapbox});
    mesh.material=historicGround?historical:clean;
  };
  {
    const B = AERIAL_BOUNDS;
    const loader = new THREE.TextureLoader();
    const map = loader.load('/aerial/wellington-1993.jpg');
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const mask = loader.load('/aerial/wellington-1993-landmask.png');
    // world → photo: column u = -z/S + u0 (north), row v = x/S + v0 (east)
    const uvOf = (x, z) => [(-z / S + AERIAL.u0) / AERIAL.width, 1 - (x / S + AERIAL.v0) / AERIAL.height];
    photo.map = map;
    photo.uvOf = uvOf;
    // ground draped over the real terrain (flat along the circuit, rising into the hills)
    // the old photos only cover the flat land: where the ground climbs above this (game y), they stop,
    // and the terrain beyond (satellite with a Mapbox token, else coloured by height) takes over
    const PHOTO_MAX_Y = 10;
    const flat = (x, z) => groundY(x, z) <= PHOTO_MAX_Y;
    const sheet = (minX, maxX, minZ, maxZ, step, uvAt, mat, lift = 0, keep = null) => {
      const nx = Math.ceil((maxX - minX) / step) + 1;
      const nz = Math.ceil((maxZ - minZ) / step) + 1;
      const pos = new Float32Array(nx * nz * 3);
      const uv = uvAt ? new Float32Array(nx * nz * 2) : null;
      for (let j = 0; j < nz; j++)
        for (let i = 0; i < nx; i++) {
          const x = Math.min(maxX, minX + i * step);
          const z = Math.min(maxZ, minZ + j * step);
          const k = j * nx + i;
          pos.set([x, groundY(x, z) + lift, z], k * 3);
          if (uv) uv.set(uvAt(x, z), k * 2);
        }
      const idx = [];
      for (let j = 0; j < nz - 1; j++)
        for (let i = 0; i < nx - 1; i++) {
          const a = j * nx + i;
          // Cut off the photograph without pulling its vertices below sea
          // level. A dropped vertex made a steep artificial wall at the seam.
          if(keep){
            const valid=k=>keep(pos[k*3],pos[k*3+2]);
            if(valid(a)&&valid(a+nx)&&valid(a+1))idx.push(a,a+nx,a+1);
            if(valid(a+1)&&valid(a+nx)&&valid(a+nx+1))idx.push(a+1,a+nx,a+nx+1);
          }else idx.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1);
        }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      if (uv) g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat);
      m.receiveShadow = true;
      scene.add(m);
      return m;
    };
    const ground = sheet(
      B.minX, B.maxX, B.minZ, B.maxZ, 5, uvOf,
      new THREE.MeshStandardMaterial({ map, alphaMap: mask, alphaTest: 0.5, roughness: 1, color: '#e4e2dc' }),
      -0.05,
      flat
    );
    ground.name = "1993 land surface";
    attachGround(ground,mask);

    // the 1988 frame: Te Aro, Chaffers St, Herd St, Clyde Quay and the OPT, beyond the 1993 photo
    {
      const A8 = AERIAL88;
      const map88 = loader.load('/aerial/wellington-1988.jpg');
      map88.colorSpace = THREE.SRGBColorSpace;
      map88.anisotropy = 8;
      const mask88 = loader.load('/aerial/wellington-1988-landmask.png');
      const w88 = A8.umax - A8.umin;
      const h88 = A8.vmax - A8.vmin;
      const uv88 = (x, z) => [(-z / S + AERIAL.u0 - A8.umin) / w88, 1 - (x / S + AERIAL.v0 - A8.vmin) / h88];
      const xs = COVER88.map((p) => p[0]);
      const zs = COVER88.map((p) => p[1]);
      const g88 = sheet(
        Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs), 5, uv88,
        new THREE.MeshStandardMaterial({ map: map88, alphaMap: mask88, alphaTest: 0.5, roughness: 1, color: '#e8e6e0' }),
        -0.07,
        flat
      );
      g88.name = "1988 land surface";
      attachGround(g88,mask88);
    }

    // everything beyond the photos (and the hills inside them): real terrain, draped with Mapbox
    // satellite when a token is set, else coloured by height
    {
      const E = TERRAIN_EXTENT;
      const step = 20;
      // The outer terrain stays below the precisely masked close-range
      // ground. It shares the same hard geographic satellite boundary.
      const outer = sheet(E.minX, E.maxX, E.minZ, E.maxZ, step, null, cleanGroundMaterial(grain,satellite), -0.3);
      outer.name='Mapbox terrain transition';
      prepareGround(outer.geometry,terrain,satelliteMask);
      // Historic mode restores the original full Mapbox backdrop beyond
      // the photos, without the procedural district mask cutting into it.
      // Both materials use the same terrain geometry, shoreline and heights.
      const modern = outer.material;
      const historic = satellite
        ? new THREE.MeshStandardMaterial({map:satellite,roughness:1})
        : new THREE.MeshStandardMaterial({vertexColors:true,roughness:1});
      if(satellite)outer.geometry.setAttribute('uv',outer.geometry.attributes.satUV);
      photo.layers.push({mesh:outer,historical:historic,clean:modern,mapbox:satellite?historic:null});
      outer.material=historicGround?historic:modern;
      const p = outer.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x=p.getX(i),z=p.getZ(i),e=terrain?.elevation(x,z);
        const inPhoto=(x>=B.minX&&x<=B.maxX&&z>=B.minZ&&z<=B.maxZ)||pointInPoly(x,z,COVER88);
        // Keep the underlying dry terrain continuous across both photos.
        // Historical water takes precedence over modern DEM inside coverage.
        if(inPhoto ? !onLand(x,z) : e==null ? !onLand(x,z) : e<.6)p.setY(i,-4);
      }
      outer.geometry.computeVertexNormals();
    }

    // the far ring: the hills round the harbour out to the Hutt, Eastbourne and the Orongorongos,
    // seen through haze. Coarse, and tucked under the near terrain where the two overlap.
    if (terrain?.hasHills) {
      const E = TERRAIN_EXTENT;
      const F = TERRAIN_FAR;
      const step = 160;
      const nx = Math.ceil((F.maxX - F.minX) / step) + 1;
      const nz = Math.ceil((F.maxZ - F.minZ) / step) + 1;
      const pos = new Float32Array(nx * nz * 3);
      const col = new Float32Array(nx * nz * 3);
      const urban = new THREE.Color('#a39d92');
      const bush = new THREE.Color('#4a6338');
      const scrub = new THREE.Color('#77804f');
      const tops = new THREE.Color('#8d8a62');
      const c = new THREE.Color();
      for (let j = 0; j < nz; j++)
        for (let i = 0; i < nx; i++) {
          const x = Math.min(F.maxX, F.minX + i * step);
          const z = Math.min(F.maxZ, F.minZ + j * step);
          const k = j * nx + i;
          const inside = x > E.minX + step && x < E.maxX - step && z > E.minZ + step && z < E.maxZ - step;
          const e = terrain.farElevation(x, z);
          let y;
          if (inside) y = -30;
          else if (e == null || e < 0.8) y = Math.min(-6, (e ?? -10) - 2.5);
          else y = e - 2.5 - 1.5;
          pos.set([x, y, z], k * 3);
          if (e == null || e < 0.8) c.copy(urban);
          else if (e < 40) c.copy(urban).lerp(scrub, e / 40);
          else if (e < 300) c.copy(scrub).lerp(bush, Math.min(1, (e - 40) / 120));
          else c.copy(bush).lerp(tops, Math.min(1, (e - 300) / 400));
          col.set([c.r, c.g, c.b], k * 3);
        }
      const idx = [];
      for (let j = 0; j < nz - 1; j++)
        for (let i = 0; i < nx - 1; i++) {
          const a = j * nx + i;
          idx.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1);
        }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      const fsat = terrain.imagery?.far;
      let fmat;
      if (fsat) {
        const uv = new Float32Array(nx * nz * 2);
        for (let j = 0; j < nz; j++)
          for (let i = 0; i < nx; i++)
            uv.set(fsat.uvOf(Math.min(F.maxX, F.minX + i * step), Math.min(F.maxZ, F.minZ + j * step)), (j * nx + i) * 2);
        g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        const tex = new THREE.CanvasTexture(fsat.canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        fmat = new THREE.MeshStandardMaterial({ map: tex, roughness: 1 });
      } else fmat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
      const m = new THREE.Mesh(g, fmat);
      m.name = 'far hills';
      scene.add(m);
    }

    // rock armour where the photo shows a rocky seawall (Frank Kitts, the Te Papa reclamation)
    const boxes = [
      [PX(1690, 1680), PX(2360, 1780)],
      [PX(1000, 2590), PX(1320, 2871)]
    ].map(([a, b]) => [Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1])]);
    const segs = [];
    for (const w of WATER)
      for (let i = 0; i < w.length; i++) {
        const p = w[i];
        const q = w[(i + 1) % w.length];
        const mx = (p[0] + q[0]) / 2;
        const mz = (p[1] + q[1]) / 2;
        if (boxes.some(([x0, x1, z0, z1]) => mx > x0 && mx < x1 && mz > z0 && mz < z1)) segs.push([p, q]);
      }
    makeRockWall(scene, segs, rand, onLand, (x, z) => T.distTo(x, z) > W / 2 + 2.5);
  }

  photo.extras.push(buildReconstructedStreets(scene,T,groundY,grain));
  const streetGuide=buildStreetGuide(scene,groundY);
  out.setStreetGuide=on=>{streetGuide.visible=!!on;};

  // --- road ----------------------------------------------------------------
  const asphalt = asphaltTex();
  const road = new THREE.Mesh(
    ribbon(T, -W / 2 - 0.4, W / 2 + 0.4, 0.02, 18),
    new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -16 })
  );
  road.receiveShadow = true;
  scene.add(road);

  // kerbs on the inside of corners
  const kerbMat = new THREE.MeshStandardMaterial({ map: kerbTex(), roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -20 });
  {
    const tight = new Uint8Array(SAMPLES);
    for (let i = 0; i < SAMPLES; i++)
      if (Math.abs(T.curvature[i]) > 1 / 70) for (let k = -12; k <= 12; k++) tight[(i + k + SAMPLES) % SAMPLES] = 1;
    let i = 0;
    while (i < SAMPLES) {
      if (!tight[i]) {
        i++;
        continue;
      }
      const start = i;
      let sum = 0;
      while (i < SAMPLES && tight[i]) sum += T.curvature[i++];
      const side = Math.sign(sum) || 1; // + = right turn → inside is right
      const g =
        side > 0 ? ribbon(T, W / 2 - 1.1, W / 2 + 0.3, 0.045, 3, start, i) : ribbon(T, -W / 2 - 0.3, -W / 2 + 1.1, 0.045, 3, start, i);
      const m = new THREE.Mesh(g, kerbMat);
      m.receiveShadow = true;
      scene.add(m);
    }
  }

  // start/finish line + grid slots
  {
    const p = T.samples[0];
    const t = T.tangents[0];
    const line = new THREE.Mesh(
      new THREE.PlaneGeometry(W, 1.6),
      new THREE.MeshStandardMaterial({ map: checkerTex(), roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -24 })
    );
    line.rotation.x = -Math.PI / 2;
    line.rotation.z = Math.atan2(t.x, t.z);
    line.position.set(p.x, 0.05, p.z);
    scene.add(line);

    const slotMat = new THREE.MeshBasicMaterial({ color: '#e8e8e0', polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -24 });
    for (let k = 0; k < 8; k++) {
      const d = -10 - k * 8;
      const i = Math.floor(((d + T.length) % T.length) / T.ds);
      const off = k % 2 ? 3 : -3;
      const q = T.samples[i];
      const n = T.normals[i];
      const slot = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.3), slotMat);
      slot.rotation.x = -Math.PI / 2;
      slot.rotation.z = Math.atan2(T.tangents[i].x, T.tangents[i].z);
      slot.position.set(q.x + n.x * off, 0.05, q.z + n.z * off);
      scene.add(slot);
    }

    // start gantry with 5 lights
    const heading = Math.atan2(t.x, t.z);
    const gantry = new THREE.Group();
    const steel = new THREE.MeshStandardMaterial({ color: '#2b2f36', roughness: 0.6, metalness: 0.4 });
    const postG = new THREE.BoxGeometry(0.5, 7, 0.5);
    for (const s of [-1, 1]) {
      if(s===pit.side&&pitInside(pit,T,0))continue;
      const post = new THREE.Mesh(postG, steel);
      post.position.set(s * (W / 2 + 1.6), 3.5, 0);
      gantry.add(post);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(W + 3.6, 1.4, 0.6), steel);
    beam.position.y = 6.6;
    gantry.add(beam);
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(W + 3, 1.2),
      new THREE.MeshBasicMaterial({ map: bannerTex('WELLINGTON STREET RACE', '#0b2a6b', '#ffd200') })
    );
    sign.position.set(0, 6.6, -0.31);
    sign.rotation.y = Math.PI;
    gantry.add(sign);
    for (let k = 0; k < 5; k++) {
      const mat = new THREE.MeshStandardMaterial({ color: '#220000', emissive: '#000000' });
      const l = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.2, 16), mat);
      l.rotation.x = Math.PI / 2;
      l.position.set((k - 2) * 1.2, 6.6, -0.4);
      gantry.add(l);
      out.gantryLights.push(mat);
    }
    gantry.position.set(p.x, 0, p.z);
    gantry.rotation.y = heading;
    scene.add(gantry);
  }

  // --- concrete barriers + catch fences ------------------------------------
  const concrete = concreteTex();
  const wallMat = new THREE.MeshStandardMaterial({ map: concrete, roughness: 0.95, side: THREE.DoubleSide });
  const WL = W / 2 + 0.5;
  // Archival photographs show a mixture of concrete blocks, Armco and
  // local spectator fencing, not a continuous modern high catch fence.
  const fenceMat=new THREE.MeshStandardMaterial({map:fenceTex(),transparent:true,alphaTest:.4,side:THREE.DoubleSide,roughness:.75,metalness:.35});
  const steelMat=new THREE.MeshStandardMaterial({color:'#787c77',roughness:.8,metalness:.4});
  const postGeo=new THREE.BoxGeometry(.075,1,.075);
  for (const side of [-1,1]) {
    const allow=d=>!(side===pit.side&&pitOpen(pit,T,d));
    const armco=d=>year<=1988&&!pitInside(pit,T,d)&&d>260&&d<T.length-150&&Math.floor(d/48)%5===2;
    const concreteAllowed=d=>allow(d)&&!armco(d);
    for(const lat of [side*WL,side*(WL+.6)]){
      const m=new THREE.Mesh(wallRibbon(T,lat,0,1.05,6,3,concreteAllowed),wallMat);m.castShadow=true;m.receiveShadow=true;scene.add(m);
    }
    scene.add(new THREE.Mesh(ribbon(T,side*WL,side*(WL+.6),1.05,6,0,SAMPLES,2,concreteAllowed),wallMat));
    for(const [low,high] of [[.45,.7],[.81,1.04]]){const rail=new THREE.Mesh(wallRibbon(T,side*WL,low,high,4,3,d=>allow(d)&&armco(d)),steelMat);rail.name='Period metal guardrail';scene.add(rail);}
    const profile=d=>{
      if(!allow(d)||armco(d)||side===pit.side&&pitInside(pit,T,d))return 0;
      const i=T.sampleAt(d),p=T.pointAt(d,side*(WL+2.3));
      if(!onLand(p.x,p.z)||T.distTo(p.x,p.z)<W/2+1.4)return 0;
      // Higher mesh only in dense viewing zones and outside fast turns;
      // short intermittent wire panels elsewhere, and open concrete on dock edges.
      const nearStart=d<220||d>T.length-100;
      const corner=Math.abs(T.curvature[i])>.018;
      const sector=Math.floor(d/32);
      if(year<=1986)return nearStart||corner&&sector%3!==0?1:sector%5===1?1:0;
      return nearStart||corner&&sector%3!==0?2:sector%4<2?1:0;
    };
    for(const [kind,h] of [[1,1.2],[2,2.15]]){
      const m=new THREE.Mesh(wallRibbon(T,side*(WL+.6),1.05,1.05+h,3,3,d=>profile(d)===kind),fenceMat);
      m.name=kind===1?'Temporary spectator mesh':'Local tall catch fencing';scene.add(m);
    }
    const posts=[];for(let d=0;d<T.length;d+=4){const k=profile(d);if(k){const p=T.pointAt(d,side*(WL+.6));posts.push([p.x,p.z,k===1?1.2:2.15]);}}
    const inst=new THREE.InstancedMesh(postGeo,steelMat,posts.length),matrix=new THREE.Matrix4(),q=new THREE.Quaternion();
    posts.forEach(([x,z,h],i)=>inst.setMatrixAt(i,matrix.compose(new THREE.Vector3(x,1.05+h/2,z),q,new THREE.Vector3(1,h,1))));
    inst.name='Trackside fence posts';scene.add(inst);
  }
  buildPitLane(scene,T,pit);

  // sponsor hoardings on the barriers
  const BANNERS = [
    [`WATERFRONT 500`, '#ffffff', '#c3002f'],
    ['NOVA MOTOR SPORT', '#c3002f', '#ffffff'],
    ['Petrolux', '#ffffff', '#0b3c9e'],
    ['UNIDATA', '#c8102e', '#ffffff'],
    ['KEEN', '#ffffff', '#c8102e'],
    ['SONIQ', '#111111', '#ffffff'],
    ['STONEGRIP', '#111111', '#e60012'],
    ['ROADMASTER', '#ffd200', '#111111'],
    ['YOKOHAMA', '#ffffff', '#d7000f'],
    ['Velocity Oil', '#007a3d', '#ffffff'],
    ['SANSUI', '#111111', '#ffffff'],
    ['NGK', '#ffffff', '#c8102e'],
    ['THE EVENING POST', '#ffffff', '#111111'],
    [`WELLINGTON ${year}`, '#0b2a6b', '#ffd200']
  ];
  const bannerMats = BANNERS.map(([t, b, f]) => new THREE.MeshBasicMaterial({ map: bannerTex(t, b, f) }));
  const bannerG = new THREE.PlaneGeometry(11, 1.4);
  for (let d = 30, k = 0; d < T.length - 20; d += 75, k++) {
    const i = Math.floor(d / T.ds);
    const side = k % 2 ? 1 : -1;
    if(side===pit.side&&pitOpen(pit,T,d))continue;
    const p = T.samples[i];
    const n = T.normals[i];
    const b = new THREE.Mesh(bannerG, bannerMats[k % bannerMats.length]);
    const lat = side * (WL - 0.03);
    b.position.set(p.x + n.x * lat, 0.55, p.z + n.z * lat);
    const fx = -n.x * side;
    const fz = -n.z * side;
    b.rotation.y = Math.atan2(fx, fz);
    b.scale.y = 0.6;
    scene.add(b);
  }

  // tyre stacks on the outside of the tightest corners
  {
    const tyreG = new THREE.CylinderGeometry(0.45, 0.45, 1.6, 10);
    const tyreMat = new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.9 });
    const spots = [];
    for (let i = 0; i < SAMPLES; i += 6) if (Math.abs(T.curvature[i]) > 1 / 35) spots.push(i);
    const tyres = new THREE.InstancedMesh(tyreG, tyreMat, spots.length * 2);
    const m4 = new THREE.Matrix4();
    let c = 0;
    for (const i of spots) {
      const side = -Math.sign(T.curvature[i]);
      if(side===pit.side&&pitInside(pit,T,i*T.ds))continue;
      for (const extra of [0, 0.9]) {
        const lat = side * (WL + 1.7 + extra); // stacked behind the concrete
        const p = T.samples[i];
        const n = T.normals[i];
        m4.makeTranslation(p.x + n.x * lat, 0.8, p.z + n.z * lat);
        tyres.setMatrixAt(c++, m4);
      }
    }
    tyres.count=c;
    tyres.castShadow = true;
    scene.add(tyres);
  }

  const racePropsAvoid=[];
  // --- pedestrian bridges over Jervois Quay -------------------------------
  // lat is measured from the track centre at sample i (+ = driver's right)
  function bridgeAt(i, latFrom, latTo, h, color, piers, banner) {
    const p = T.samples[i];
    const n = T.normals[i];
    const t = T.tangents[i];
    const g = new THREE.Group();
    const freeLat=l=>pitClear(p.x+n.x*l,p.z+n.z*l,.6);
    // Footbridge landings/columns must flank the temporary pit road rather
    // than becoming obstacles in it. Extend the deck at a pit-side landing.
    for(let k=0;k<14&&!freeLat(latFrom);k++)latFrom+=Math.sign(latFrom);
    for(let k=0;k<14&&!freeLat(latTo);k++)latTo+=Math.sign(latTo);
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.8 });
    const span = Math.abs(latTo - latFrom);
    const mid = (latFrom + latTo) / 2;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(span, 0.9, 4.5), mat);
    deck.position.y = h;
    deck.castShadow = true;
    g.add(deck);
    for (const z of [2.15, -2.15]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(span, 1.1, 0.15), mat);
      rail.position.set(0, h + 1, z);
      g.add(rail);
    }
    for (let l of piers) {
      if(!freeLat(l)){
        const options=Array.from({length:12},(_,i)=>i+1).flatMap(v=>[l+v,l-v]);
        const replacement=options.find(v=>freeLat(v)&&T.distTo(p.x+n.x*v,p.z+n.z*v)>W/2+.8&&v>=Math.min(latFrom,latTo)&&v<=Math.max(latFrom,latTo));
        if(replacement==null)continue;
        l=replacement;
      }
      racePropsAvoid.push({x:p.x+n.x*l,z:p.z+n.z*l,r:1.3,special:true});
      const pier = new THREE.Mesh(new THREE.BoxGeometry(1.0, h, 1.0), mat);
      pier.position.set(-(l - mid), h / 2, 0); // local x = −lateral
      g.add(pier);
    }
    // a landing and a flight of stairs down to the footpath at each end, running alongside the road
    {
      const stairMat = new THREE.MeshStandardMaterial({ color: '#a39e95', roughness: 0.9 });
      const rise = 0.18;
      const tread = 0.3;
      const steps = Math.round(h / rise);
      for (const [end, dir] of [[1, 1], [-1, -1]]) {
        const x = end * (span / 2 + 1.15);
        const l=mid-x;
        racePropsAvoid.push({x:p.x+n.x*l+t.x*dir*5,z:p.z+n.z*l+t.z*dir*5,r:6,special:true});
        const landing = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.9, 4.5), mat);
        landing.position.set(x, h, 0);
        landing.castShadow = true;
        g.add(landing);
        for (let k = 0; k < steps; k++) {
          const top = h - (k + 1) * rise;
          if (top <= 0.02) break;
          const st = new THREE.Mesh(new THREE.BoxGeometry(2.0, top, tread), stairMat);
          st.position.set(x, top / 2, dir * (2.25 + (k + 0.5) * tread));
          st.castShadow = st.receiveShadow = true;
          g.add(st);
        }
        // handrails down both sides of the flight
        const run = steps * tread;
        const len = Math.hypot(run, h);
        for (const side of [-1, 1]) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, len), mat);
          rail.position.set(x + side * 1.0, h / 2 + 0.95, dir * (2.25 + run / 2));
          rail.rotation.x = dir * Math.atan2(h, run);
          g.add(rail);
        }
      }
    }
    if (banner) {
      const bm = new THREE.MeshBasicMaterial({ map: bannerTex(...banner) });
      for (const z of [2.3, -2.3]) {
        const b = new THREE.Mesh(new THREE.PlaneGeometry(span * 0.85, 1.6), bm);
        b.position.set(0, h + 0.1, z);
        if (z < 0) b.rotation.y = Math.PI;
        g.add(b);
      }
    }
    g.position.set(p.x + n.x * mid, 0, p.z + n.z * mid);
    g.rotation.y = Math.atan2(t.x, t.z);
    scene.add(g);
  }
  // over both Jervois carriageways, located from the southbound lane (city side = +lat)
  const overJervois = (u, h, color, extraCity = 0, extraHarbour = 0) => {
    const [x, z] = J(u, -LANE);
    const i = T.nearestGlobal(x, z);
    if (T.lateral(x, z, i) ** 2 > 4) return; // that carriageway isn't part of this layout here
    const sbIsRight = T.tangents[i].z > 0; // heading south: right (+lat) is the city side
    const c = sbIsRight ? 1 : -1;
    const city = c * (W / 2 + 3 + extraCity);
    const harbour = -c * (2 * LANE + W / 2 + 3 + extraHarbour);
    bridgeAt(i, harbour, city, 6.2, color, [c * (W / 2 + 1.5), -c * LANE, -c * (2 * LANE + W / 2 + 1.5)]);
  };
  overJervois(1745, 6.2, '#9a9286'); // footbridge by the octagon towers
  if (Y.cityToSea) overJervois(1495, 6.8, '#c8b48a', 18, 30); // City to Sea bridge (1994)
  const dunlop = T.corners.find((c) => c.name === 'Grandstand Bridge');
  if (dunlop) {
    const c = T.tangents[dunlop.sample].z < 0 ? 1 : -1; // northbound: right (+) is the harbour side
    bridgeAt(dunlop.sample, c * (W / 2 + 3), -c * (2 * LANE + W / 2 + 3), 5.6, '#2a2a2a', [c * (W / 2 + 1.5), -c * LANE, -c * (2 * LANE + W / 2 + 1.5)], ['ROADMASTER', '#ffd200', '#111111']);
  }

  // big hoardings on scaffolding behind the fence on the start straight (cf. 1990 start photo)
  {
    const BOARDS = [
      ['UNIDATA', '#c8102e', '#ffffff'],
      ['KEEN  KEEN', '#ffffff', '#c8102e'],
      ['NOVA', '#ffffff', '#c3002f'],
      ['SONIQ', '#111111', '#ffffff']
    ];
    const scaff = new THREE.MeshStandardMaterial({ color: '#8a8f96', metalness: 0.6, roughness: 0.5 });
    BOARDS.forEach((bd, k) => {
      const i = Math.floor(((k * 55 + 25) % T.length) / T.ds);
      const p = T.samples[i];
      const n = T.normals[i];
      if(pit.side===1&&pitInside(pit,T,i*T.ds))return;
      const lat = W / 2 + 3.2; // driver's right = city side on the southbound start straight
      const g = new THREE.Group();
      const face = new THREE.Mesh(new THREE.PlaneGeometry(14, 2.6), new THREE.MeshBasicMaterial({ map: bannerTex(...bd) }));
      face.position.y = 3.2;
      g.add(face);
      for (const x of [-6.5, 0, 6.5]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.15, 4.5, 0.15), scaff);
        post.position.set(x, 2.25, -0.3);
        g.add(post);
      }
      g.position.set(p.x + n.x * lat, 0, p.z + n.z * lat);
      g.rotation.y = Math.atan2(-n.x, -n.z);
      scene.add(g);
    });
  }

  // --- buildings traced from the 1993 aerial --------------------------------
  const avoid = [...racePropsAvoid]; // {x,z,r} where procedural buildings must not go
  let fkDeck = null; // raised Frank Kitts Park { poly, h }
  const lmMat = (c, r = 0.85, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
  const addMesh = (geo, mat, x, y, z, ry = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    m.castShadow = true;
    m.receiveShadow = true;
    scene.add(m);
    return m;
  };
  {
    // heritage facades face the nearest of Jervois/Customhouse Quay or Cable St
    const face = (x, z) => {
      const a = J(-z / S + AERIAL.u0, 0);
      const b = C(x / S + AERIAL.v0, 0);
      return Math.hypot(a[0]-x,a[1]-z) < Math.hypot(b[0]-x,b[1]-z) ? a : b;
    };
    const clearOrNull = makeBuildingClearance(T);
    // buildings whose nearest corner is within 130 m of this year's circuit
    const trackPts = T.samples.filter((_, i) => i % 6 === 0);
    const nearTrack = (pts) => pts.some(([x, z]) => trackPts.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < 130 * 130));
    const city = buildTracedCity(scene, year, face, clearOrNull, groundY, nearTrack);
    avoid.push(...city.avoid);

    // Cast-iron gates and dockside cranes: original period-style models placed
    // outside the racing corridor. Exact equipment positions varied by year.
    const footprints = activeBuildings(year);
    const occupied = (x,z) => footprints.some(b => b.pts ? pointInPoly(x,z,b.pts) : Math.hypot(x-b.oct[0],z-b.oct[1]) < b.oct[2]);
    const wharfProp = (factory, x, z, ry, radius) => {
      // Keep the whole prop's base on dry ground outside the barriers and buildings.
      for (const [dx,dz] of [[0,0],[radius,0],[-radius,0],[0,radius],[0,-radius]]) {
        if (!pitClear(x+dx,z+dz) || !onLand(x+dx,z+dz) || T.distTo(x+dx,z+dz) < W/2+3 || occupied(x+dx,z+dz)) return;
      }
      const obj=factory();
      obj.position.set(x,groundY(x,z),z);obj.rotation.y=ry;scene.add(obj);
      avoid.push({x,z,r:radius+1});
    };
    for(const [x,z,ry] of [[-61,-403,.2],[-68,-510,.2],[-53,-584,.5],[-20,-649,.6],[8,-704,.3],[106,-856,.35],[46,113,-.6]]) {
      wharfProp(makeWharfGate,x,z,ry,3);
    }
    for(const [x,z,ry] of [[22,-399,0],[15,-276,0],[66,-519,0],[141,-810,-.4],[257,119,-.8],[571,226,-.55]]) {
      wharfProp(makeWharfCrane,x,z,ry,2.6);
    }

    // Working docks: dock equipment is deliberately outside the racing corridor.
    const propPositions=[];
    const placeDock=(factory,x,z,ry,r)=>{
      if(propPositions.some(p=>Math.hypot(p.x-x,p.z-z)<p.r+r+1))return false;
      for(const dx of [-r,0,r])for(const dz of [-r,0,r]){
        if(!pitClear(x+dx,z+dz)||!onLand(x+dx,z+dz)||occupied(x+dx,z+dz)||T.distTo(x+dx,z+dz)<W/2+3)return false;
      }
      const o=factory();o.position.set(x,groundY(x,z),z);o.rotation.y=ry;scene.add(o);
      const a={x,z,r:r+.6,special:true};avoid.push(a);propPositions.push(a);return true;
    };
    const dockCandidates=[];
    for(let z=304;z<=432;z+=8)for(let x=386;x<=616;x+=9)dockCandidates.push([x,z]);
    // Sort nearest the real Chaffers warehouse/depot, not by random world coordinates.
    dockCandidates.sort((a,b)=>Math.hypot(a[0]-532,a[1]-359)-Math.hypot(b[0]-532,b[1]-359));
    let containers=0,trucks=0,lifts=0;
    for(const [x,z] of dockCandidates){
      if(containers<12&&placeDock(()=>freightContainer(['red','blue','green','cream'][containers%4]),x,z,.12,3.4))containers++;
      else if(trucks<5&&placeDock(flatbedTruck,x,z,.14,3.8))trucks++;
      else if(lifts<4&&placeDock(forklift,x,z,.6,1.8))lifts++;
      if(containers>=12&&trucks>=5&&lifts>=4)break;
    }
    for(const [x,z,sign] of [[445,310,'HERD ST'],[526,316,'CHAFFERS ST'],[387,338,'CABLE ST'],[588,310,'CLYDE QUAY']]){
      if(!placeDock(()=>streetSign(sign),x,z,.2,1.1)){
        for(const dx of [-8,8,-16,16])if(placeDock(()=>streetSign(sign),x+dx,z,.2,1.1))break;
      }
    }
    for(const [x,z] of [[440,324],[464,334],[520,350],[546,388],[579,399],[601,385],[631,372]])placeDock(telegraphPole,x,z,.2,1.1);

    // Moored yachts in Clyde Quay Boat Harbour, following the 1988 aerial rows.
    const boats=[];
    for(const z of [289,321,344])for(let x=660;x<=892;x+=16){
      if([[0,0],[-2,0],[2,0],[0,5],[0,-5]].some(([dx,dz])=>onLand(x+dx,z+dz)))continue;
      boats.push({x,z,yaw:.1+(boats.length%4)*.14});
    }

    if(boats.length)scene.add(yachtFleet(boats));

    // Te Papa's construction changes with the selected race year.
    if(Y.tePapa){
      const [x0,z0]=PX(860,2200),[x1,z1]=PX(1130,2645);
      const cx=(x0+x1)/2,cz=(z0+z1)/2,sx=Math.abs(x1-x0),sz=Math.abs(z1-z0);
      const safe=(x,z,w,d)=>{
        for(const dx of [-w/2,0,w/2])for(const dz of [-d/2,0,d/2]){
          const px=cx+x+dx,pz=cz+z+dz;
          if(!onLand(px,pz)||occupied(px,pz)||T.distTo(px,pz)<W/2+3)return false;
        }
        return true;
      };
      const g=tePapaWorksite(year,sx,sz,safe);g.position.set(cx,0,cz);scene.add(g);
      // Prevent parking and crowds from covering the worksite.
      footprints.push({pts:[[x0,z0],[x1,z0],[x1,z1],[x0,z1]]});
      avoid.push({x:cx,z:cz,r:Math.hypot(sx,sz)/2,special:true});
    }

    // Harbour House: the green-and-gold shield on the roof, facing the harbour and the circuit
    const bp = city.byName.get('Harbour House');
    if (bp?.box) {
      const shield = canvasTex(
        512,
        600,
        (c, w, h) => {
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
          c.fillText('HH', w / 2, h * 0.46);
        },
        false
      );
      const signMat = new THREE.MeshBasicMaterial({ map: shield, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide, toneMapped: false });
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(11, 13), signMat);
      sign.position.set(bp.box.cx, bp.h + 8, bp.box.cz);
      sign.rotation.y = Math.atan2(1, 0); // broadside to Customhouse Quay (east–west view)
      scene.add(sign);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.2, 9), lmMat('#8f8d86'));
      frame.position.set(bp.box.cx, bp.h + 1.2, bp.box.cz);
      scene.add(frame);
    }

    // Original park architecture is rendered in both ground modes.
    if (Y.frankKitts) fkDeck=buildFrankKittsPark(scene,T,clearOrNull,rand);

    // --- open-air carparks: concrete with painted bays and parked cars
    {
      const CARPARKS = [
        { px: [[1190, 1840], [1430, 1780], [1600, 1800], [1640, 1880], [1600, 1935], [1220, 1950]] }, // beside the lagoon
        { px: [[850, 2060], [1180, 2060], [1185, 2195], [850, 2195]] }, // Taranaki St wharf
        { px: [[850, 2195], [1180, 2195], [1180, 2350], [850, 2350]], until: 1992 }, // (Te Papa site from 1993)
        { px: [[2290, 1530], [2600, 1530], [2600, 1650], [2290, 1650]], until:1994 }, // Queens Wharf root before redevelopment
        { px: [[2690, 1470], [2960, 1470], [2960, 1650], [2690, 1650]] }, // north of the Bond Store
        { px: [[1720, 1520], [2280, 1520], [2280, 1680], [1720, 1680]], until: 1989 } // before Frank Kitts Park
      ];
      const BW = 2.6; // bay width
      const MOD = 17; // two rows of 5.5 m bays + 6 m aisle
      const bayTex = canvasTex(64, Math.round((MOD / BW) * 64), (c, w, h) => {
        c.fillStyle = '#8f8c86';
        c.fillRect(0, 0, w, h);
        for (let k = 0; k < 900; k++) {
          c.fillStyle = `rgba(${k % 2 ? 255 : 0},${k % 2 ? 255 : 0},${k % 2 ? 255 : 0},0.05)`;
          c.fillRect((k * 37) % w, (k * 91) % h, 2, 2);
        }
        const bay = (5.5 / MOD) * h;
        c.fillStyle = '#f1efe6';
        c.fillRect(0, 0, 3, bay);
        c.fillRect(0, h - bay, 3, bay);
        c.fillRect(0, bay - 2, w, 3);
        c.fillRect(0, h - bay - 1, w, 3);
        c.fillStyle = 'rgba(0,0,0,0.12)'; // oil stains in the bays
        c.beginPath();
        c.ellipse(w / 2, bay * 0.5, 9, 18, 0, 0, Math.PI * 2);
        c.ellipse(w / 2, h - bay * 0.5, 9, 18, 0, 0, Math.PI * 2);
        c.fill();
      });
      const padMat = new THREE.MeshStandardMaterial({ map: bayTex, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
      const inBuilding = (x, z) =>
        footprints.some((b) => (!b.until || year <= b.until) && (b.pts ? pointInPoly(x, z, b.pts) : Math.hypot(x - b.oct[0], z - b.oct[1]) < b.oct[2] + 1)) || propPositions.some(p=>Math.hypot(x-p.x,z-p.z)<p.r);
      const parked = [];
      for (const cp of CARPARKS) {
        if (cp.until && year > cp.until) continue;
        // cut the pad back to the barrier line (the circuit runs straight through some of them)
        const ring = clearOrNull(cp.px.map(([u, v]) => PX(u, v)));
        if (!ring) continue;
        // bay direction from the longest edge
        let best = 0;
        let ang = 0;
        ring.forEach((p, i) => {
          const q = ring[(i + 1) % ring.length];
          const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
          if (L > best) [best, ang] = [L, Math.atan2(q[1] - p[1], q[0] - p[0])];
        });
        const e1 = [Math.cos(ang), Math.sin(ang)];
        const e2 = [-e1[1], e1[0]];
        const shape = new THREE.Shape(ring.map(([x, z]) => new THREE.Vector2(x, z)));
        const sp = shape.getPoints();
        const pos = [];
        const uv = [];
        for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(sp, [])) {
          const up = (sp[c].x - sp[a].x) * (sp[b].y - sp[a].y) - (sp[b].x - sp[a].x) * (sp[c].y - sp[a].y) > 0;
          for (const k of up ? [a, b, c] : [a, c, b]) {
            pos.push(sp[k].x, 0.02, sp[k].y);
            uv.push((sp[k].x * e1[0] + sp[k].y * e1[1]) / BW, (sp[k].x * e2[0] + sp[k].y * e2[1]) / MOD);
          }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.computeVertexNormals();
        const pad = new THREE.Mesh(g, padMat);
        pad.receiveShadow = true;
        scene.add(pad);
        // parked cars in the painted bays (bay centres in the same e1/e2 grid as the texture)
        const a0 = Math.min(...ring.map(([x, z]) => x * e1[0] + z * e1[1]));
        const a1 = Math.max(...ring.map(([x, z]) => x * e1[0] + z * e1[1]));
        const b0 = Math.min(...ring.map(([x, z]) => x * e2[0] + z * e2[1]));
        const b1 = Math.max(...ring.map(([x, z]) => x * e2[0] + z * e2[1]));
        for (let a = Math.ceil(a0 / BW) * BW + BW / 2; a < a1; a += BW)
          for (let m = Math.floor(b0 / MOD) * MOD; m < b1; m += MOD)
            for (const off of [2.75, MOD - 2.75]) {
              if (rand() > 0.68) continue;
              const b = m + off;
              const x = a * e1[0] + b * e2[0];
              const z = a * e1[1] + b * e2[1];
              const spec = chooseRoadCar(year, rand);
              // Car nose points along the bay depth axis, not across neighbouring bays.
              const yaw = Math.atan2(e2[0], e2[1]) + (off > MOD / 2 ? Math.PI : 0) + (rand() < .32 ? Math.PI : 0) + (rand() - .5) * .045;
              if (!carFootprint(spec,x,z,yaw).every(([px,pz]) =>
                pointInPoly(px,pz,ring) && pitClear(px,pz) && onLand(px,pz) && !inBuilding(px,pz) && T.distTo(px,pz) > W/2+3)) continue;
              parked.push({x,z,yaw,spec});
              // Keep spectators off the parked vehicles.
              avoid.push({x,z,r:Math.hypot(spec.l,spec.w)/2+.2,special:true});
            }
      }
      if (parked.length) addParkedCars(scene, parked, rand);
    }
  }

  // The two 1995 buildings and Shed 6 now use the shared landmark
  // catalogue above, including crowd, parking and road clearance.
  if(Y.arena){
    // Three sail-like canopies over the plaza between the two centres.
    // Approximate positions; only place where the historic land and track permit.
    const sails=new THREE.Group();sails.name='Queens Wharf plaza sails';
    const fabric=new THREE.MeshStandardMaterial({color:'#eeeae0',roughness:.85,side:THREE.DoubleSide});
    const poleMat=lmMat('#777f81');
    for(const x of [-48,-27,-6]){
      const z=-419;
      const corners=[[x-8,z-7],[x+8,z-7],[x+8,z+7],[x-8,z+7]];
      if(!corners.every(([a,b])=>onLand(a,b)&&T.distTo(a,b)>W/2+3&&pitClear(a,b)))continue;
      const points=[[-8,7,-7],[8,5,-7],[8,7,7],[-8,5,7],[0,8.7,0]];
      const g=new THREE.BufferGeometry();
      g.setAttribute('position',new THREE.Float32BufferAttribute(points.flat(),3));
      g.setIndex([0,1,4,1,2,4,2,3,4,3,0,4]);g.computeVertexNormals();
      const m=new THREE.Mesh(g,fabric);m.position.set(x,0,z);m.castShadow=true;sails.add(m);
      for(const [a,h,b] of points.slice(0,4)){
        const p=new THREE.Mesh(new THREE.CylinderGeometry(.10,.13,h,8),poleMat);
        p.position.set(x+a,h/2,z+b);sails.add(p);
      }
    }
    scene.add(sails);
  }

  // (the Overseas Passenger Terminal is now traced from the 1988 photo, in geodata BUILDINGS)

  // (no invented buildings: only what is traced from the 1993 photo, plus the dated landmarks above)

  // --- trees, placed where the 1993 photo shows them -------------------------
  {
    const groups = [
      // [u0, u1, v0, v1, count, kind] in aerial px
      [950, 1240, 1480, 1630, 26, 'street'], // verges at the Jervois / Cable St junction
      [1300, 1450, 1590, 1820, 10, 'park'], // lawn beside the lagoon
      [1400, 1620, 1120, 1440, 6, 'street'], // Civic Square
      [4350, 4925, 1050, 1550, 60, 'park'], // Parliament grounds
      [3600, 3800, 1680, 1760, 6, 'street'] // Customhouse Quay plaza
    ];
    const park = [];
    const street = [];
    for (const [u0, u1, v0, v1, n, kind] of groups) {
      for (let k = 0, tries = 0; k < n && tries < n * 20; tries++) {
        const [x, z] = PX(u0 + rand() * (u1 - u0), v0 + rand() * (v1 - v0));
        if (!pitClear(x,z,1) || !onLand(x, z) || T.distTo(x, z) < W / 2 + (kind === 'park' ? 7 : 4.5)) continue;
        if (avoid.some((a) => Math.hypot(a.x - x, a.z - z) < a.r)) continue;
        if(fkDeck&&pointInPoly(x,z,fkDeck.poly))continue;
        (kind === 'park' ? park : street).push([x, z, 0.8 + rand() * 0.4, groundY(x,z)]);
        k++;
      }
    }
    plantTrees(scene, park, [pohutukawaGeometry, pohutukawaGeometry, cabbageTreeGeometry], rand);
    plantTrees(scene, street, [streetTreeGeometry, streetTreeGeometry], rand);
  }

  // --- street lights along the circuit ------------------------------------
  {
    const spots = [];
    for (let d = 10; d < T.length; d += 38) {
      const i = Math.floor(d / T.ds);
      const n = T.normals[i];
      const p = T.samples[i];
      const lat = -(W / 2 + 2.2);
      const x = p.x + n.x * lat;
      const z = p.z + n.z * lat;
      if (pitClear(x,z,.6) && onLand(x, z) && T.distTo(x, z) > W / 2 + 1.5) spots.push([x, z, Math.atan2(n.x, n.z)]);
    }
    const poleG = new THREE.CylinderGeometry(0.12, 0.16, 9, 6);
    const armG = new THREE.BoxGeometry(0.15, 0.15, 3);
    armG.translate(0, 0, 1.5);
    const mat = lmMat('#6f747a', 0.5, 0.6);
    const poles = new THREE.InstancedMesh(poleG, mat, spots.length);
    const arms = new THREE.InstancedMesh(armG, mat, spots.length);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const one = new THREE.Vector3(1, 1, 1);
    spots.forEach(([x, z, r], k) => {
      m4.compose(new THREE.Vector3(x, 4.5, z), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r), one);
      poles.setMatrixAt(k, m4);
      m4.compose(new THREE.Vector3(x, 9, z), q, one);
      arms.setMatrixAt(k, m4);
    });
    poles.name='Trackside lamps';arms.name='Trackside lamp arms';scene.add(poles, arms);
  }

  // Reference mode is reversible and preserves each frame's own UV/map.
  out.hasMapbox=!!satellite;
  out.setGroundMode = mode => {
    if(!['historic','mapbox','reconstructed'].includes(mode))return false;
    if(mode==='mapbox'&&!out.hasMapbox)return false;
    for(const {mesh,historical,clean,mapbox} of photo.layers)mesh.material=mode==='historic'?historical:mode==='mapbox'?mapbox:clean;
    for(const layer of photo.extras)layer.visible=mode==='reconstructed';
    out.groundMode=mode;
    out.historicGround=mode==='historic';
    return true;
  };
  // Retain the existing scenery API for reconstructed ground.
  out.setPhoto = on => out.setGroundMode(on?'historic':'reconstructed');
  // Both versions remain alive for instant switching; release resources
  // even when the inactive variant is not attached to a scene mesh.
  out.disposeGround = () => {
    for(const {historical,clean,mapbox} of photo.layers){
      historical.map?.dispose();historical.alphaMap?.dispose();
      historical.dispose();clean.dispose();if(mapbox&&mapbox!==historical)mapbox.dispose();
    }
    grain.dispose();satellite?.dispose();
  };
  out.setPhoto(historicGround);

  // --- spectators ------------------------------------------------------------
  out.crowd = buildCrowd(scene, T, year, rand, { onLand, fkDeck, avoid, pit });

  out.sceneryEnd = scene.children.length;
  return out;
}
