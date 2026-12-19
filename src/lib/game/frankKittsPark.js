// Frank Kitts Park, as redeveloped in 1990. Original metre-scale geometry
// traced against the game's 1993 aerial: north lawn & harbour-side seating
// bank (seats face the city), southern raised carpark deck, paved approaches.
// Architectural details and precise elevations are interpretive.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TRACK_WIDTH, pointInPoly, onLand } from './track.js';
import { AERIAL } from './geodata.js';
import { plantTrees, pohutukawaGeometry, cabbageTreeGeometry, streetTreeGeometry } from './nature.js';

const P=(u,v)=>[(v-AERIAL.v0)*AERIAL.metresPerPx,-(u-AERIAL.u0)*AERIAL.metresPerPx];
const DECK=3.2, LAWN=.18, SPLIT=P(2000,1650)[1];
export const PARK_OUTLINE=[[1715,1530],[1800,1508],[2000,1506],[2200,1512],[2285,1560],[2298,1635],[2255,1668],[2120,1683],[1950,1688],[1800,1692],[1742,1676],[1708,1620]].map(p=>P(...p));
const AMP={x:-17,z:-172,inner:10.8,depth:2.0,rows:6,angle:1.23,rise:.50};
const polar=(r,a)=>[AMP.x+Math.cos(a)*r,AMP.z+Math.sin(a)*r];
const rowHeight=i=>LAWN+(i+1)*AMP.rise;

function tile(kind){
  const n=128, data=new Uint8Array(n*n*4);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    let h=Math.imul(x+11,374761393)^Math.imul(y+3,668265263);h=Math.imul(h^(h>>>13),1274126177);h=(h^(h>>>16))>>>0;
    const noise=h%43, broad=6*Math.sin(x*.11)*Math.sin(y*.14);
    const joint=kind==='pavers'&&(x%32<1||y%32<1)?-28:0;
    const base=kind==='grass'?[91,111,65]:kind==='pavers'?[163,155,140]:[172,168,155];
    const i=(y*n+x)*4;for(let j=0;j<3;j++)data[i+j]=Math.max(0,Math.min(255,base[j]+noise-20+broad+joint));data[i+3]=255;
  }
  const t=new THREE.DataTexture(data,n,n,THREE.RGBAFormat);t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=8;t.needsUpdate=true;return t;
}
function clipZ(ring,z,keepNorth){
  const out=[],f=p=>keepNorth?z-p[1]:p[1]-z;
  for(let i=0;i<ring.length;i++){
    const a=ring[i],b=ring[(i+1)%ring.length],fa=f(a),fb=f(b);
    if(fa>=0)out.push(a);
    if((fa>=0)!==(fb>=0)){const t=fa/(fa-fb);out.push([a[0]+(b[0]-a[0])*t,z]);}
  }return out;
}
function shapeGeo(ring,y){
  const g=new THREE.ShapeGeometry(new THREE.Shape(ring.map(([x,z])=>new THREE.Vector2(x,-z))));
  g.rotateX(-Math.PI/2);g.translate(0,y,0);
  const p=g.attributes.position,uv=g.attributes.uv;for(let i=0;i<p.count;i++)uv.setXY(i,p.getX(i)/3,p.getZ(i)/3);
  return g;
}
function batches(name,mats){
  const g=new THREE.Group(),parts=new Map();g.name=name;
  const push=(key,geo)=>{
    const f=geo.index?geo.toNonIndexed():geo;if(f!==geo)geo.dispose();
    if(!parts.has(key))parts.set(key,[]);parts.get(key).push(f);
  };
  const box=(key,x,y,z,w,h,d,ry=0)=>{
    if(Math.min(w,h,d)<=0)return;const geo=new THREE.BoxGeometry(w,h,d);geo.rotateY(ry);geo.translate(x,y,z);push(key,geo);
  };
  const cyl=(key,x,y,z,r,h,top=r,n=16)=>{const geo=new THREE.CylinderGeometry(top,r,h,n);geo.translate(x,y,z);push(key,geo);};
  const beam=(key,a,b,w)=>{
    const A=new THREE.Vector3(...a),B=new THREE.Vector3(...b),v=B.clone().sub(A);
    const geo=new THREE.BoxGeometry(w,v.length(),w);geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),v.normalize()));geo.translate(...A.add(B).multiplyScalar(.5).toArray());push(key,geo);
  };
  function quad(key,a,b,c,d){
    const pos=[...a,...b,...c,...a,...c,...d],g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    // world scale detail for floor, and proper vertical weathering on risers
    const vertical=Math.abs(a[1]-d[1])+Math.abs(a[1]-b[1])>.01;
    const uv=[];for(const p of [a,b,c,a,c,d])uv.push((vertical?p[0]+p[2]:p[0])/3,(vertical?p[1]:p[2])/3);
    g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.computeVertexNormals();push(key,g);
  }
  const finish=()=>{for(const [key,geos] of parts){const m=new THREE.Mesh(mergeGeometries(geos,false),mats[key]);m.castShadow=true;m.receiveShadow=true;m.name=key;g.add(m);geos.forEach(a=>a.dispose());}return g;};
  return {g,push,box,cyl,beam,quad,finish};
}

export function buildFrankKittsPark(scene,T,clearOrNull,rand){
  // The street-clipped outline prevents the raised park from protruding over
  // the old and revised race lines. The garden stays inside the same footprint.
  const ring=clearOrNull(PARK_OUTLINE)??clearOrNull.nudge(PARK_OUTLINE);
  const safe=(x,z)=>pointInPoly(x,z,ring)&&onLand(x,z)&&T.distTo(x,z)>TRACK_WIDTH/2+2.2;
  const safeAll=pts=>pts.every(p=>safe(...p));
  const texGrass=tile('grass'),texPave=tile('pavers'),texStone=tile('concrete');
  const material=(color,map=null)=>new THREE.MeshStandardMaterial({color,map,roughness:.92,side:THREE.DoubleSide});
  const mats={grass:material('#ffffff',texGrass),pavers:material('#ffffff',texPave),concrete:material('#ffffff',texStone),
    coping:material('#d8d1c0'),brick:material('#a08775'),timber:material('#796a50'),iron:material('#465057'),
    blue:material('#53758b'),red:material('#9e4938'),yellow:material('#d6a23c'),white:material('#e9e5d7'),soil:material('#6f5c47'),dark:material('#3c4241')};
  const group=new THREE.Group();group.name='Frank Kitts Park reconstructed 1990';scene.add(group);
  const heights=(x,z)=>z>=SPLIT?DECK:LAWN;
  const seatSlots=[],treeSpots=[],blocked=[];
  const north=clipZ(ring,SPLIT,true),south=clipZ(ring,SPLIT,false);
  // Southern carpark roof and lower northern lawn, not a single raised slab.
  for(const [poly,h,name] of [[north,LAWN,'Frank Kitts Park northern lawn'],[south,DECK,'Frank Kitts Park lawn']]){
    if(poly.length<3)continue;
    const lawn=new THREE.Mesh(shapeGeo(poly,h),mats.grass);lawn.name=name;lawn.receiveShadow=true;group.add(lawn);
  }
  const walls=batches('Frank Kitts Park retaining walls',mats);
  function wallSegment(a,b,h,rail=false){
    const L=Math.hypot(b[0]-a[0],b[1]-a[1]);if(L<.02)return;
    const dx=(b[0]-a[0])/L,dz=(b[1]-a[1])/L;
    // straight grade retaining face; coping is inset so the track clearance holds
    walls.quad('concrete',[a[0],0,a[1]],[b[0],0,b[1]],[b[0],h,b[1]],[a[0],h,a[1]]);
    if(h>.4){
      const x=(a[0]+b[0])/2,z=(a[1]+b[1])/2;
      walls.box('coping',x,h+.05,z,L,.12,.34,Math.atan2(-dz,dx));
      if(rail){
        for(const y of [h+.56,h+1.04])walls.beam('iron',[a[0],y,a[1]],[b[0],y,b[1]],.055);
        for(let d=.6;d<L;d+=2.2)walls.box('iron',a[0]+dx*d,h+.55,a[1]+dz*d,.055,1.1,.055);
      }
    }
  }
  for(const [poly,h] of [[north,LAWN],[south,DECK]])for(let i=0;i<poly.length;i++){
    const a=poly[i],b=poly[(i+1)%poly.length],splitEdge=Math.abs(a[1]-SPLIT)<.01&&Math.abs(b[1]-SPLIT)<.01;
    if(splitEdge&&h===LAWN)continue;
    wallSegment(a,b,h,h===DECK&&!splitEdge&&((a[0]+b[0])/2>0||(a[1]+b[1])/2>-60));
  }
  group.add(walls.finish());

  // The amphitheatre's 6 concentric concrete seat walls, grass treads, two
  // stair aisles, and an elevated rear promenade over the harbour side.
  const amph=batches('Frank Kitts Park amphitheatre seating',mats);
  const fits=new Set(),N=50;
  for(let row=0;row<AMP.rows;row++){
    const r=AMP.inner+row*AMP.depth,h=rowHeight(row),prev=row?rowHeight(row-1):LAWN,r1=r+AMP.depth;
    for(let i=0;i<N;i++){
      const a=-AMP.angle+2*AMP.angle*i/N,b=-AMP.angle+2*AMP.angle*(i+1)/N,mid=(a+b)/2;
      const q=[polar(r,a),polar(r,b),polar(r1,b),polar(r1,a)];
      if(!safeAll(q)||q.some(p=>p[1]>=SPLIT-.4))continue;
      fits.add(row+':'+i);
      const pt=(r,a,y)=>{const p=polar(r,a);return[p[0],y,p[1]];};
      const aisle=Math.abs(mid-.71)<.075||Math.abs(mid+.71)<.075;
      // Front vertical riser, seat cap and (original lawn) grass behind each seat.
      amph.quad('concrete',pt(r,a,prev),pt(r,b,prev),pt(r,b,h),pt(r,a,h));
      amph.quad(aisle?'pavers':'coping',pt(r,a,h),pt(r,b,h),pt(r+.62,b,h),pt(r+.62,a,h));
      amph.quad(aisle?'pavers':'grass',pt(r+.62,a,h),pt(r+.62,b,h),pt(r1,b,h),pt(r1,a,h));
      if(row===AMP.rows-1){
        amph.quad('concrete',pt(r1,a,LAWN),pt(r1,b,LAWN),pt(r1,b,h+.25),pt(r1,a,h+.25));
        amph.quad('coping',pt(r1-.2,a,h+.25),pt(r1-.2,b,h+.25),pt(r1,b,h+.25),pt(r1,a,h+.25));
        amph.beam('iron',pt(r1-.17,a,h+.95),pt(r1-.17,b,h+.95),.065);
        if(i%4===0)amph.beam('iron',pt(r1-.17,a,h+.25),pt(r1-.17,a,h+.95),.065);
      }
      if(i===0||i===N-1){
        const angle=i===0?a:b;
        amph.quad('concrete',pt(r,angle,LAWN),pt(r1,angle,LAWN),pt(r1,angle,h),pt(r,angle,h));
      }
      if(!aisle){
        const arc=r*(b-a);
        for(let f=.5;f<1;f+=.75/arc){
          const angle=a+(b-a)*f,[x,z]=polar(r+.17,angle);
          if(rand()<.70)seatSlots.push([x,h-.48,z,Math.atan2(AMP.x-x,AMP.z-z),true]);
        }
      }
    }
  }
  group.add(amph.finish());
  function seatHeight(x,z){
    const dx=x-AMP.x,dz=z-AMP.z,r=Math.hypot(dx,dz),a=Math.atan2(dz,dx),row=Math.floor((r-AMP.inner)/AMP.depth),i=Math.min(N-1,Math.floor((a+AMP.angle)/(2*AMP.angle)*N));
    return (row>=0&&row<AMP.rows&&i>=0&&i<N&&fits.has(row+':'+i))?rowHeight(row):null;
  }
  const heightAt=(x,z)=>seatHeight(x,z)??heights(x,z);

  // Paving traced from the north-south axial walkway and southern courtyard.
  const paths=batches('Frank Kitts Park walkways',mats);
  function path(a,b,width,height){
    const dx=b[0]-a[0],dz=b[1]-a[1],L=Math.hypot(dx,dz);if(!L)return;
    const nx=-dz/L*width/2,nz=dx/L*width/2;
    for(let d=0;d<L;d+=2){const e=Math.min(L,d+2),at=(p,s)=>[a[0]+dx*p/L+nx*s,a[1]+dz*p/L+nz*s];
      const p=[at(d,-1),at(e,-1),at(e,1),at(d,1)];if(!safeAll(p)||p.some(q=>seatHeight(...q)!==null))continue;
      paths.quad('pavers',...p.map(([x,z])=>[x,height+.025,z]));
    }
  }
  path(P(2001,1537),P(2280,1544),4.3,LAWN);
  path(P(2200,1540),P(2190,1644),3.0,LAWN);
  path(P(2140,1540),P(2148,1628),2.6,LAWN);
  path(P(1735,1558),P(1999,1548),4.4,DECK);
  path(P(1780,1530),P(1780,1678),4.8,DECK);
  path(P(1875,1555),P(1875,1670),3.5,DECK);
  path(P(1975,1535),P(1975,1685),5.2,DECK);
  // stair flight links the northern lawn to the carpark roof.
  const stairX=-34,stairW=4.8,count=10;
  for(let i=0;i<count;i++){
    const z=SPLIT-(i+.5)*.44,h=DECK-(DECK-LAWN)*(i+1)/count;
    const p=[[stairX-stairW/2,z-.22],[stairX+stairW/2,z+.22]];
    if(safeAll(p)){paths.box('concrete',stairX,h/2,z,stairW,h,.46);blocked.push({x:stairX,z,r:stairW/2});}
  }
  for(const x of [stairX-stairW/2,stairX+stairW/2]){
    if(safe(x,SPLIT)&&safe(x,SPLIT-4.5))paths.beam('iron',[x,DECK+.97,SPLIT],[x,LAWN+.97,SPLIT-4.5],.065);
  }
  group.add(paths.finish());

  // Memorial and park furniture: modest 1990s shapes, no recent redevelopment.
  const detail=batches('Frank Kitts Park monuments and furniture',mats);
  function clearProp(x,z,r){
    return safeAll([[x-r,z-r],[x-r,z+r],[x+r,z-r],[x+r,z+r]])&&seatHeight(x,z)===null;
  }
  const [sx,sz]=P(1940,1571);
  if(clearProp(sx,sz,3.5)){
    detail.cyl('pavers',sx,DECK+.08,sz,3.45,.16);detail.cyl('concrete',sx,DECK+.5,sz,1.1,.85,.84,24);
    detail.cyl('coping',sx,DECK+.98,sz,.95,.16,.95,24);
    detail.beam('iron',[sx-.55,DECK+1.06,sz-.4],[sx+.55,DECK+1.75,sz+.35],.09);
    blocked.push({x:sx,z:sz,r:3.5});
  }
  const [mx,mz]=P(1983,1664);
  if(clearProp(mx,mz,1.5)){
    detail.box('concrete',mx,DECK+.35,mz,2.4,.70,2.4);
    detail.cyl('yellow',mx,DECK+4.6,mz,.20,7.8,.10,12);
    detail.beam('yellow',[mx-1.5,DECK+6.1,mz],[mx+1.5,DECK+6.1,mz],.12);
    detail.beam('iron',[mx,DECK+7.5,mz],[mx-1.1,DECK+6.1,mz],.06);
    blocked.push({x:mx,z:mz,r:1.8});
  }
  for(const [u,v,rot] of [[1805,1650,0],[1845,1664,1.57],[1918,1635,0],[1968,1605,0],[2198,1565,0],[2250,1615,0],[2120,1558,1.57]]){
    const [x,z]=P(u,v);if(!clearProp(x,z,1.4))continue;const h=heightAt(x,z);
    const pole=(x0,z0)=>detail.box('iron',x0,h+.23,z0,.16,.46,.22,rot);
    for(const d of [-.78,.78])pole(x+Math.cos(rot)*d,z-Math.sin(rot)*d);
    detail.box('timber',x,h+.5,z,2.15,.10,.53,rot);
    detail.box('timber',x+Math.sin(rot)*.25,h+.91,z+Math.cos(rot)*.25,2.15,.52,.09,rot);
    blocked.push({x,z,r:1.25});
  }
  // Original children's play area on the north lawn (simple timber/metal
  // equipment, rather than the present-day redesigned playground).
  const [px,pz]=P(2190,1625);
  if(clearProp(px,pz,4.5)){
    detail.cyl('soil',px,LAWN+.04,pz,4.4,.08,4.4,28);
    for(const x of [-1.4,1.4])for(const z of [-1.25,1.25])detail.box('timber',px+x,LAWN+1.1,pz+z,.18,2.2,.18);
    detail.box('timber',px,LAWN+1.6,pz,2.8,.19,2.5);
    for(const z of [-1.2,1.2])detail.box('red',px,LAWN+2.65,pz+z,2.8,.22,.21);
    detail.beam('white',[px,LAWN+1.69,pz+1.25],[px,LAWN+.25,pz+3.65],.65);
    for(const x of [-1.1,1.1])detail.beam('iron',[px+x,LAWN+1.6,pz-1.25],[px+x,LAWN+.15,pz-3.0],.08);
    for(let i=0;i<6;i++)detail.beam('iron',[px-1.1,LAWN+.3+i*.22,pz-3+i*.28],[px+1.1,LAWN+.3+i*.22,pz-3+i*.28],.08);
    blocked.push({x:px,z:pz,r:4.6});
  }
  group.add(detail.finish());

  // Approximate tree control points visible in the 1993 aerial, sparse young
  // trees rather than a random forest over the steps and lawns.
  const treeControls=[[2280,1575,.62],[2270,1602,.61],[2252,1645,.65],[2220,1580,.55],[2190,1596,.70],[2166,1640,.62],[2150,1628,.57],[2130,1588,.65],[2100,1575,.61],[2074,1575,.55],[2014,1655,.62],[1970,1658,.60],[1932,1640,.70],[1910,1663,.62],[1900,1615,.58],[1865,1642,.52],[1817,1636,.53]];
  for(const [u,v,scale] of treeControls){
    const [x,z]=P(u,v);
    if(!clearProp(x,z,2.2)||blocked.some(p=>Math.hypot(x-p.x,z-p.z)<p.r+2.2)||treeSpots.some(p=>Math.hypot(x-p[0],z-p[1])<5))continue;
    treeSpots.push([x,z,scale,heightAt(x,z)]);blocked.push({x,z,r:.85});
  }
  const tg=new THREE.Group();tg.name='Frank Kitts Park trees';group.add(tg);
  plantTrees(tg,treeSpots,[pohutukawaGeometry,pohutukawaGeometry,streetTreeGeometry,cabbageTreeGeometry],rand);
  group.userData={seatRows:AMP.rows,seatSlots:seatSlots.length,trees:treeSpots.length,yearFrom:1990};
  return {poly:ring,h:DECK,heightAt,seatSlots,seatHeight,blocked,group};
}
