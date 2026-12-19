// Original period-inspired road-car scenery, in metres (+Z forward).
// These are ordinary production-style cars, not racing liveries or imported game assets.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const ROAD_CARS = [
  { id:'compact', from:1975, weight:23, l:3.83,w:1.59,h:1.40, radius:.29, wheelbase:2.37, cabin:[-1.62,-1.22,.55,1.03], style:'hatch' },
  { id:'saloon', from:1979, weight:32, l:4.42,w:1.71,h:1.42, radius:.30, wheelbase:2.62, cabin:[-1.28,-.86,.46,1.05], style:'sedan' },
  { id:'estate', from:1980, weight:19, l:4.55,w:1.73,h:1.49, radius:.30, wheelbase:2.68, cabin:[-2.02,-1.84,.49,1.11], style:'wagon' },
  { id:'utility', from:1978, weight:10, l:4.63,w:1.70,h:1.58, radius:.34, wheelbase:2.73, cabin:[-.44,-.29,.64,1.07], style:'ute' },
  { id:'van', from:1982, weight:7, l:4.49,w:1.77,h:1.89, radius:.32, wheelbase:2.55, cabin:[-2.05,-1.96,1.19,1.98], style:'van' },
  { id:'aero', from:1990, weight:24, l:4.46,w:1.74,h:1.40, radius:.30, wheelbase:2.65, cabin:[-1.43,-.87,.41,1.18], style:'sedan' }
];
const PAINT = ['#ddd8c9','#e4e5e2','#c4c2b8','#b3b8b9','#807f7b','#746b53','#6f2427','#972e24','#2a3c59','#345779','#47604b','#a68e5d','#96a6a6','#544c45','#303236','#cfbd76','#8b6854'];
const COL = { rubber:'#20201e', black:'#252525', plastic:'#454544', grille:'#303333', chrome:'#a8aba8', hub:'#838785', lamp:'#e6e3cf', amber:'#c67a32', red:'#a2231d', plate:'#d6d7cc', plateDark:'#222625', seam:'#484747', glass:'#34434b', glassLight:'#50616a', glassDark:'#28343b' };
const pick=(a,r)=>a[Math.floor(r()*a.length)];

export function chooseRoadCar(year,rand){
  const available=ROAD_CARS.filter(s=>year>=s.from);
  let r=rand()*available.reduce((n,s)=>n+s.weight,0);
  return available.find(s=>(r-=s.weight)<0) ?? available.at(-1);
}

// World-space samples for the complete footprint; +Z in car coordinates is forward.
export function carFootprint(spec,x,z,yaw,margin=.06){
  const s=Math.sin(yaw),c=Math.cos(yaw), a=spec.w/2+.16+margin,b=spec.l/2+.08+margin;
  return [[0,0],[-a,-b],[a,-b],[a,b],[-a,b],[0,-b],[0,b],[-a,0],[a,0]]
    .map(([u,v])=>[x+u*c+v*s,z-u*s+v*c]);
}

export function createRoadCarGeometry(spec,detailed=true){
  const buckets={paint:[],glass:[],trim:[]};
  const color=new THREE.Color();
  function add(g,bucket,tint='#ffffff'){
    const flat=g.index?g.toNonIndexed():g;
    if(flat!==g)g.dispose();
    const n=flat.attributes.position.count;
    const cs=new Float32Array(n*3);color.set(tint);
    for(let i=0;i<n;i++)cs.set([color.r,color.g,color.b],i*3);
    flat.setAttribute('color',new THREE.BufferAttribute(cs,3));
    // No texture dependency for the small scenery objects.
    for(const key of Object.keys(flat.attributes))if(!['position','normal','color'].includes(key))flat.deleteAttribute(key);
    buckets[bucket].push(flat);
  }
  function box(w,h,d,x,y,z,bucket='trim',tint=COL.black){
    if(w<=0||h<=0||d<=0)return;
    const g=new THREE.BoxGeometry(w,h,d);g.translate(x,y,z);add(g,bucket,tint);
  }
  function quad(a,b,c,d,bucket,tint){
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute([...a,...b,...c,...a,...c,...d],3));
    g.computeVertexNormals();add(g,bucket,tint);
  }
  // Double-sided surfaces are used only on the small sculpted shell and windows;
  // each surface's visible normals are calculated by Three.
  function bar(a,b,r,bucket='trim',tint=COL.black){
    const A=new THREE.Vector3(...a),B=new THREE.Vector3(...b),v=B.clone().sub(A);
    const g=new THREE.BoxGeometry(r,v.length(),r);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),v.normalize()));
    const p=A.add(B).multiplyScalar(.5);g.translate(p.x,p.y,p.z);add(g,bucket,tint);
  }
  function wheel(x,z,side){
    const radius=spec.radius;
    const depth=spec.style==='utility'?.19:.17;
    const tyre=new THREE.CylinderGeometry(radius,radius,depth,detailed?12:8,1);tyre.rotateZ(Math.PI/2);
    tyre.translate(x,radius,z);add(tyre,'trim',COL.rubber);
    function disc(r,offset,tint){
      const g=new THREE.CircleGeometry(r,detailed?12:8);g.rotateY(side*Math.PI/2);
      g.translate(x+side*offset,radius,z);add(g,'trim',tint);
    }
    disc(radius*.74,depth*.53,COL.chrome);
    if(detailed)disc(radius*.57,depth*.56,COL.hub);
    for(let i=0;i<(detailed?5:0);i++){
      const a=i*Math.PI*2/5;
      const g=new THREE.PlaneGeometry(radius*.12,radius*.18);g.rotateY(side*Math.PI/2);
      g.rotateX(-a);
      g.translate(x+side*(depth*.68),radius+Math.cos(a)*radius*.40,z+Math.sin(a)*radius*.40);
      add(g,'trim',COL.grille);
    }
    if(detailed)disc(radius*.17,depth*.72,COL.chrome);
  }
  const L=spec.l, W=spec.w, H=spec.h, wheelZ=[-spec.wheelbase/2,spec.wheelbase/2], r=spec.radius;
  const van=spec.style==='van', ute=spec.style==='ute', aero=spec.id==='aero';
  const belt=van?1.02:ute?.98:H*.625, front=L/2,rear=-front;
  const endW=W*.445, fullW=W*.5, inset=W*.036;
  // Loft a body with slightly narrowing ends and actual wheel arch profiles.
  const endAt=z=>Math.max(0,1-(front-Math.abs(z))/.34);
  const topAt=z=>belt-(van?.055:aero?.105:.045)*endAt(z);
  const widthAt=z=>fullW-(fullW-endW)*endAt(z);
  const lowerAt=z=>{
    let y=.27;
    for(const axle of wheelZ){const q=Math.abs(z-axle),arch=r+.065;if(q<arch)y=Math.max(y,r+Math.sqrt(arch*arch-q*q));}
    return y;
  };
  const sections=[rear,rear+.14,rear+.34,...spec.cabin,front-.34,front-.14,front];
  for(const axle of wheelZ)for(let j=0,n=detailed?8:4;j<=n;j++)sections.push(axle+(r+.065)*Math.cos(Math.PI*j/n));
  const zs=[...new Set(sections.filter(z=>z>=rear&&z<=front).map(z=>Math.round(z*10000)/10000))].sort((a,b)=>a-b);
  for(let i=1;i<zs.length;i++){
    const z0=zs[i-1],z1=zs[i],w0=widthAt(z0),w1=widthAt(z1),h0=topAt(z0),h1=topAt(z1);
    for(const side of [-1,1]){
      const a=[side*w0,lowerAt(z0),z0],b=[side*w1,lowerAt(z1),z1],c=[side*w1,h1-.10,z1],d=[side*w0,h0-.10,z0];
      if(side===1)quad(a,d,c,b,'paint','#d5d5d5');else quad(a,b,c,d,'paint','#d5d5d5');
      const e=[side*(w0-inset),h0,z0],f=[side*(w1-inset),h1,z1];
      if(side===1)quad(d,e,f,c,'paint','#ededed');else quad(d,c,f,e,'paint','#ededed');
    }
    const a=[-w0+inset,h0,z0],b=[w0-inset,h0,z0],c=[w1-inset,h1,z1],d=[-w1+inset,h1,z1];
    if(!ute || z1>spec.cabin[0]+.0001)quad(a,d,c,b,'paint','#ffffff');
  }
  // Front/rear curved body faces and undertray.
  for(const z of [front,rear]){
    const w=widthAt(z)-inset,h=topAt(z);
    if(z>0)quad([-w,.34,z],[w,.34,z],[w,h,z],[-w,h,z],'paint','#e1e1e1');
    else quad([w,.34,z],[-w,.34,z],[-w,h,z],[w,h,z],'paint','#e1e1e1');
  }
  box(W*.78,.09,L*.92,0,.27,0,'trim',COL.black);
  // The glasshouse has window rake, taper and separate roof skin.
  const [rb,rt,ft,fb]=spec.cabin, lowW=W*.433, highW=W*(van?.428:.374), roofY=H-.065;
  for(const side of [-1,1]){
    const a=[side*lowW,belt+.015,rb],b=[side*lowW,belt+.015,fb],c=[side*highW,roofY,ft],d=[side*highW,roofY,rt];
    if(side===1)quad(a,d,c,b,'glass',COL.glass);else quad(a,b,c,d,'glass',COL.glass);
    bar(a,d,.040,'paint');bar(b,c,.043,'paint');bar(d,c,.040,'paint');bar(a,b,.035,'trim',COL.black);
    if(!ute){
      for(const t of (van||spec.style==='wagon'?[.36,.67]:[.49])){
        const lower=[side*lowW,belt+.018,rb+(fb-rb)*t],upper=[side*highW,roofY,rt+(ft-rt)*t];
        bar(lower,upper,.050,'trim',COL.black);
      }
    }
    if(!detailed)continue;
    // door seam, handle and black rubbing strip
    const dz=(rb+fb)*.5;
    const seamX=side*(widthAt(dz)+.007);
    bar([seamX,.38,dz],[seamX,belt-.05,dz],.014,'trim',COL.seam);
    box(.022,.036,.17,side*(fullW+.006),belt-.13,dz+.12,'trim',COL.black);
    if(!ute)box(.022,.032,.14,side*(fullW+.006),belt-.13,Math.max(rb+.19,dz-.85),'trim',COL.black);
    box(.020,.055,L*.80,side*(fullW-.016),belt-.23,0,'trim',COL.plastic);
    // period door mirrors: black mount, painted housing and reflective rear face
    const mz=fb-.12,my=belt+.14;
    box(.12,.055,.10,side*(lowW+.035),my-.055,mz,'trim',COL.black);
    box(.18,.105,.18,side*(fullW+.07),my,mz,'paint','#e6e6e6');
    box(.13,.075,.012,side*(fullW+.07),my,mz-.095,'trim',COL.chrome);
  }
  quad([-lowW,belt+.015,fb],[lowW,belt+.015,fb],[highW,roofY,ft],[-highW,roofY,ft],'glass',COL.glassLight);
  quad([lowW,belt+.015,rb],[-lowW,belt+.015,rb],[-highW,roofY,rt],[highW,roofY,rt],'glass',COL.glassDark);
  // Roof panel has a central crown instead of a flat slab.
  const crown=H, fmid=[0,crown,ft],rmid=[0,crown,rt];
  quad([-highW,roofY,rt],[-highW,roofY,ft],fmid,rmid,'paint','#ffffff');
  quad(rmid,fmid,[highW,roofY,ft],[highW,roofY,rt],'paint','#ffffff');
  // windshield and rear window top/bottom trim, and two wipers.
  for(const z of [fb,rb])bar([-lowW,belt+.025,z],[lowW,belt+.025,z],.028,'trim',COL.black);
  for(const z of [ft,rt])bar([-highW,roofY,z],[highW,roofY,z],.028,'trim',COL.black);
  if(detailed)for(const x of [-.34,.25])bar([x-.12,belt+.045,fb-.025],[x+.24,belt+.11,fb-.075],.018,'trim',COL.black);
  if(ute){
    // Recessed load bed with dark liner, side rails and tailgate.
    const len=rb-rear-.14;
    box(W*.80,.055,len,0,belt-.26,rear+.07+len/2,'trim',COL.black);
    for(const side of [-1,1]){
      box(.07,.28,len,side*(lowW-.02),belt-.12,rear+.07+len/2,'paint','#d7d7d7');
      box(.09,.065,len,side*(lowW-.02),belt+.02,rear+.07+len/2,'paint');
    }
    box(W*.82,.29,.11,0,belt-.10,rear+.08,'paint');
    box(W*.82,.29,.06,0,belt-.10,rb-.035,'paint');
    if(detailed)for(let x=-W*.29;x<=W*.30;x+=.12)box(.028,.022,len*.92,x,belt-.219,rear+.07+len/2,'trim',COL.plastic);
  }
  // Thin glass/plate faces sit on the body, rather than floating as chunky blocks.
  const panel=(w,h,x,y,z,tint)=>{
    const g=new THREE.PlaneGeometry(w,h);if(z<0)g.rotateY(Math.PI);
    g.translate(x,y,z);add(g,'trim',tint);
  };
  // Separate lamp colours, grille slats and black bumper strips never inherit car paint.
  for(const side of [-1,1]){
    const x=side*W*.325, y=belt-.17;
    box(W*.30,.17,.045,x,y,front+.014,'trim',COL.black);
    panel(W*.226,.125,x-side*.029,y,front+.041,COL.lamp);
    panel(W*.067,.125,x+side*W*.112,y,front+.042,COL.amber);
    box(W*.30,.16,.045,x,y,rear-.014,'trim',COL.black);
    panel(W*.205,.12,x+side*.045,y,rear-.041,COL.red);
    panel(W*.078,.12,x-side*W*.105,y,rear-.042,COL.amber);
  }
  const gw=W*.34;
  box(gw,.15,.035,0,belt-.17,front+.018,'trim',COL.grille);
  if(detailed)for(let j=0;j<3;j++)panel(gw*.93,.011,0,belt-.211+j*.042,front+.039,COL.chrome);
  for(const z of [front,rear]){
    const s=Math.sign(z);
    box(W*.98,.13,.115,0,.43,z+s*.025,'trim',COL.plastic);
    box(W*.96,.025,.024,0,.495,z+s*.083,'trim',COL.chrome);
    box(.31,.10,.018,0,.39,z+s*.091,'trim',COL.plateDark);
    panel(.27,.068,0,.39,z+s*.103,COL.plate);
    if(detailed)for(let j=0;j<5;j++)panel(.019,.039,-.10+j*.045,.39,z+s*.115,COL.plateDark);
  }
  for(const side of [-1,1])for(const z of wheelZ)wheel(side*(fullW-.060),z,side);
  const result={};
  for(const [key,parts] of Object.entries(buckets)){
    result[key]=mergeGeometries(parts,false);
    result[key].computeBoundingBox();
    parts.forEach(g=>g.dispose());
  }
  return result;
}

export function addParkedCars(scene, parked, rand, yAt=()=>0){
  const material={
    paint:new THREE.MeshStandardMaterial({vertexColors:true,roughness:.36,metalness:.20,side:THREE.DoubleSide}),
    glass:new THREE.MeshStandardMaterial({vertexColors:true,roughness:.19,metalness:.28,side:THREE.DoubleSide}),
    trim:new THREE.MeshStandardMaterial({vertexColors:true,roughness:.73,metalness:.05})
  };
  const group=new THREE.Group();group.name='Period road cars';
  const q=new THREE.Quaternion(),up=new THREE.Vector3(0,1,0),one=new THREE.Vector3(1,1,1),m=new THREE.Matrix4(),c=new THREE.Color();
  const CELLSIZE=110, cells=new Map(), templates=[new Map(),new Map()];
  for(const p of parked){
    const ix=Math.floor(p.x/CELLSIZE),iz=Math.floor(p.z/CELLSIZE),key=ix+','+iz;
    if(!cells.has(key))cells.set(key,{x:(ix+.5)*CELLSIZE,z:(iz+.5)*CELLSIZE,cars:[]});
    cells.get(key).cars.push({...p,paint:p.paint??pick(PAINT,rand)});
  }
  for(const cell of cells.values()){
    const lod=new THREE.LOD();lod.name='Parked car cell';lod.position.set(cell.x,0,cell.z);
    for(let level=0;level<2;level++){
      const batch=new THREE.Group();
      for(const spec of ROAD_CARS){
        const cars=cell.cars.filter(p=>p.spec.id===spec.id);if(!cars.length)continue;
        if(!templates[level].has(spec.id))templates[level].set(spec.id,createRoadCarGeometry(spec,level===0));
        const geo=templates[level].get(spec.id);
        for(const [surface,g] of Object.entries(geo)){
          const mesh=new THREE.InstancedMesh(g,material[surface],cars.length);
          mesh.name=spec.id+' '+surface;
          cars.forEach((p,i)=>{
            m.compose(new THREE.Vector3(p.x-cell.x,yAt(p.x,p.z)+.026,p.z-cell.z),q.setFromAxisAngle(up,p.yaw),one);
            mesh.setMatrixAt(i,m);
            if(surface==='paint')mesh.setColorAt(i,c.set(p.paint));
          });
          mesh.computeBoundingSphere();mesh.castShadow=surface!=='glass';mesh.receiveShadow=true;batch.add(mesh);
        }
      }
      lod.addLevel(batch,level===0?0:120,.12);
    }
    group.add(lod);
  }
  scene.add(group);
  return group;
}
