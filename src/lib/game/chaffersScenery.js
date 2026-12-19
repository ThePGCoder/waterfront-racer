// Original, low-poly port equipment and staged Te Papa construction.
// Period-style props, not exact inventories; all land props use the shared
// building and circuit clearance checks when placed.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { kit } from './waterfrontLandmarks.js';

export function freightContainer(color='red'){
  const k=kit('Chaffers freight container'),{box}=k;
  box(color,0,1.30,0,6.06,2.6,2.44);
  for(let x=-2.85;x<2.9;x+=.28)for(const z of [-1.23,1.23])box('dark',x,1.30,z,.045,2.30,.055);
  for(const x of [-3.04,3.04]){
    box('iron',x,1.30,0,.08,2.6,.09);
    for(const z of [-.80,.80])box('iron',x,1.30,z,.09,2.38,.065);
  }
  for(const z of [-1.22,1.22])for(const y of [.12,2.48])box(color,0,y,z,6.12,.18,.12);
  return k.finish();
}
export function forklift(){
  const k=kit('Chaffers dock forklift'),{box,cylinder}=k;
  box('yellow',0,.75,0,1.5,.7,2.5);
  box('dark',0,1.15,-.35,.85,.25,.85);
  box('black',0,1.63,-.69,.85,.75,.17);
  for(const x of [-.74,.74])for(const z of [-.90,.85]){
    cylinder('black',x,.38,z,.38,.24,.38,12,Math.PI/2);
    cylinder('iron',x*1.09,.38,z,.20,.08,.20,10,Math.PI/2);
  }
  for(const x of [-.6,.6]){
    for(const z of [-.65,.7])box('iron',x,1.9,z,.10,1.9,.10);
    box('iron',x,1.65,1.2,.13,2.85,.15);
    box('iron',x*.72,.18,1.75,.12,.12,1.0);
  }
  box('yellow',0,2.86,0,1.45,.15,1.9);
  box('iron',0,1.75,1.2,1.34,.12,.15);
  return k.finish();
}
export function flatbedTruck(){
  const k=kit('Chaffers period flatbed truck'),{box,cylinder}=k;
  box('black',0,.65,0,2.12,.37,6.5);
  box('blue',0,1.7,2.0,2.43,2.2,2.28);
  box('glazed',0,2.14,3.155,2.10,.91,.07);
  box('blue',0,2.13,3.21,.08,.95,.08);
  for(const x of [-1.23,1.23])box('glazed',x,2.14,2.02,.07,.90,1.35);
  box('iron',0,.72,3.16,2.48,.27,.21);
  box('dark',0,1.23,3.165,1.24,.49,.09);
  for(const x of [-.89,.89])box('cream',x,1.06,3.18,.35,.24,.08);
  box('timber',0,1.11,-1.33,2.48,.24,4.23);
  for(const x of [-1.18,1.18])box('iron',x,1.25,-1.33,.12,.20,4.23);
  for(const x of [-1.13,1.13])for(const z of [-2.5,-1.3,2.05]){
    cylinder('black',x,.54,z,.53,.32,.53,14,Math.PI/2);
    cylinder('iron',x*1.15,.54,z,.27,.09,.27,12,Math.PI/2);
  }
  return k.finish();
}
export function telegraphPole(){
  const k=kit('Historic timber utility pole'),{box,cylinder}=k;
  cylinder('timber',0,3.8,0,.16,7.6,.11,10);
  for(const y of [6.5,7.25]){
    box('timber',0,y,0,2.1,.14,.17);
    for(const x of [-.92,-.32,.32,.92])cylinder('white',x,y+.15,0,.105,.20,.08,8);
  }
  return k.finish();
}
export function streetSign(label){
  const k=kit('Historic street sign '+label),{box}=k;
  box('iron',0,1.52,0,.09,3.04,.09);
  box('green',0,2.85,0,1.75,.32,.07);
  const g=k.finish();
  if(typeof document!=='undefined'){
    const cv=document.createElement('canvas');cv.width=512;cv.height=96;
    const c=cv.getContext('2d');c.fillStyle='#3f5b49';c.fillRect(0,0,512,96);
    c.fillStyle='#eee7cf';c.font='bold 60px Arial';c.textAlign='center';c.textBaseline='middle';c.fillText(label,256,48,480);
    const t=new THREE.CanvasTexture(cv);t.colorSpace=THREE.SRGBColorSpace;
    const m=new THREE.Mesh(new THREE.PlaneGeometry(1.69,.30),new THREE.MeshStandardMaterial({map:t,side:THREE.DoubleSide,roughness:.9}));
    m.position.set(0,2.85,.041);g.add(m);
  }
  return g;
}
export function yacht(seed=0){
  const k=kit('Clyde Quay moored yacht'),{box,add,cylinder}=k;
  // Tapered hull, cabin, mast, boom, rudder; furled sails.
  const len=7.5+(seed%4)*.8,w=2.5+(seed%3)*.15;
  const shape=new THREE.Shape();
  shape.moveTo(-w*.33,-len*.5);shape.quadraticCurveTo(-w*.55,-len*.22,-w*.5,len*.10);
  shape.quadraticCurveTo(-w*.35,len*.40,0,len*.5);shape.quadraticCurveTo(w*.35,len*.40,w*.5,len*.10);
  shape.quadraticCurveTo(w*.55,-len*.22,w*.33,-len*.5);shape.closePath();
  const hull=new THREE.ExtrudeGeometry(shape,{depth:.72,bevelEnabled:true,bevelSegments:1,bevelSize:.10,bevelThickness:.12});
  add(hull,seed%4===1?'blue':'white',0,.50,0,0,Math.PI/2);
  box('timber',0,.63,0,w*.72,.10,len*.50);
  box('cream',0,.90,-.2,w*.59,.42,len*.30);
  box('glazed',0,1.06,len*.13,w*.51,.18,.08);
  cylinder('iron',0,4.1,.38,.045,7.2,.035,8);
  box('white',0,1.74,-1.05,.16,.14,2.85);
  box('iron',0,.2,-len*.5,.10,.65,.25);
  return k.finish();
}

// All moored yachts share materials, so merge the distant row into a few
// draw calls instead of hundreds of individual meshes.
export function yachtFleet(positions){
  const batches=new Map(),group=new THREE.Group();group.name='Clyde Quay yacht fleet';group.userData.count=positions.length;
  for(const [i,{x,z,yaw}] of positions.entries()){
    const g=yacht(i);g.position.set(x,-1.35,z);g.rotation.y=yaw;g.updateMatrixWorld(true);
    g.traverse(m=>{
      if(!m.isMesh)return;
      const geom=m.geometry.clone().applyMatrix4(m.matrixWorld);
      if(!batches.has(m.material))batches.set(m.material,[]);
      batches.get(m.material).push(geom);m.geometry.dispose();
    });
  }
  for(const [material,list] of batches){
    const m=new THREE.Mesh(mergeGeometries(list,false),material);
    m.receiveShadow=true;group.add(m);list.forEach(g=>g.dispose());
  }
  return group;
}

/** Each year's worksite is distinct. safe() is supplied by the track builder
 * and tests each structure's actual rectangular ground footprint. */
export function tePapaWorksite(year, sx, sz, safe=()=>true){
  const k=kit('Te Papa construction '+year),{box,cylinder}=k;
  const stage=Math.max(0,Math.min(3,year-1993));
  const piece=(mat,x,y,z,w,h,d)=>{if(safe(x,z,w,d))box(mat,x,y,z,w,h,d);};
  const tile=12;
  // A patchwork of graded earth and temporary slab, not a finished museum.
  for(let x=-sx*.42;x<sx*.42;x+=tile)for(let z=-sz*.39;z<sz*.39;z+=tile)
    piece(stage>0?'concrete':'dirt',x,.12,z,tile-.15,.24,tile-.15);
  for(const x of [-sx*.39,sx*.39])for(let z=-sz*.31;z<sz*.34;z+=10){
    piece('roof',x,1.08,z,1.1,2.1,9.8);
    piece('yellow',x,1.97,z,1.12,.13,9.8);
  }
  for(const z of [-sz*.40,sz*.40])for(let x=-sx*.34;x<sx*.35;x+=10){
    piece('roof',x,1.08,z,9.8,2.1,1.1);piece('yellow',x,1.97,z,9.8,.13,1.12);
  }
  // Foundations and exposed columns first, then floor plates and wings.
  for(let x=-sx*.35;x<=sx*.35;x+=12)for(let z=-sz*.30;z<=sz*.30;z+=12){
    const progress=(x/sx+.5)+(z/sz+.5)*.38;
    const levels=stage===0?0:stage===1?(progress<.70?1:0):stage===2?(progress<.88?3:2):(progress<.72?4:3);
    piece('concrete',x,.5,z,3.3,.7,3.3);
    if(!levels)piece('iron',x,1.1,z,.50,1.2,.50);
    else{
      const H=levels*4.6;
      piece('concrete',x,H/2,z,1,H,1);
      for(let f=1;f<=levels;f++){
        if(f<levels||stage>=2)piece('concrete',x+5.3,f*4.6,z+5.3,10.7,.48,10.7);
        if(stage===3&&f<=2&&progress<.8)piece('white',x+5.3,f*4.6-2,z-1,10.1,3.8,.30);
      }
    }
  }
  // Site offices, stacks of forms and aggregate.
  for(let i=0;i<3;i++){
    const x=-sx*.31+i*7,z=sz*.31;
    piece(i===1?'blue':'buff',x,1.28,z,6,2.55,2.5);
    piece('dark',x,1.45,z+1.28,3.5,.88,.08);
  }
  for(let i=0;i<4;i++)piece('timber',sx*.31,1+i*.18,-sz*.29,8,.15,3.5);
  function towerCrane(x,z,h){
    if(!safe(x,z,6,6))return;
    for(const dx of [-.8,.8])for(const dz of [-.8,.8])box('yellow',x+dx,h/2,z+dz,.22,h,.22);
    for(let y=2;y<h;y+=3){
      box('yellow',x,y,z,1.9,.16,1.9);
      for(const dz of [-.8,.8])box('yellow',x,y+1.45,z+dz,.13,3.3,.13,0,.51);
    }
    box('yellow',x+7,h,z,40,.65,.7);
    box('yellow',x+7,h+1.3,z,40,.25,.25);
    for(let a=-11;a<26;a+=4)box('yellow',x+a,h+.7,z,.12,1.65,.12,0,.66);
    box('white',x-1,h-1,z,2.6,2,2.1);
    box('glazed',x-1,h-1,z+1.07,1.9,1.2,.07);
    box('concrete',x-11,h-.7,z,4.2,1.8,1.5);
    box('iron',x+15,h/2,z,.055,h-.7,.055);
  }
  if(stage>=1)towerCrane(-sx*.20,-sz*.18,stage===1?28:42);
  if(stage>=2)towerCrane(sx*.20,sz*.18,48);
  const g=k.finish();g.userData={year,stage};return g;
}
