// src/lib/game/nature.js  [codebase: waterfront-racer]
// Harbour water (reflective, animated), rock seawall, and pōhutukawa trees.
import * as THREE from 'three';
import { Water } from 'three/examples/jsm/objects/Water.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Tileable normal map from summed integer-frequency waves (no external image needed). */
function waterNormals(size = 256) {
  const waves = [];
  let seed = 7;
  const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 28; i++) {
    const kx = Math.round((r() - 0.5) * 24) || 1;
    const ky = Math.round((r() - 0.5) * 24) || 1;
    const amp = 1 / Math.sqrt(kx * kx + ky * ky);
    waves.push({ kx, ky, amp, ph: r() * Math.PI * 2 });
  }
  const H = new Float32Array(size * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let h = 0;
      for (const w of waves) h += w.amp * Math.sin(((w.kx * x + w.ky * y) / size) * Math.PI * 2 + w.ph);
      H[y * size + x] = h;
    }
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  const at = (x, y) => H[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * 2.2;
      const dy = (at(x, y + 1) - at(x, y - 1)) * 2.2;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      img.data[i] = (-dx / len) * 127 + 128;
      img.data[i + 1] = (-dy / len) * 127 + 128;
      img.data[i + 2] = (1 / len) * 127 + 128;
      img.data[i + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function makeWater(scene, sunDir) {
  const water = new Water(new THREE.PlaneGeometry(60000, 60000), {
    textureWidth: 512,
    textureHeight: 512,
    waterNormals: waterNormals(),
    sunDirection: sunDir.clone().normalize(),
    sunColor: 0xfff1d8,
    waterColor: 0x1b5566,
    distortionScale: 1.6,
    fog: !!scene.fog,
    alpha: 1
  });
  // Wellington harbour is more green-blue than mirror: tone down sky reflection
  water.material.fragmentShader = water.material.fragmentShader
    .replace('float rf0 = 0.3;', 'float rf0 = 0.06;')
    .replace('reflectionSample * 0.9', 'reflectionSample * vec3(0.55, 0.68, 0.75)')
    .replace('sunColor * diffuseLight * 0.3 + scatter', 'sunColor * diffuseLight * 0.25 + scatter * 1.6 + waterColor * 0.6');
  water.material.needsUpdate = true;
  water.rotation.x = -Math.PI / 2;
  water.position.y = -1.5;
  water.material.uniforms.size.value = 6; // smaller ripples
  scene.add(water);
  return water;
}

/** Rip-rap (rock armour) along coast segments [[x0,z0],[x1,z1]], pushed seaward. */
export function makeRockWall(scene, segments, rand, onLand, keep = () => true) {
  const geo = new THREE.DodecahedronGeometry(1, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setXYZ(i, pos.getX(i) * (0.8 + rand() * 0.4), pos.getY(i) * (0.7 + rand() * 0.3), pos.getZ(i) * (0.8 + rand() * 0.4));
  geo.computeVertexNormals();
  const spots = [];
  for (const [[x0, z0], [x1, z1]] of segments) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    if (len < 0.5) continue;
    let nx = (z1 - z0) / len;
    let nz = -(x1 - x0) / len;
    const mx = (x0 + x1) / 2;
    const mz = (z0 + z1) / 2;
    if (onLand(mx + nx * 3, mz + nz * 3)) {
      nx = -nx;
      nz = -nz;
    }
    for (let d = 0; d < len; d += 1.6) {
      const t = d / len;
      for (const row of [0.5, 1.8, 3.1]) {
        const x = x0 + (x1 - x0) * t + nx * (row + rand() * 0.6);
        const z = z0 + (z1 - z0) * t + nz * (row + rand() * 0.6);
        if (keep(x, z)) spots.push([x, -0.45 - row * 0.4 + rand() * 0.2, z, 0.7 + rand() * 0.7]);
      }
    }
  }
  if (!spots.length) return null;
  const mesh = new THREE.InstancedMesh(
    geo,
    new THREE.MeshStandardMaterial({ color: '#7d7b74', roughness: 0.95, flatShading: true }),
    spots.length
  );
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const sc = new THREE.Vector3();
  const col = new THREE.Color();
  spots.forEach(([x, y, z, s], k) => {
    q.setFromEuler(e.set(rand() * 3, rand() * 3, rand() * 3));
    m4.compose(new THREE.Vector3(x, y, z), q, sc.set(s * 1.1, s * 0.8, s));
    mesh.setMatrixAt(k, m4);
    const g = 0.75 + rand() * 0.35;
    mesh.setColorAt(k, col.setRGB(g, g * 0.98, g * 0.92));
  });
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

// ---------------------------------------------------------------------------
// Trees: each variant is one merged geometry with vertex colours.
// ---------------------------------------------------------------------------
function colourise(geo, base, rand, vary = 0.12, shadeY = null) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  const p = g.attributes.position;
  const c = new Float32Array(p.count * 3);
  const col = new THREE.Color(base);
  for (let i = 0; i < p.count; i += 3) {
    const v = 1 - vary + rand() * vary * 2;
    for (let k = 0; k < 3; k++) {
      const y = p.getY(i + k);
      const shade = shadeY ? 0.65 + 0.35 * Math.min(1, Math.max(0, (y - shadeY[0]) / (shadeY[1] - shadeY[0]))) : 1;
      c[(i + k) * 3] = col.r * v * shade;
      c[(i + k) * 3 + 1] = col.g * v * shade;
      c[(i + k) * 3 + 2] = col.b * v * shade;
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.deleteAttribute('uv');
  return g;
}

function blob(r, rand, detail = 1) {
  const g = new THREE.IcosahedronGeometry(r, detail);
  const p = g.attributes.position;
  // consistent displacement per unique vertex position
  const cache = new Map();
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    if (!cache.has(key)) cache.set(key, 0.78 + rand() * 0.44);
    const s = cache.get(key);
    p.setXYZ(i, p.getX(i) * s, p.getY(i) * s * 0.8, p.getZ(i) * s);
  }
  const normal=g.attributes.normal;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i)/.64,z=p.getZ(i),l=Math.hypot(x,y,z)||1;
    normal.setXYZ(i,x/l,y/l,z/l);
  }
  normal.needsUpdate=true;
  return g;
}

// Tapered branching structure, rather than trunks ending abruptly in spheres.
function branch(parts,a,b,r0,r1,rand,color='#5e5140',segments=8){
  const A=new THREE.Vector3(...a),B=new THREE.Vector3(...b),d=B.clone().sub(A);
  const g=new THREE.CylinderGeometry(r1,r0,d.length(),segments);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize()));
  g.translate(...A.add(B).multiplyScalar(.5).toArray());
  parts.push(colourise(g,color,rand,.13));
}
function crownClump(parts,center,r,rand,base,spread=1){
  // Small overlapping, irregular foliage volumes with soft normals and a
  // shaded core. Fine leaf sprays break up the silhouette rather than using
  // a few conspicuous geometric balls.
  const b=blob(r,rand,1);b.scale(1.10,spread,1.02);b.translate(...center);
  parts.push(colourise(b,base,rand,.075,[center[1]-r,center[1]+r]));
  const pos=[];
  for(let j=0;j<20;j++){
    const a=rand()*Math.PI*2,h=rand()*2-1,rr=Math.sqrt(1-h*h),rad=r*(.74+rand()*.46);
    const cx=center[0]+Math.cos(a)*rr*rad,cy=center[1]+h*rad*spread,cz=center[2]+Math.sin(a)*rr*rad;
    const d=.17+rand()*.16,w=d*(.32+rand()*.17),yaw=rand()*Math.PI*2;
    const ux=Math.cos(yaw),uz=Math.sin(yaw),ny=(rand()-.5)*.25;
    const ax=cx-ux*d,az=cz-uz*d,bx=cx+ux*d,bz=cz+uz*d;
    const left=[cx-uz*w,cy+ny,cz+ux*w],right=[cx+uz*w,cy-ny,cz-ux*w],tip=[bx,cy+.05,bz],stem=[ax,cy-.04,az],ridge=[cx,cy+.05,cz];
    pos.push(...stem,...left,...ridge,...left,...tip,...ridge,...tip,...right,...ridge,...right,...stem,...ridge);
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geo.computeVertexNormals();
  parts.push(colourise(geo,base,rand,.23,[center[1]-r,center[1]+r]));
}
function rootedTree(main,rand){
  const parts=[];
  // Grey-brown root flare; curved main trunk and connected forks.
  for(let i=0;i<6;i++){
    const a=i*Math.PI/3;branch(parts,[Math.cos(a)*.44,.02,Math.sin(a)*.44],[0,.55,0],.065,.14,rand,'#70604b',6);
  }
  if(main==='pohutukawa'){
    branch(parts,[0,0,0],[.13,1.2,-.1],.45,.33,rand,'#675a49',10);
    const n=5,greens=['#294b2b','#345a32','#41663b','#3c5e34','#496f3d'];
    for(let k=0;k<n;k++){
      const a=k*Math.PI*2/n+rand()*.35,dir=[Math.cos(a),Math.sin(a)],fork=[dir[0]*1.2,2.7+rand()*.45,dir[1]*1.2],end=[dir[0]*2.3,4.0+rand()*.65,dir[1]*2.3];
      branch(parts,[.13,1.15,-.1],fork,.27,.16,rand,'#665947');
      branch(parts,fork,end,.17,.075,rand,'#605141');
      for(let j=0;j<5;j++){
        const ang=a+(j-2)*.43,rr=2.4+rand()*1.1;
        const c=[Math.cos(ang)*rr,4.25+rand()*.95,Math.sin(ang)*rr];
        branch(parts,end,[c[0],c[1]-.35,c[2]],.065,.025,rand,'#635642',5);
        crownClump(parts,c,.9+rand()*.55,rand,greens[(k+j)%greens.length],.75);
      }
    }
    for(let j=0;j<7;j++){
      const a=j*Math.PI*2/7,c=[Math.cos(a)*1.55,4.95+rand()*.60,Math.sin(a)*1.55];
      crownClump(parts,c,1.0+rand()*.36,rand,greens[j%greens.length],.78);
    }
    // Subtle small flower clusters, scattered into the crown.
    for(let j=0;j<12;j++){
      const a=rand()*Math.PI*2,r=2.1+rand()*1.35,f=blob(.16+rand()*.11,rand,1);
      f.translate(Math.cos(a)*r,4.8+rand()*.95,Math.sin(a)*r);
      parts.push(colourise(f,j%2?'#992d28':'#b94032',rand,.12));
    }
  }else{
    branch(parts,[0,0,0],[.12,2.5,0],.30,.18,rand,'#76634e',10);
    branch(parts,[.12,2.5,0],[0,4.9,.16],.18,.085,rand,'#72604f');
    for(let i=0;i<6;i++){
      const a=i*Math.PI/3+rand()*.3,rad=1.1+rand()*.65,fork=[Math.cos(a)*rad,4.45+rand()*.55,Math.sin(a)*rad];
      branch(parts,[.10,2.5+rand()*.8,0],fork,.13,.05,rand,'#73604c');
      for(let j=0;j<3;j++){
        const ang=a+(j-1)*.58,rr=rad+.5+rand()*.45;
        const c=[Math.cos(ang)*rr,5.05+rand()*1.05,Math.sin(ang)*rr];
        branch(parts,fork,[c[0],c[1]-.45,c[2]],.05,.018,rand,'#675743',5);
        crownClump(parts,c,.83+rand()*.43,rand,['#527b3d','#416b36','#638647'][(j+i)%3],1.08);
      }
    }
    for(let j=0;j<3;j++)crownClump(parts,[(j-1)*.8,6.2+rand()*.5,rand()-.5],1.1,rand,'#5b8441',1.15);
  }
  const g=mergeGeometries(parts,false);parts.forEach(p=>p.dispose());return g;
}
/** Pōhutukawa: spreading multi-trunk coastal evergreen. */
export function pohutukawaGeometry(rand){return rootedTree('pohutukawa',rand);}
export function streetTreeGeometry(rand){return rootedTree('street',rand);}

/** Tī kōuka: grey branched trunk and many curved, strap-shaped leaves. */
export function cabbageTreeGeometry(rand){
  const parts=[];
  branch(parts,[0,0,0],[.10,2.7,0],.22,.13,rand,'#81725d',9);
  branch(parts,[.10,2.7,0],[0,3.6,.1],.13,.10,rand,'#786c57');
  for(let k=0;k<3;k++){
    const a=k*Math.PI*2/3+rand()*.25,tip=[Math.cos(a)*.8,4.35+rand()*.4,Math.sin(a)*.8];
    branch(parts,[0,3.15,.1],tip,.10,.065,rand,'#796d58');
    const pos=[];
    for(let j=0;j<33;j++){
      const phi=rand()*Math.PI*2,rad=.72+rand()*.95,rise=.3+rand()*.95,drop=.35+rand()*.5,width=.035+rand()*.04;
      const point=(t,s)=>[tip[0]+Math.cos(phi)*rad*t+Math.sin(phi)*width*(1-t)*s,tip[1]+rise*Math.sin(t*Math.PI*.86)-drop*t*t,tip[2]+Math.sin(phi)*rad*t-Math.cos(phi)*width*(1-t)*s];
      for(let i=0;i<6;i++){
        const a=i/6,b=(i+1)/6;pos.push(...point(a,-1),...point(b,-1),...point(b,1),...point(a,-1),...point(b,1),...point(a,1));
      }
    }
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.computeVertexNormals();parts.push(colourise(g,'#71844b',rand,.24,[tip[1]-.4,tip[1]+1]));
  }
  const result=mergeGeometries(parts,false);parts.forEach(p=>p.dispose());return result;
}

/** Place a list of [x, z, scale] using a few geometry variants as instanced meshes. */
export function plantTrees(scene, spots, makers, rand) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.91, side: THREE.DoubleSide });
  const variants = makers.map((mk) => mk(rand));
  const buckets = variants.map(() => []);
  for (const s of spots) buckets[Math.floor(rand() * variants.length)].push(s);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const sc = new THREE.Vector3();
  variants.forEach((geo, v) => {
    const list = buckets[v];
    if (!list.length) {geo.dispose();return;}
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach(([x, z, s, y = 0], k) => {
      q.setFromAxisAngle(up, rand() * Math.PI * 2);
      m4.compose(new THREE.Vector3(x, y, z), q, sc.set(s, s * (0.9 + rand() * 0.2), s));
      mesh.setMatrixAt(k, m4);
    });
    mesh.name = 'Vegetation instance ' + v;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
  });
}

/** Gradient sky dome (also gives the water something blue to reflect). */
export function makeSky(scene) {
  const geo = new THREE.SphereGeometry(40000, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color('#4f86c6') },
      horizon: { value: new THREE.Color('#cfe0ea') },
      bottom: { value: new THREE.Color('#9fb6c4') }
    },
    vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 bottom; varying vec3 vP;
      void main(){ float h = vP.y; vec3 c = h > 0.0 ? mix(horizon, top, pow(min(1.0, h * 2.2), 0.7)) : mix(horizon, bottom, min(1.0, -h * 6.0));
      gl_FragColor = vec4(c, 1.0); }`
  });
  const sky = new THREE.Mesh(geo, mat);
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  scene.add(sky);
  return sky;
}
