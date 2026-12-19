// Race-day crowds. Contemporary 1992 event listing identifies a paid
// "gold" pit-straight grandstand. Its exact surveyed footprint is unknown:
// build modular temporary stands ONLY in verified open-air trackside spaces.
import * as THREE from 'three';
import { TRACK_WIDTH as W, pointInPoly } from './track.js';
import { activeBuildings } from './waterfrontLandmarks.js';
import { pitReserved } from './pitlane.js';
import { addSpectators } from './spectators.js';

const MAX=9000;
const ROWS=7,RUN=12,DEPTH=.86,RISE=.48;

export function buildCrowd(scene,T,year,rand,{onLand,fkDeck,avoid=[],pit}){
  const spots=[],cells=new Map(),footprints=activeBuildings(year);
  const inBuilding=(x,z)=>footprints.some(b=>b.pts?pointInPoly(x,z,b.pts):Math.hypot(x-b.oct[0],z-b.oct[1])<b.oct[2]+.6)||avoid.some(a=>a.special&&Math.hypot(x-a.x,z-a.z)<a.r);
  const onDeck=(x,z)=>fkDeck&&pointInPoly(x,z,fkDeck.poly);
  const parkHeight=(x,z)=>onDeck(x,z)?(fkDeck.heightAt?.(x,z)??fkDeck.h):0;
  const parkClear=(x,z)=>!onDeck(x,z)||(fkDeck.seatHeight?.(x,z)==null&&!(fkDeck.blocked??[]).some(p=>Math.hypot(x-p.x,z-p.z)<p.r));
  const reserved=(x,z,p=0)=>pit&&pitReserved(pit,T,x,z,p);
  const worldClear=(x,z)=>onLand(x,z)&&T.distTo(x,z)>W/2+1.6&&!inBuilding(x,z)&&!reserved(x,z,.35);
  function add(s,min=.43){
    const [x,y,z]=s,ix=Math.floor(x/.8),iz=Math.floor(z/.8);
    for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)for(const p of cells.get((ix+a)+','+(iz+b))??[])if(Math.abs(y-p[1])<.7&&Math.hypot(x-p[0],z-p[2])<min)return false;
    if(spots.length>=MAX)return false;
    const key=ix+','+iz;if(!cells.has(key))cells.set(key,[]);cells.get(key).push(s);spots.push(s);return true;
  }
  // A whole module must fit, including its back row, rails and aisles. Check
  // every metre of the footprint and a margin, not just chair centres.
  const modules=[];
  const standClear=(x,z)=>worldClear(x,z)&&!onDeck(x,z)&&!reserved(x,z,1);
  const findModule=(d,side,offset)=>{
    const geo=[];
    for(let along=-1;along<=RUN+1;along+=1)for(let lat=offset-.8;lat<=offset+ROWS*DEPTH+1;lat+=.75){
      const p=T.pointAt(d+along,side*lat);
      if(!standClear(p.x,p.z)||Math.abs(T.curvature[T.sampleAt(d+along)])>.012)return null;
      geo.push(p);
    }
    const p=T.pointAt(d+RUN/2,side*(offset+ROWS*DEPTH/2));
    if(modules.some(m=>Math.hypot(p.x-m.x,p.z-m.z)<RUN+2))return null;
    return {d,side,off:offset,x:p.x,z:p.z};
  };
  // Focus on the documented pit-straight area. On layouts where the pit
  // occupies the verge, the stand can be set behind it in an open parcel.
  const target=pit?pit.entry+pit.center:60;
  const candidates=[];
  for(let delta=-180;delta<=210;delta+=RUN+1)for(const side of [-1,1])for(const off of [W/2+3.2, W/2+10.7]){
    const d=target+delta;
    candidates.push({d,side,off,rank:Math.abs(delta)+(off>12?35:0)});
  }
  candidates.sort((a,b)=>a.rank-b.rank);
  for(const c of candidates){if(modules.length>=6)break;const m=findModule(c.d,c.side,c.off);if(m)modules.push(m);}
  const grandstand=new THREE.Group();grandstand.name='Open-air pit straight grandstand';grandstand.userData={modules:modules.length,rows:ROWS,approximate:true};scene.add(grandstand);
  const mats={body:new THREE.MeshStandardMaterial({color:'#9fa3a1',roughness:.85}),seat:new THREE.MeshStandardMaterial({color:'#32648b',roughness:.8}),steel:new THREE.MeshStandardMaterial({color:'#535b60',metalness:.4,roughness:.72})};
  const stepGeo=new THREE.BoxGeometry(1,1,1),box=new THREE.Matrix4(),q=new THREE.Quaternion(),up=new THREE.Vector3(0,1,0);
  const transforms={body:[],seat:[],steel:[]};
  const addBox=(kind,d,lat,y,w,h,len)=>{
    const p=T.pointAt(d,lat);transforms[kind].push([p.x,y,p.z,T.headingAt(d),w,h,len]);
  };
  for(const m of modules){
    for(let j=0;j<6;j++){
      const d=m.d+j*2+1;
      for(let row=0;row<ROWS;row++){
        const lat=m.side*(m.off+(row+.5)*DEPTH),h=(row+1)*RISE;
        addBox('body',d,lat,h/2,DEPTH+.02,h,2.02);
        addBox('seat',d,lat+m.side*.12,h+.28,.40,.10,1.88);
        addBox('steel',d,lat+m.side*.12,h+.12,.12,.25,1.72);
        // aisle at end of the temporary stand, scattered empty seats.
        for(let a=-.67;a<.8;a+=.66+rand()*.22){
          if(rand()<.18)continue;
          const pp=T.pointAt(d+a,lat+m.side*.10);
          const p=T.pointAt(d+a);
          add([pp.x,h-.2,pp.z,Math.atan2(p.x-pp.x,p.z-pp.z)+(rand()-.5)*.24,true,rand()<.09?'child':null],.42);
        }
      }
      const back=m.side*(m.off+ROWS*DEPTH);
      addBox('steel',d,back,ROWS*RISE+.52,.08,1.02,2);
    }
  }
  for(const [kind,arr] of Object.entries(transforms)){
    if(!arr.length)continue;const mesh=new THREE.InstancedMesh(stepGeo,mats[kind],arr.length);mesh.name='Grandstand '+kind;
    arr.forEach(([x,y,z,yaw,w,h,l],i)=>mesh.setMatrixAt(i,box.compose(new THREE.Vector3(x,y,z),q.setFromAxisAngle(up,yaw),new THREE.Vector3(w,h,l))));
    mesh.castShadow=mesh.receiveShadow=true;grandstand.add(mesh);
  }
  const inStand=(x,z)=>modules.some(m=>{
    const i=T.nearestLocal(x,z,T.sampleAt(m.d+RUN/2),18),d=i*T.ds,delta=((d-m.d+T.length)%T.length);
    const l=T.lateral(x,z,i)*m.side;
    return delta<RUN+1&&l>=m.off-.7&&l<=m.off+ROWS*DEPTH+.8;
  });
  const nearCorner=d=>T.corners.some(c=>Math.abs(c.sample*T.ds-d)<55);
  // Variable gaps, clusters and families with smaller children. A spatial hash
  // rejects overlaps even where parallel parts of the circuit pass each other.
  const groundPerson=(d,side,row,child=false)=>{
    const i=T.sampleAt(d),p=T.pointAt(d),lat=side*(W/2+2.2+row*.83+(rand()-.5)*.63);
    const v=T.pointAt(d+(rand()-.5)*.65,lat),{x,z}=v;
    if(!worldClear(x,z)||inStand(x,z)||!parkClear(x,z))return false;
    const y=parkHeight(x,z),yaw=Math.atan2(p.x-x,p.z-z)+(rand()-.5)*1.15;
    return add([x,y,z,yaw,false,child?'child':null],child?.37:.47);
  };
  for(const side of [-1,1]){
    for(let d=0;d<T.length;){
      const close=d<175||d>T.length-100||nearCorner(d),density=close?.94:.69;
      const cluster=.5+rand()*6.8;
      if(rand()<density){
        const rows=close?4:3+(rand()<.45?1:0);
        for(let q=0;q<cluster;q+=.47+rand()*.72){
          for(let row=0;row<rows;row++){
            if(rand()>(row===0?.94:row===1?.85:row===2?.70:.53))continue;
            const ok=groundPerson(Math.min(T.length-.1,d+q),side,row);
            if(ok&&rand()<.16)groundPerson(Math.min(T.length-.1,d+q+.48),side,row,true);
          }
        }
      }
      d+=cluster+.22+rand()*(close?2.5:5.5);
    }
  }
  if(fkDeck){
    const ring=fkDeck.poly;
    for(let k=0;k<ring.length;k++){
      const [x0,z0]=ring[k],[x1,z1]=ring[(k+1)%ring.length],L=Math.hypot(x1-x0,z1-z0);
      for(let d=0;d<L;d+=.45+rand()*1.05)for(const inset of [1,1.9,3.2]){
        if(rand()>(inset>3?.43:.82))continue;
        const ex=x0+(x1-x0)*d/L,ez=z0+(z1-z0)*d/L;
        let nx=-(z1-z0)/L,nz=(x1-x0)/L;
        if(!pointInPoly(ex+nx*2,ez+nz*2,ring)){nx=-nx;nz=-nz;}
        const x=ex+nx*(inset+rand()*.2),z=ez+nz*(inset+rand()*.2);
        if(!onDeck(x,z)||!worldClear(x,z)||!parkClear(x,z)||T.distTo(x,z)>45)continue;
        const p=T.samples[T.nearestGlobal(x,z)];
        add([x,parkHeight(x,z),z,Math.atan2(p.x-x,p.z-z)+(rand()-.5)*.8,false,rand()<.13?'child':null]);
      }
    }
    for(const s of fkDeck.seatSlots??[]){if(worldClear(s[0],s[2]))add([...s,rand()<.12?'child':null],.39);}
  }
  return addSpectators(scene,spots,rand);
}
