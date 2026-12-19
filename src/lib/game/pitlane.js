// Period temporary pit lanes. The revised race used the other carriageway of
// Jervois Quay; earlier layouts need city-side bays alongside the two-way
// race corridor. Exact bay lengths and individual stalls are gameplay fits.
import * as THREE from 'three';
import { TRACK_WIDTH as W } from './track.js';

export const PIT_SPEED=60/3.6;
export const PIT_OUTER=13.4;
const WALL=W/2+.5, TAPER=24;
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const wrap=(d,L)=>((d%L)+L)%L;
export function pitLayout(T){
  const [entry,exit,side]=({original:[102,250,1],grandprix:[176,324,1],revised:[-60,142,-1]})[T.key]??[102,250,1];
  const length=exit-entry, first=TAPER+13,last=length-TAPER-13;
  // Six separate team stalls: player has a dedicated bay.
  const bays=Array.from({length:6},(_,i)=>first+i*(last-first)/5);
  const center=bays[2];
  return {entry,exit,length,side,bays,center,d0:entry+center-5,d1:entry+center+5,lat0:9.0,lat1:12.1,offset:10.6};
}
export function pitS(B,T,d){return wrap(d-B.entry,T.length);}
export function pitInside(B,T,d){return pitS(B,T,d)<B.length;}
export function pitOpen(B,T,d){const s=pitS(B,T,d);return s<B.length&&(s<TAPER||s>B.length-TAPER);}
export function pitWidth(B,T,d){const s=pitS(B,T,d);if(s>B.length)return WALL;return WALL+(PIT_OUTER-WALL)*clamp(Math.min(s,B.length-s)/TAPER,0,1);}
export function pitReserved(B,T,x,z,pad=0){
  // Along a parallel carriageway the nearest centreline can be the other
  // direction. Pit-specific samples keep the reserved area unambiguous.
  if(!B.reserveSamples)B.reserveSamples=Array.from({length:Math.ceil(B.length/3)+1},(_,i)=>T.pointAt(B.entry+Math.min(i*3,B.length),B.side*(WALL+PIT_OUTER)/2));
  for(const p of B.reserveSamples)if(Math.hypot(x-p.x,z-p.z)<(PIT_OUTER-WALL)/2+1.7+pad)return true;
  return false;
}
export function pitPosition(B,T,d,lat){
  const s=pitS(B,T,d),l=lat*B.side;
  return {s,l,inLane:s<B.length&&l>W/2+.15,inBox:s>=B.center-5&&s<=B.center+5&&l>=B.lat0&&l<=B.lat1};
}
// Player wall collision bounds follow the outer lane during its open tapers;
// the pit divider has independent limits so a car cannot drive through it.
export function pitBounds(B,T,d,lat,wasInPit,halfWidth=.95){
  const s=pitS(B,T,d),side=B.side,normal=W/2+.4-halfWidth;
  if(s>B.length)return {min:-normal,max:normal,inPit:false};
  const l=lat*side,open=pitOpen(B,T,d);
  const out=pitWidth(B,T,d)-halfWidth;
  const inPit=(open?l>normal+.2:wasInPit)||(!open&&l>WALL+halfWidth);
  const lo=!open&&inPit?WALL+.6+halfWidth:-normal;
  const hi=open||inPit?out:normal;
  return side===1?{min:lo,max:hi,inPit}:{min:-hi,max:-lo,inPit};
}
export function pitServicePlan({fuel,tyres,damage,remainingDistance,trackLength,perLap,mode='all'}){
  const target=Math.min(100,Math.max(fuel,remainingDistance/trackLength*perLap*1.16+5));
  const fuelTo=mode==='tyres'?fuel:target;
  const change=mode==='tyres'||(mode==='all'&&tyres.some(t=>t<.985));
  const repair=mode==='all'&&damage>.05;
  const fuelTime=(fuelTo-fuel)/8, tyreTime=change?7.2:0, repairTime=repair?4+10*damage:0;
  const total=1.25+fuelTime+tyreTime+repairTime+1.15;
  return {t:0,total,fuelFrom:fuel,fuelTo,fuelTime,tyres:change,tyreTime,repair,repairTime,tyresFrom:[...tyres],changed:0,stage:'POSITIONING'};
}
export function advancePitService(S,dt){
  S.t=Math.min(S.total,S.t+dt);
  const elapsed=S.t-1.25,tyreElapsed=elapsed-S.fuelTime,repairElapsed=tyreElapsed-S.tyreTime;
  const fuel=S.fuelFrom+(S.fuelTo-S.fuelFrom)*clamp(elapsed/Math.max(.001,S.fuelTime),0,1);
  S.changed=S.tyres?clamp(Math.floor(tyreElapsed/1.8),0,4):0;
  S.stage=elapsed<0?'POSITIONING':elapsed<S.fuelTime?'REFUELLING':tyreElapsed<S.tyreTime?'CHANGING TYRES':repairElapsed<S.repairTime?'REPAIRING':'READY TO GO';
  return {fuel,tyres:S.tyresFrom.map((v,i)=>i<S.changed?1:v),done:S.t>=S.total};
}
function strip(T,B,a,b,left,right,height,mat){
  const pos=[],n=Math.max(1,Math.ceil((b-a)/1.5)),p=(s,l)=>{const v=T.pointAt(B.entry+s,B.side*(typeof l==='function'?l(s):l));return [v.x,height,v.z];};
  for(let i=0;i<n;i++){const s=a+(b-a)*i/n,t=a+(b-a)*(i+1)/n,A=p(s,left),C=p(t,left),D=p(t,right),E=p(s,right);pos.push(...A,...E,...C,...E,...D,...C);}
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geo.computeVertexNormals();const m=new THREE.Mesh(geo,mat);m.receiveShadow=true;return m;
}
function box(group,mat,x,y,z,w,h,l){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,l),mat);m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;group.add(m);return m;}
function tyre(mat){const m=new THREE.Mesh(new THREE.TorusGeometry(.31,.11,7,14),mat);m.rotation.y=Math.PI/2;return m;}
function sign(text,bg='#f4d55b'){
  const c=document.createElement('canvas');c.width=512;c.height=128;const g=c.getContext('2d');g.fillStyle=bg;g.fillRect(0,0,512,128);g.fillStyle='#1b2024';g.font='bold 65px sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(text,256,64);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return new THREE.MeshBasicMaterial({map:t,side:THREE.DoubleSide});
}
export function buildPitLane(scene,T,B=pitLayout(T)){
  const g=new THREE.Group();g.name='Temporary Jervois Quay pit lane';scene.add(g);
  const road=new THREE.MeshStandardMaterial({color:'#535451',roughness:.98,side:THREE.DoubleSide});
  const paint=new THREE.MeshBasicMaterial({color:'#ebdfb7',side:THREE.DoubleSide});
  const yellow=new THREE.MeshBasicMaterial({color:'#f7cb39',side:THREE.DoubleSide});
  const concrete=new THREE.MeshStandardMaterial({color:'#b1aea1',roughness:.95});
  const steel=new THREE.MeshStandardMaterial({color:'#555b5a',metalness:.55,roughness:.6});
  const rubber=new THREE.MeshStandardMaterial({color:'#181919',roughness:1});
  const red=new THREE.MeshStandardMaterial({color:'#b23b29',roughness:.75});
  const outer=s=>pitWidth(B,T,B.entry+s);
  g.add(strip(T,B,0,B.length,W/2-.15,outer,.055,road));
  g.add(strip(T,B,0,B.length,s=>outer(s)-.14,outer,.074,paint));
  for(let s=3;s<B.length-3;s+=3){
    const k=outer(s);
    if(k>WALL+1) {
      const p=T.pointAt(B.entry+s,B.side*(k+.1));
      const wall=box(g,concrete,p.x,.44,p.z,.42,.88,2.9);wall.rotation.y=T.headingAt(B.entry+s);
    }
  }
  const signs=[['PIT IN · 60',8,outer(8)-.3],['PIT EXIT',B.length-8,outer(B.length-8)-.3]];
  for(const [label,s,l] of signs){const p=T.pointAt(B.entry+s,B.side*l);const m=new THREE.Mesh(new THREE.PlaneGeometry(3.4,.85),sign(label));m.position.set(p.x,2.1,p.z);m.rotation.y=T.headingAt(B.entry+s)+Math.PI;g.add(m);box(g,steel,p.x,1,p.z,.09,2,.09);}
  B.bays.forEach((s,i)=>{
    const mat=i===2?yellow:paint;
    for(const l of [B.lat0,B.lat1])g.add(strip(T,B,s-4.6,s+4.6,l-.08,l+.08,.079,mat));
    for(const z of [s-4.6,s+4.6])g.add(strip(T,B,z-.08,z+.08,B.lat0,B.lat1,.079,mat));
    const p=T.pointAt(B.entry+s,B.side*(PIT_OUTER-.38));
    const kit=new THREE.Group();kit.name=i===2?'Player pit equipment':'Team pit equipment '+(i+1);kit.position.set(p.x,0,p.z);kit.rotation.y=T.headingAt(B.entry+s);g.add(kit);
    box(kit,red,0,.55,2.5,.58,1.1,.85);box(kit,steel,0,1.15,2.5,.64,.1,.9);
    for(let j=0;j<3;j++){const wheel=tyre(rubber);wheel.rotation.set(Math.PI/2,0,0);wheel.position.set(0,.13+j*.24,-2);kit.add(wheel);}
    box(kit,steel,0,.86,-3.7,.52,1.72,.55);box(kit,red,0,1.75,-3.7,.65,.18,.65);
    // small team identification board behind the service box
    const board=new THREE.Mesh(new THREE.PlaneGeometry(1.6,.54),sign(i===2?'YOUR PIT':'TEAM '+(i+1),i===2?'#f4d55b':'#ece6d9'));
    board.position.set(0,2.65,0);board.rotation.y=B.side===1?-Math.PI/2:Math.PI/2;kit.add(board);
    box(kit,steel,0,1.5,0,.08,3,.08);
  });
  g.userData={bays:B.bays.length,side:B.side,entry:B.entry,exit:B.exit};
  return g;
}
// Original low-poly uniformed pit crew, tools and spare wheels. Animated
// during service, separate from the trackside spectator cells.
export function makePitCrew(scene){
  const group=new THREE.Group();group.name='Player pit crew';group.visible=false;scene.add(group);
  const suits=['#d6d5ca','#284770','#c44636','#d6d5ca','#284770'];
  const dark=new THREE.MeshStandardMaterial({color:'#303437',roughness:.9}),skin=new THREE.MeshStandardMaterial({color:'#c9a484',roughness:.85}),helmet=new THREE.MeshStandardMaterial({color:'#e3e3da',roughness:.6});
  const crew=suits.map((c,i)=>{
    const m=new THREE.Group();group.add(m);const suit=new THREE.MeshStandardMaterial({color:c,roughness:.92});
    box(m,suit,0,1.04,0,.42,.62,.27);for(const x of [-.115,.115]){box(m,suit,x,.43,0,.15,.78,.17);box(m,dark,x,.08,.045,.17,.16,.28);box(m,suit,x*2.15,1.0,.11,.13,.53,.14);}
    const head=new THREE.Mesh(new THREE.SphereGeometry(.125,10,7),skin);head.position.y=1.48;m.add(head);
    const cap=new THREE.Mesh(new THREE.SphereGeometry(.133,10,6,0,Math.PI*2,0,Math.PI*.55),helmet);cap.position.y=1.52;m.add(cap);
    const tool=i<4?tyre(dark):box(m,dark,.3,.88,.28,.12,.13,.45);if(i<4){tool.position.set(.3,.48,.18);m.add(tool);}
    return m;
  });
  return {group,update(P,S){group.visible=!!S;if(!S)return;group.position.set(P.x,0,P.z);group.rotation.y=P.h;
    for(let i=0;i<5;i++){
      const m=crew[i],isFuel=i===4,active=isFuel?S.stage==='REFUELLING':S.stage==='CHANGING TYRES'&&Math.min(3,S.changed)===i;
      const sign=i%2?-1:1,z=isFuel?-1.65:i<2?1.45:-1.4;
      m.position.set(sign*(active?1.28:2.1),0,z+(active?0:.22));m.rotation.y=sign>0?-Math.PI/2:Math.PI/2;
      m.scale.y=active&&!isFuel?.72:1;m.rotation.z=active?sign*.13:0;
      m.visible=isFuel?S.fuelTime>.01:S.tyres;
    }
  }};
}
