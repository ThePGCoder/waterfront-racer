// Original reconstructed ground for the historic waterfront. The archival
// photos remain optional reference layers; modern satellite imagery is only
// allowed outside the reconstructed streets and landmark area.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RESEARCHED_ROADS } from './landmarkResearch.js';
import { STREETS } from './geodata.js';
import { SURVEY_STREETS } from './streetSurvey.js';
import { activeBuildings, LANDMARK_KINDS } from './waterfrontLandmarks.js';
import { onLand, TRACK_WIDTH } from './track.js';

const smooth = (a,b,v) => { const t=THREE.MathUtils.clamp((v-a)/(b-a),0,1);return t*t*(3-2*t); };
const rectDistance = (x,z,x0,z0,x1,z1) => Math.hypot(Math.max(x0-x,0,x-x1),Math.max(z0-z,0,z-z1));

/** Model district mask. Take the distance to the sampled course, landmark
 * footprints and the old Chaffers dockyard, rather than a rectangular crop
 * which would cut through the town. No modern roof or car textures near these. */
export function makeSatelliteMask(track,year) {
  const samples=track.samples.filter((_,i)=>i%8===0).map(p=>[p.x,p.z,0]);
  const landmarks=activeBuildings(year).filter(b=>LANDMARK_KINDS[b.name]||b.distant);
  for(const b of landmarks){
    if(b.oct){samples.push(b.oct);continue;}
    const x=b.pts.reduce((s,p)=>s+p[0],0)/b.pts.length,z=b.pts.reduce((s,p)=>s+p[1],0)/b.pts.length;
    samples.push([x,z,Math.max(...b.pts.map(p=>Math.hypot(p[0]-x,p[1]-z)))]);
  }
  // One hard material boundary, with a buffer beyond the roadside models.
  const CLEAN_MARGIN=190;
  return (x,z)=>{
    // Includes the marina and the former wharf-side yards even on the shorter layouts.
    let d=Math.min(rectDistance(x,z,90,90,635,428),rectDistance(x,z,625,268,978,394));
    if(d<=CLEAN_MARGIN)return 0;
    for(const [px,pz,r] of samples){
      const dx=x-px,dz=z-pz,ds=dx*dx+dz*dz;
      if(ds<(d+r)*(d+r))d=Math.max(0,Math.sqrt(ds)-r);
      if(d<=CLEAN_MARGIN)return 0;
    }
    return 1;
  };
}

// Small deterministic, repeatable stone/asphalt grit, without a photograph
// baked in. DataTexture works identically in Node tests and the browser.
export function makeGroundGrain(){
  const n=128,data=new Uint8Array(n*n*4);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    let h=Math.imul(x+5,374761393)^Math.imul(y+11,668265263);
    h=Math.imul(h^(h>>>13),1274126177);h=(h^(h>>>16))>>>0;
    const i=(y*n+x)*4,v=204+(h%52);
    data[i]=data[i+1]=data[i+2]=v;data[i+3]=255;
  }
  const t=new THREE.DataTexture(data,n,n,THREE.RGBAFormat);
  t.colorSpace=THREE.SRGBColorSpace;t.channel=1;t.wrapS=t.wrapT=THREE.RepeatWrapping;
  t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=8;t.needsUpdate=true;
  return t;
}
const CITY=new THREE.Color('#a19d92'),PORT=new THREE.Color('#aaa69a'),ASPHALT=new THREE.Color('#777874');
const GRASS=new THREE.Color('#677e4d'),SCRUB=new THREE.Color('#788459'),BUSH=new THREE.Color('#4c683e');
/** A neutral paved CBD, warmer concrete wharves, and real green hills. */
function groundColour(x,z,e,c){
  const dock=x>50&&z<431&&z>75;
  const port=dock||x>0&&z<25;
  c.copy(port?PORT:CITY);
  // Large-scale mottling, not fake building shadows.
  const patch=Math.sin(x*.017+z*.013)*Math.cos(z*.023-x*.011)*.045+Math.sin(x*.071+z*.037)*.016;
  c.lerp(ASPHALT,Math.max(0,.10+patch*3));
  const green=smooth(12,76,e??0);
  if(green>0)c.lerp(e>135?SCRUB:BUSH,green);
  c.multiplyScalar(1+patch);
  return c;
}

/** Add the texture coordinates and binary satellite mask to a terrain mesh.
 * UV0 is reserved for the historical land masks; UV1 tiles the procedural grit. */
export function prepareGround(geometry,terrain,mask,{park=false}={}){
  const pos=geometry.attributes.position,n=pos.count;
  const color=new Float32Array(n*3),uv1=new Float32Array(n*2);
  const sat=terrain?.imagery?.near;
  const satUV=sat?new Float32Array(n*2):null,weight=sat?new Float32Array(n):null;
  const c=new THREE.Color();
  for(let i=0;i<n;i++){
    const x=pos.getX(i),z=pos.getZ(i);
    if(park)c.copy(GRASS).multiplyScalar(1+.035*Math.sin(x*.22+z*.19));
    else groundColour(x,z,terrain?.elevation(x,z)??0,c);
    color.set(c.toArray(),i*3);uv1.set([x/4,z/4],i*2);
    if(sat){satUV.set(sat.uvOf(x,z),i*2);weight[i]=park?0:mask(x,z);}
  }
  geometry.setAttribute('color',new THREE.BufferAttribute(color,3));
  geometry.setAttribute('uv1',new THREE.BufferAttribute(uv1,2));
  if(sat){geometry.setAttribute('satUV',new THREE.BufferAttribute(satUV,2));geometry.setAttribute('satWeight',new THREE.BufferAttribute(weight,1));}
}

/** Select either ground source in one opaque pass, preserving light, shadows,
 * fog and the historical shoreline alpha test. Mapbox never supplies 3D buildings. */
export function cleanGroundMaterial(grain,satellite,alphaMap=null,{fullSatellite=false}={}){
  const material=new THREE.MeshStandardMaterial({map:grain,vertexColors:true,alphaMap,alphaTest:alphaMap ? .5 : 0,roughness:1});
  if(satellite){
    material.onBeforeCompile=shader=>{
      shader.uniforms.groundSatellite={value:satellite};
      shader.vertexShader=shader.vertexShader.replace('#include <common>',
        '#include <common>\nattribute vec2 satUV; attribute float satWeight; varying vec2 vSatUV; varying float vSatWeight;')
        .replace('#include <begin_vertex>','#include <begin_vertex>\nvSatUV=satUV; vSatWeight=satWeight;');
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>',
        '#include <common>\nuniform sampler2D groundSatellite; varying vec2 vSatUV; varying float vSatWeight;')
        .replace('#include <color_fragment>',`#include <color_fragment>\n${fullSatellite?'':'if(vSatWeight>=0.5) '}diffuseColor.rgb=texture2D(groundSatellite,vSatUV).rgb;`);
    };
    material.customProgramCacheKey=()=> fullSatellite?'waterfront-full-mapbox-v1':'historic-waterfront-satellite-hard-cut-v2';
    material.userData.fullSatellite=fullSatellite;
    material.userData.satelliteTexture=satellite;
  }
  return material;
}

// Reconstructed public-road pavement, footpaths and dashed lane dividers.
// Uses the surveyed quay/Cable street centre lines plus the historic dock
// access streets as approximate background roads (never changes the race).
const ROAD_DEFS=[
  {points:STREETS.jervois,w:25},
  {points:STREETS.cable,w:20},
  {points:[[361,347],[385,325],[400,280],[421,256],[465,248],[515,246],[565,251],[585,260]],w:10},
  {points:[[467,377],[477,350],[462,316],[469,300]],w:9},
  {points:[[552,394],[550,367],[551,336],[566,310],[580,278]],w:10},
  {points:[[641,403],[664,395],[718,395],[775,394],[830,392],[879,381],[934,362],[982,338]],w:12}
];

function ribbonGeometry(points,widthA,widthB,yAt,valid){
  const pos=[],uv=[],norm=[];
  // subdivide long edges, and blend normals through corners.
  const coords=[points[0]];
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],n=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/4);
    for(let j=1;j<=n;j++)coords.push([THREE.MathUtils.lerp(a[0],b[0],j/n),THREE.MathUtils.lerp(a[1],b[1],j/n)]);
  }
  const edges=coords.map((p,i)=>{
    const a=coords[Math.max(0,i-1)],b=coords[Math.min(coords.length-1,i+1)],l=Math.hypot(b[0]-a[0],b[1]-a[1])||1;
    const nx=-(b[1]-a[1])/l,nz=(b[0]-a[0])/l;
    return [[p[0]+nx*widthA,p[1]+nz*widthA],[p[0]+nx*widthB,p[1]+nz*widthB]];
  });
  let length=0;
  for(let i=1;i<edges.length;i++){
    const a=edges[i-1],b=edges[i];const len=Math.hypot(coords[i][0]-coords[i-1][0],coords[i][1]-coords[i-1][1]);
    const corners=[a[0],a[1],b[0],b[1]];
    if(valid(corners,length)){
      for(const [point,u,v] of [[a[0],0,length],[a[1],1,length],[b[0],0,length+len],[a[1],1,length],[b[1],1,length+len],[b[0],0,length+len]]){
        pos.push(point[0],yAt(...point),point[1]);uv.push(point[0]/4,point[1]/4);norm.push(0,1,0);
      }
    }
    length+=len;
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('uv1',new THREE.Float32BufferAttribute(uv,2));
  g.setAttribute('normal',new THREE.Float32BufferAttribute(norm,3));
  return g;
}

export function buildReconstructedStreets(scene,track,groundY,grain){
  const group=new THREE.Group();group.name='Reconstructed street surfaces';scene.add(group);
  const road=new THREE.MeshStandardMaterial({map:grain,color:'#777875',roughness:.97,side:THREE.DoubleSide});
  const foot=new THREE.MeshStandardMaterial({map:grain,color:'#bab5a8',roughness:1,side:THREE.DoubleSide});
  const line=new THREE.MeshStandardMaterial({color:'#d8d4c4',roughness:1,side:THREE.DoubleSide});
  const land=ps=>ps.every(p=>onLand(...p));
  // No decorative sidewalk or markings inside the actual race corridor.
  const clear=ps=>land(ps)&&ps.every(p=>track.distTo(...p)>TRACK_WIDTH/2+1.3);
  const add=(g,m)=>{if(!g.attributes.position.count){g.dispose();return;}const mesh=new THREE.Mesh(g,m);mesh.receiveShadow=true;group.add(mesh);};
  for(const {points,w} of ROAD_DEFS){
    add(ribbonGeometry(points,-w/2,w/2,(x,z)=>groundY(x,z)-.022,land),road);
    for(const s of [-1,1]){
      add(ribbonGeometry(points,s*w/2,s*(w/2+2.5),(x,z)=>groundY(x,z)+.003,clear),foot);
      add(ribbonGeometry(points,s*(w/2-.4),s*(w/2-.25),(x,z)=>groundY(x,z)+.008,clear),line);
    }
    add(ribbonGeometry(points,-.065,.065,(x,z)=>groundY(x,z)+.008,(ps,d)=>clear(ps)&&Math.floor(d/4)%3===0),line);
  }
  return group;
}

// A non-physical survey layer. Unlike pavement, this never hides the
// historic air photo or claims to represent measured road widths.
export function buildStreetGuide(scene,groundY){
  const group=new THREE.Group();group.name='Historical (cyan/amber) and western modern LINZ (green) street references';
  const solid=new THREE.MeshBasicMaterial({color:'#6aebff',side:THREE.DoubleSide,transparent:true,opacity:.92,depthWrite:false,fog:false,toneMapped:false});
  const uncertain=new THREE.MeshBasicMaterial({color:'#ffc16b',side:THREE.DoubleSide,transparent:true,opacity:.94,depthWrite:false,fog:false,toneMapped:false});
  const band=new THREE.MeshBasicMaterial({color:'#57cee8',side:THREE.DoubleSide,transparent:true,opacity:.19,depthWrite:false,fog:false,toneMapped:false});
  const land=ps=>ps.every(p=>onLand(...p));
  const y=(x,z)=>groundY(x,z)+.16;
  const add=(geo,mat,order)=>{
    if(!geo.attributes.position.count){geo.dispose();return;}
    const m=new THREE.Mesh(geo,mat);m.renderOrder=order;group.add(m);
  };
  for(const s of SURVEY_STREETS){
    const approx=s.approx||s.year===1988;
    // Broad reference band is purely a visual aid, not a road boundary.
    add(ribbonGeometry(s.pts,-4,4,y,land),band,4);
    add(ribbonGeometry(s.pts,-.65,.65,(x,z)=>y(x,z)+.025,(ps,d)=>land(ps)&&(!approx||Math.floor(d/7)%2===0)),approx?uncertain:solid,5);
  }
  // The eastern 1988 landmask is not yet georeferenced accurately enough.
  // Render modern reference only on the overlapping western study area;
  // one merged mesh avoids adding hundreds of draw calls.
  const surveyed=new THREE.MeshBasicMaterial({color:'#70f1a0',side:THREE.DoubleSide,transparent:true,opacity:.82,depthWrite:false,fog:false,toneMapped:false});
  const lines=[];
  for(const s of RESEARCHED_ROADS){
    const g=ribbonGeometry(s.pts,-.40,.40,(x,z)=>y(x,z)+.06,(ps,d)=>ps.every(p=>p[0]<375)&&land(ps)&&Math.floor(d/5)%2===0);
    if(g.attributes.position.count)lines.push(g);else g.dispose();
  }
  if(lines.length){add(mergeGeometries(lines,false),surveyed,6);lines.forEach(g=>g.dispose());}else surveyed.dispose();
  if(!group.children.some(m=>m.material===uncertain))uncertain.dispose();
  if(!group.children.some(m=>m.material===solid))solid.dispose();
  if(!group.children.some(m=>m.material===band))band.dispose();
  group.visible=false;scene.add(group);return group;
}

export function buildParkPaths(ring,height,grain){
  const g=new THREE.Group();g.name='Frank Kitts Park walkways';
  const x0=Math.min(...ring.map(p=>p[0])),x1=Math.max(...ring.map(p=>p[0])),z0=Math.min(...ring.map(p=>p[1])),z1=Math.max(...ring.map(p=>p[1]));
  // Paths across the raised lawns within the footprint, never on the track.
  const mat=new THREE.MeshStandardMaterial({map:grain,color:'#c1baaa',roughness:1,side:THREE.DoubleSide});
  const inside=(x,z)=>{let hit=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const a=ring[i],b=ring[j];if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])hit=!hit;
  }return hit;};
  for(const f of [.25,.75]){
    const x=x0+(x1-x0)*f;
    const geo=ribbonGeometry([[x,z0],[x,z1]],-1.4,1.4,()=>height+.022,ps=>ps.every(p=>inside(...p)));
    const mesh=new THREE.Mesh(geo,mat);mesh.receiveShadow=true;g.add(mesh);
  }
  const z=(z0+z1)/2,geo=ribbonGeometry([[x0,z],[x1,z]],-1.7,1.7,()=>height+.022,ps=>ps.every(p=>inside(...p)));
  const mesh=new THREE.Mesh(geo,mat);mesh.receiveShadow=true;g.add(mesh);
  return g;
}
