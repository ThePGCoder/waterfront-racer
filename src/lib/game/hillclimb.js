// Alexandra Road hillclimb experimental scene.
// Existing Waterfront Racer terrain loaders and car model are reused.
// The centreline is a PROVISIONAL guide, not an officially surveyed road or timing course.
import * as THREE from 'three';
import { GEO } from '$lib/game/geodata.js';
import { loadTerrain } from '$lib/game/terrain.js';
import { makeCar, loadCarModels } from '$lib/game/carmodels.js';
import { AudioEngine } from '$lib/game/audio.js';
import { PlayerCar, LIVERIES } from '$lib/game/car.js';

const RAD = Math.PI / 180;
const mLat = 111132;
const mLon = 111320 * Math.cos(GEO.origin.lat * RAD);
const cr = Math.cos(GEO.rot), sr = Math.sin(GEO.rot);
export function gpsToWorld(lon, lat) {
  const a = (lon - GEO.origin.lon) * mLon - GEO.t[0];
  const b = (GEO.origin.lat - lat) * mLat - GEO.t[1];
  return [cr * a + sr * b, -sr * a + cr * b];
}
// These hand-placed waypoints are deliberately approximate. DO NOT treat them as
// surveyed Alexandra Road or official start/finish coordinates.
// Editor permits replacement once the Retrolens mosaic is georeferenced.
// Digitised from the approved mosaic (1500px reference), similarity-aligned
// to the previous approximate GPS endpoints. Not yet georeferenced.
const PHOTO_TRACE = [[1388,591],[1371,585],[1351,593],[1332,605],[1305,611],[1274,610],[1252,613],[1232,630],[1212,641],[1190,638],[1168,620],[1148,606],[1129,604],[1106,617],[1084,622],[1055,619],[1025,616],[1000,608],[977,600],[951,586],[930,579],[910,586],[885,597],[857,601],[835,596],[810,582],[785,577],[760,570],[735,559],[710,549],[685,540],[662,530],[642,515],[623,503],[607,507],[591,514],[576,507],[560,490],[542,476],[520,467],[495,459],[470,450],[445,443],[425,431],[410,411],[391,396],[368,381],[344,365],[320,348],[298,328],[279,306],[256,283],[230,260],[204,241],[174,225]];
const photoStart=PHOTO_TRACE[0],photoEnd=PHOTO_TRACE.at(-1);
const startGps=[174.79015,-41.30540],endGps=[174.79355,-41.29725];
const px=photoEnd[0]-photoStart[0],py=photoEnd[1]-photoStart[1];
const gx=(endGps[0]-startGps[0])*mLon,gy=(startGps[1]-endGps[1])*mLat;
const den=px*px+py*py, a=(gx*px+gy*py)/den,b=(gy*px-gx*py)/den;
export const INITIAL_WAYPOINTS=PHOTO_TRACE.map(([x,y])=>{const u=x-photoStart[0],v=y-photoStart[1];return [startGps[0]+(a*u-b*v)/mLon,startGps[1]-(b*u+a*v)/mLat];});

// Use connected OSM road segments, starting at the southern end, rather than
// stretching the photo trace between guessed coordinates.
async function geographicRoad(){
 const q='[out:json][timeout:25];way["highway"]["name"="Alexandra Road"](-41.325,174.77,-41.29,174.82);out geom;';
 const res=await fetch('https://overpass-api.de/api/interpreter?data='+encodeURIComponent(q),{signal:AbortSignal.timeout(30000)});
 if(!res.ok)throw new Error('Road data unavailable');
 const data=await res.json(), edges=new Map(), pts=new Map();
 const key=p=>p.lon.toFixed(7)+','+p.lat.toFixed(7);
 for(const w of data.elements){for(let i=1;i<(w.geometry?.length||0);i++){const a=w.geometry[i-1],b=w.geometry[i],ka=key(a),kb=key(b);pts.set(ka,[a.lon,a.lat]);pts.set(kb,[b.lon,b.lat]);if(!edges.has(ka))edges.set(ka,new Set());if(!edges.has(kb))edges.set(kb,new Set());edges.get(ka).add(kb);edges.get(kb).add(ka);}}
 const start=[...pts.keys()].sort((a,b)=>pts.get(a)[1]-pts.get(b)[1])[0];
 if(!start)throw new Error('No Alexandra Road data');
 const prev=new Map([[start,null]]), queue=[start];
 for(let i=0;i<queue.length;i++)for(const n of edges.get(queue[i])||[])if(!prev.has(n)){prev.set(n,queue[i]);queue.push(n);}
 let end=queue.sort((a,b)=>pts.get(b)[1]-pts.get(a)[1])[0], route=[];
 while(end!==null){route.push(pts.get(end));end=prev.get(end);}
 route.reverse();if(route.length<10||route.at(-1)[1]-route[0][1]<.006)throw new Error('Incomplete Alexandra Road reference');
 return route;
}

const clamp = (a, lo, hi) => Math.max(lo, Math.min(hi, a));
function seeded(n) { return (Math.sin(n*127.1+13.2)*43758.5453)%1; }
function random(n) { const x=seeded(n);return x<0?x+1:x; }
function sign(scene, position, label) {
  const canvas=document.createElement('canvas'); canvas.width=512;canvas.height=128;
  const ctx=canvas.getContext('2d');ctx.fillStyle='#151b20';ctx.fillRect(0,0,512,128);
  ctx.strokeStyle='#edc761';ctx.lineWidth=7;ctx.strokeRect(3,3,506,122);
  ctx.font='bold 47px Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#fff';ctx.fillText(label,256,66);
  const t=new THREE.CanvasTexture(canvas);t.colorSpace=THREE.SRGBColorSpace;
  const mesh=new THREE.Mesh(new THREE.PlaneGeometry(12,3),new THREE.MeshBasicMaterial({map:t,side:THREE.DoubleSide}));
  mesh.position.copy(position).add(new THREE.Vector3(0,5,0));scene.add(mesh);return mesh;
}
export async function createHillclimb(canvas, onUpdate, opts={}) {
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.65));
  renderer.setClearColor('#a3c5cf');
  renderer.shadowMap.enabled=true;
  const scene=new THREE.Scene(); scene.background=new THREE.Color('#a3c5cf');
  scene.fog=new THREE.Fog('#a3c5cf',12000,35000);
  const camera=new THREE.PerspectiveCamera(65,1,0.5,45000);
  scene.add(new THREE.HemisphereLight('#ffffff','#45583a',2));
  const sun=new THREE.DirectionalLight('#fff1d9',2.2);sun.position.set(-150,380,120);scene.add(sun);
  const terrain=await loadTerrain({mapboxToken:opts.mapboxToken||''});
  const elev=(x,z)=>terrain.elevation(x,z) ?? 65;
  const gps=opts.waypoints||await geographicRoad();
  const world=gps.map(([lon,lat])=>{const [x,z]=gpsToWorld(lon,lat);return new THREE.Vector3(x,0,z);});
  const curve=new THREE.CatmullRomCurve3(world,false,'centripetal');
  const pointCount=520;
  const path=curve.getSpacedPoints(pointCount);
  const rawHeights=path.map(p=>elev(p.x,p.z));
  const heights=rawHeights.map((_,i)=>{
    let sum=0,w=0;
    for(let k=-8;k<=8;k++){const weight=9-Math.abs(k);sum+=rawHeights[clamp(i+k,0,path.length-1)]*weight;w+=weight;}
    return sum/w+0.28;
  });
  function roadHeight(t){const u=clamp(t,0,1)*(path.length-1),i=Math.floor(u);return THREE.MathUtils.lerp(heights[i],heights[Math.min(i+1,heights.length-1)],u-i);}
  path.forEach((p,i)=>p.y=heights[i]);
  const midpoint=path[Math.floor(path.length/2)];
  const bound=750;
  const resolution=300;
  const geom=new THREE.PlaneGeometry(bound*2,bound*2,resolution,resolution);
  geom.rotateX(-Math.PI/2);
  const pos=geom.attributes.position;
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i)+midpoint.x,z=pos.getZ(i)+midpoint.z;
    let y=elev(x,z)-0.3;
    let nearest=Infinity, h=y;
    for(let j=0;j<path.length-1;j++){
      const a=path[j],b=path[j+1],dx=b.x-a.x,dz=b.z-a.z;
      const u=clamp(((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz||1),0,1);
      const d=Math.hypot(x-a.x-u*dx,z-a.z-u*dz);
      if(d<nearest){nearest=d;h=THREE.MathUtils.lerp(a.y,b.y,u);}
    }
    if(nearest<16){const blend=THREE.MathUtils.smoothstep(nearest,9,16);y=THREE.MathUtils.lerp(Math.min(y,h-0.55),y,blend);}
    pos.setXYZ(i,x,y,z);
  }
  geom.computeVertexNormals();
  const terrainMesh=new THREE.Mesh(geom,new THREE.MeshStandardMaterial({color:'#607d45',roughness:1,wireframe:!!opts.wireframe,side:THREE.DoubleSide}));
  scene.add(terrainMesh);
  const imagery=terrain.imagery?.far||terrain.imagery?.near;
  const localImagery=terrain.imagery?.near||imagery;
  const satelliteUV=[];
  for(let i=0;i<pos.count;i++) satelliteUV.push(...(localImagery?.uvOf(pos.getX(i),pos.getZ(i))||[0,0]));
  const satelliteTexture=imagery?new THREE.CanvasTexture(imagery.canvas):null;
  const localTexture=localImagery===imagery?satelliteTexture:new THREE.CanvasTexture(localImagery.canvas);
  if(localTexture){localTexture.colorSpace=THREE.SRGBColorSpace;satelliteTexture.colorSpace=THREE.SRGBColorSpace;geom.setAttribute('uv',new THREE.Float32BufferAttribute(satelliteUV,2));terrainMesh.material.map=localTexture;terrainMesh.material.color.set('#ffffff');}
  // Broad city context using the existing satellite and DEM loader.
  const cityGeo=new THREE.PlaneGeometry(12000,12000,240,240);cityGeo.rotateX(-Math.PI/2);
  const cp=cityGeo.attributes.position,cu=[];
  for(let i=0;i<cp.count;i++){const x=cp.getX(i)+midpoint.x,z=cp.getZ(i)+midpoint.z;cp.setXYZ(i,x,(terrain.farElevation(x,z)??0)-2,z);cu.push(...(imagery?.uvOf(x,z)||[0,0]));}
  const ci=cityGeo.index.array, kept=[];for(let i=0;i<ci.length;i+=3){const ids=[ci[i],ci[i+1],ci[i+2]];if(ids.every(j=>Math.abs(cp.getX(j)-midpoint.x)<bound&&Math.abs(cp.getZ(j)-midpoint.z)<bound))continue;kept.push(...ids);}cityGeo.setIndex(kept);
  cityGeo.setAttribute('uv',new THREE.Float32BufferAttribute(cu,2));cityGeo.computeVertexNormals();
  const city=new THREE.Mesh(cityGeo,new THREE.MeshBasicMaterial({map:satelliteTexture,color:satelliteTexture?'#ffffff':'#667b65'}));scene.add(city);
  const detail=terrain.imagery?.near;
  const detailGeo=cityGeo.clone(),dp=detailGeo.attributes.position,du=[];
  for(let i=0;i<dp.count;i++)du.push(...(detail?.uvOf(dp.getX(i),dp.getZ(i))||[0,0]));
  detailGeo.setAttribute('uv',new THREE.Float32BufferAttribute(du,2));
  const detailMat=new THREE.MeshBasicMaterial({map:localTexture,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
  detailMat.onBeforeCompile=s=>{s.fragmentShader=s.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\n if(vMapUv.x<0.0 || vMapUv.x>1.0 || vMapUv.y<0.0 || vMapUv.y>1.0) discard;');};
  const cityDetail=new THREE.Mesh(detailGeo,detailMat);cityDetail.visible=!!detail;scene.add(cityDetail);
  let historical=null,historicalOn=true,historicalVersion=0;
  if(opts.historicalUrl)setHistorical(opts.historicalUrl);
  function setHistorical(file){
    const version=++historicalVersion;
    if(historical){scene.remove(historical);historical.geometry.dispose();historical.material.map.dispose();historical.material.dispose();historical=null;}
    if(!file)return;
    const url=typeof file==='string'?file:URL.createObjectURL(file);
    new THREE.TextureLoader().load(url,tex=>{
      (typeof file!=='string'&&URL.revokeObjectURL(url));tex.colorSpace=THREE.SRGBColorSpace;
      if(version!==historicalVersion){tex.dispose();return;}
      const g=geom.clone(),p=g.attributes.position,uv=[];
      // Invert the same approximate photo-to-GPS transform used by the traced road.
      for(let i=0;i<p.count;i++){const x=p.getX(i),z=p.getZ(i);const lx=cr*x-sr*z+GEO.t[0],lz=sr*x+cr*z+GEO.t[1];const lon=GEO.origin.lon+lx/mLon,lat=GEO.origin.lat-lz/mLat;const X=(lon-startGps[0])*mLon,Y=(startGps[1]-lat)*mLat;const u=(a*X+b*Y)/(a*a+b*b)+photoStart[0],v=(-b*X+a*Y)/(a*a+b*b)+photoStart[1];uv.push(u/1500,1-v/(1500*tex.image.height/tex.image.width));p.setY(i,p.getY(i)+0.12);}
      g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
      const mat=new THREE.MeshBasicMaterial({map:tex,side:THREE.DoubleSide,transparent:true});
      mat.onBeforeCompile=s=>{s.fragmentShader=s.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\n if(vMapUv.x<0.0 || vMapUv.x>1.0 || vMapUv.y<0.0 || vMapUv.y>1.0) discard;');};
      historical=new THREE.Mesh(g,mat);historical.visible=historicalOn;scene.add(historical);
    },undefined,()=>(typeof file!=='string'&&URL.revokeObjectURL(url)));
  }
  const verts=[],uvs=[],ind=[],halfWidth=4.5;
  for(let i=0;i<path.length;i++){
    const p=path[i],a=path[Math.max(i-1,0)],b=path[Math.min(i+1,path.length-1)];
    const tx=b.x-a.x,tz=b.z-a.z,d=Math.hypot(tx,tz)||1,nx=-tz/d,nz=tx/d;
    for(const s of [-1,1]){
      const x=p.x+nx*halfWidth*s,z=p.z+nz*halfWidth*s;
      verts.push(x,p.y-0.02*halfWidth,z);uvs.push(s===-1?0:1,i/12);
    }
    if(i<path.length-1){const j=i*2;ind.push(j,j+2,j+1,j+1,j+2,j+3);}
  }
  const roadGeo=new THREE.BufferGeometry();
  roadGeo.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));
  roadGeo.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  roadGeo.setIndex(ind);roadGeo.computeVertexNormals();
  const road=new THREE.Mesh(roadGeo,new THREE.MeshStandardMaterial({color:'#43474a',roughness:0.96,side:THREE.DoubleSide}));
  scene.add(road);
  // Markings follow the same interpolated crossfall as the asphalt ribbon.
  const lineVerts=[], lineIndices=[];
  const roadLengthForMarks=curve.getLength();
  function surfaceAt(distance, offset=0) {
    const t=clamp(distance/roadLengthForMarks,0,1);
    const p=curve.getPointAt(t), f=curve.getTangentAt(t).normalize();
    const nx=-f.z,nz=f.x;
    return new THREE.Vector3(p.x+nx*offset,roadHeight(t)-0.02*halfWidth,p.z+nz*offset);
  }
  for(let start=0;start<roadLengthForMarks;start+=9){
    const end=Math.min(start+3,roadLengthForMarks);
    let previous=-1;
    for(let i=0;i<=4;i++){
      const d=start+(end-start)*i/4;
      const a=surfaceAt(d,-0.075),b=surfaceAt(d,0.075);
      a.y+=0.035;b.y+=0.035;
      const j=lineVerts.length/3;
      lineVerts.push(...a.toArray(),...b.toArray());
      if(previous>=0)lineIndices.push(previous,j,previous+1,previous+1,j,j+1);
      previous=j;
    }
  }
  const markingGeo=new THREE.BufferGeometry();
  markingGeo.setAttribute('position',new THREE.Float32BufferAttribute(lineVerts,3));
  markingGeo.setIndex(lineIndices);markingGeo.computeVertexNormals();
  scene.add(new THREE.Mesh(markingGeo,new THREE.MeshStandardMaterial({color:'#eeeeea',roughness:0.9,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})));
  // Preview vegetation only. Retrolens-derived planting comes after image calibration.
  const treeGeo=new THREE.ConeGeometry(2.7,12,7);
  treeGeo.translate(0,6,0);
  const trunks=new THREE.CylinderGeometry(0.42,0.55,2.8,5);trunks.translate(0,1.4,0);
  const treeMat=new THREE.MeshStandardMaterial({color:'#254b2c',roughness:1});
  const trunkMat=new THREE.MeshStandardMaterial({color:'#554331',roughness:1});
  const trees=new THREE.InstancedMesh(treeGeo,treeMat,1800);
  const stems=new THREE.InstancedMesh(trunks,trunkMat,1800);
  const dummy=new THREE.Object3D();let count=0;
  for(let i=0;i<4200&&count<1800;i++){
    const x=midpoint.x+(random(i*6+7)-0.5)*bound*2.0;
    const z=midpoint.z+(random(i*6+9)-0.5)*bound*2.0;
    let d2=Infinity;
    for(let k=0;k<path.length;k+=4){const dx=x-path[k].x,dz=z-path[k].z;d2=Math.min(d2,dx*dx+dz*dz);}
    if(d2<180 || random(i*6+17)<0.53)continue;
    const y=elev(x,z);
    const size=0.6+random(i*6+18)*1.6;
    dummy.position.set(x,y,z);dummy.scale.set(size,size,size);dummy.rotation.set(0,random(i*6+19)*6.28,0);dummy.updateMatrix();trees.setMatrixAt(count,dummy.matrix);
    dummy.scale.set(size,size,size);dummy.updateMatrix();stems.setMatrixAt(count,dummy.matrix);count++;
  }
  trees.count=count;stems.count=count;scene.add(trees,stems);
  trees.visible=opts.trees!==false;stems.visible=opts.trees!==false;
  const start=path[0],finish=path[path.length-1];
  function timingLine(d,color){const a=surfaceAt(d,-4.5),b=surfaceAt(d,4.5);const mesh=new THREE.Mesh(new THREE.BoxGeometry(a.distanceTo(b),0.035,0.32),new THREE.MeshBasicMaterial({color}));mesh.position.copy(a.clone().add(b).multiplyScalar(0.5));mesh.position.y+=0.06;mesh.rotation.y=-Math.atan2(b.z-a.z,b.x-a.x);scene.add(mesh);return mesh;}
  const startLine=timingLine(0,0x39e58a),finishLine=timingLine(roadLengthForMarks,0xff514a);
  const marker1=sign(scene,start,'PROVISIONAL START');
  const marker2=sign(scene,finish,'PROVISIONAL FINISH');
  await loadCarModels();
  const livery=LIVERIES.find(v=>v.model===(opts.model||'m3'))||LIVERIES[0];
  const car=makeCar(livery);
  scene.add(car);
  const tangents=path.map((p,i)=>path[Math.min(i+1,path.length-1)].clone().sub(path[Math.max(i-1,0)]).setY(0).normalize());
  const normals=tangents.map(t=>new THREE.Vector3(-t.z,0,t.x));
  function nearest(x,z,lo=0,hi=path.length-1){let best=lo,d=Infinity;for(let i=lo;i<=hi;i++){const q=(x-path[i].x)**2+(z-path[i].z)**2;if(q<d){d=q;best=i;}}return best;}
  const track={samples:path,tangents,normals,ds:roadLengthForMarks/(path.length-1),nearestGlobal:(x,z)=>nearest(x,z),nearestLocal:(x,z,i,n)=>nearest(x,z,Math.max(0,i-n),Math.min(path.length-1,i+n)),lateral:(x,z,i)=>(x-path[i].x)*normals[i].x+(z-path[i].z)*normals[i].z};
  const player=new PlayerCar(track,livery.model||'m3');
  let audio=null;
  function startAudio(){try{if(!audio)audio=new AudioEngine(livery.model||'m3',[]);audio.resume();}catch(e){console.warn('Hillclimb audio',e);}}
  function place(){const p=surfaceAt(2,2.15),t=tangents[0];player.place(p.x,p.z,Math.atan2(t.x,t.z));player.speed=0;player.dist=0;}
  place();
  let distance=2,speed=0,steer=0,finished=false,elapsed=0,run=false;
  let free=false,camYaw=0,zoom=1,pitch=0.45,drag=null;
  function wheel(e){e.preventDefault();zoom=clamp(zoom*Math.exp(e.deltaY*0.002),0.2,180);}
  function pointerDown(e){drag=[e.clientX,e.clientY];canvas.setPointerCapture(e.pointerId);}
  function pointerMove(e){if(!drag)return;camYaw-=(e.clientX-drag[0])*0.008;pitch=clamp(pitch+(e.clientY-drag[1])*0.006,0.12,1.5);drag=[e.clientX,e.clientY];}
  function pointerUp(){drag=null;}
  canvas.addEventListener('wheel',wheel,{passive:false});canvas.addEventListener('pointerdown',pointerDown);canvas.addEventListener('pointermove',pointerMove);canvas.addEventListener('pointerup',pointerUp);canvas.addEventListener('pointercancel',pointerUp);
  const keys=new Set();
  function down(e){startAudio();const k=e.key.toLowerCase();if(['arrowup','arrowdown','arrowleft','arrowright',' '].includes(k))e.preventDefault();keys.add(k);if(k==='c')free=!free;if(k==='r')reset();}
  function up(e){keys.delete(e.key.toLowerCase());}
  function blur(){keys.clear();audio?.ac?.suspend();}
  window.addEventListener('keydown',down);window.addEventListener('keyup',up);window.addEventListener('blur',blur);
  function reset(){place();distance=2;speed=0;elapsed=0;run=false;finished=false;onUpdate?.({speed:0,elapsed:0,progress:0,finished:false});}
  const roadLength=curve.getLength();
  let frame=0,last=performance.now(),raf=0,disposed=false;
  function animate(now){
    if(disposed)return;
    const dt=clamp((now-last)/1000,0,0.05);last=now;
    const accel=keys.has('w')||keys.has('arrowup');
    const brake=keys.has('s')||keys.has('arrowdown');
    const input={throttle:!finished&&accel?1:0,brake:finished||brake?1:0,steer:Number(keys.has('d')||keys.has('arrowright'))-Number(keys.has('a')||keys.has('arrowleft')),handbrake:keys.has(' ')};
    const steps=Math.max(1,Math.ceil(dt/(1/120)));
    for(let i=0;i<steps;i++)player.update(dt/steps,input);
    speed=Math.abs(player.speed);
    const i=player.idx, p0=path[i], t0=tangents[i];
    distance=clamp(i*track.ds+(player.x-p0.x)*t0.x+(player.z-p0.z)*t0.z,0,roadLength);
    if(!finished){if(speed>0.5)run=true;if(run)elapsed+=dt;if(player.idx>=path.length-2&&run)finished=true;}
    const tangent=new THREE.Vector3(Math.sin(player.h),0,Math.cos(player.h));
    const grade=(roadHeight(Math.min(1,(distance+2)/roadLength))-roadHeight(Math.max(0,(distance-2)/roadLength)))/4;
    const forward=tangent.clone().setY(grade*tangent.dot(tangents[player.idx])).normalize();
    const right=new THREE.Vector3(forward.z,0,-forward.x).normalize();
    const normal=new THREE.Vector3().crossVectors(forward,right).normalize();
    const desired=new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right,normal,forward));
    const y=roadHeight(distance/roadLength)-0.02*4.5+0.025;
    car.position.set(player.x,frame===0?y:THREE.MathUtils.lerp(car.position.y,y,1-Math.exp(-dt*18)),player.z);
    if(frame===0)car.quaternion.copy(desired);else car.quaternion.slerp(desired,1-Math.exp(-dt*12));
    audio?.update(dt,{player:{speed:player.speed,throttle:player.throttle,boost:player.boost,slip:player.slip,scraping:player.scraping,hit:player.lastHit},ais:[],listener:{x:player.x,z:player.z,h:player.h}});
    // Chase camera follows actual player heading.
    const angle=(free?0:Math.atan2(tangent.x,tangent.z)+Math.PI)+camYaw;
    const radius=Math.min(18000,(free?100:18)*zoom);
    const target=car.position.clone().add(new THREE.Vector3(Math.sin(angle)*Math.cos(pitch)*radius,Math.sin(pitch)*radius+2,Math.cos(angle)*Math.cos(pitch)*radius));
    camera.position.lerp(target,Math.min(1,dt*5));
    camera.lookAt(car.position.x,car.position.y+1.4,car.position.z);
    renderer.render(scene,camera);
    if(++frame%8===0)onUpdate?.({speed:Math.round(speed*3.6),elapsed,progress:distance/roadLength*100,finished,length:Math.round(roadLength),source:terrain.status.source,satellite:terrain.status.satellite,trees:count});
    raf=requestAnimationFrame(animate);
  }
  function resize(){const w=canvas.clientWidth||800,h=canvas.clientHeight||600;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}
  const observer=new ResizeObserver(resize);observer.observe(canvas);resize();
  raf=requestAnimationFrame(animate);
  let satelliteOn=true;
  return {
    reset,
    setHistorical,
    setLandscape(v){city.visible=v;cityDetail.visible=v&&!!detail&&satelliteOn;},
    setSatellite(v){satelliteOn=v;cityDetail.visible=v&&city.visible&&!!detail;for(const mesh of [city,terrainMesh]){mesh.material.map=v?(mesh===terrainMesh?localTexture:satelliteTexture):null;mesh.material.color.set(v&&satelliteTexture?'#ffffff':'#667b65');mesh.material.needsUpdate=true;}},
    setHistoricalVisible(v){historicalOn=v;if(historical)historical.visible=v;},
    setRoad(v){road.visible=v;},
    setTrees(v){trees.visible=v;stems.visible=v;},
    setWireframe(v){terrainMesh.material.wireframe=v;terrainMesh.material.needsUpdate=true;},
    setMarkers(v){marker1.visible=v;marker2.visible=v;startLine.visible=v;finishLine.visible=v;},
    dispose(){canvas.removeEventListener('wheel',wheel);canvas.removeEventListener('pointerdown',pointerDown);canvas.removeEventListener('pointermove',pointerMove);canvas.removeEventListener('pointerup',pointerUp);canvas.removeEventListener('pointercancel',pointerUp);audio?.close();disposed=true;cancelAnimationFrame(raf);observer.disconnect();window.removeEventListener('keydown',down);window.removeEventListener('keyup',up);window.removeEventListener('blur',blur);renderer.dispose();satelliteTexture?.dispose();if(localTexture!==satelliteTexture)localTexture?.dispose();cityGeo.dispose();detailGeo.dispose();for(const obj of [geom,roadGeo,markingGeo,treeGeo,trunks])obj.dispose();scene.traverse(o=>{if(o.isMesh){if(Array.isArray(o.material))o.material.forEach(m=>m.dispose());else o.material?.dispose?.();}});}
  };
}
