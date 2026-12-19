// Lightweight original human silhouettes with independent clothes, skin and
// hair colours. Each cell uses instancing and two detail levels.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const POSES = ['relaxed','folded','cheering','leaning','seated','cap','child','childSeated'];
const SHIRTS=['#dad6c9','#cbcbd0','#414e65','#344768','#773c37','#9d342d','#254c44','#62513b','#3b3c40','#805b68','#c59d4e','#7795a5','#576c80','#a9a495','#7a838f','#536c49','#e0d6bd','#232b38'];
const PANTS=['#34465b','#455b74','#51647d','#40403d','#282c31','#74654f','#696357','#9a9384','#354c43','#535054'];
const SKINS=['#eac5a6','#dca782','#b98460','#965f44','#6d4937','#f1cfb8','#c29774','#8d6047','#d7b094'];
const HAIRS=['#3d3029','#242322','#534335','#72543c','#af9569','#9b8871','#5b5756','#c6b9a2'];
const pick=(list,rand)=>list[Math.floor(rand()*list.length)];

// Part mask: 0=shirt, 1=trousers, 2=skin, 3=hair, 4=fixed colour.
export function createSpectatorGeometry(pose='relaxed',detailed=true){
  const child=pose==='child'||pose==='childSeated';
  if(child)pose=pose==='childSeated'?'seated':'relaxed';
  const parts=[], sides=detailed?7:5, color=new THREE.Color();
  function add(g,kind,shade='#ffffff'){
    const flat=g.index?g.toNonIndexed():g;if(g!==flat)g.dispose();
    const n=flat.attributes.position.count, rgb=new Float32Array(n*3), masks=new Float32Array(n).fill(kind);
    color.set(shade);
    for(let i=0;i<n;i++)rgb.set([color.r,color.g,color.b],i*3);
    flat.setAttribute('color',new THREE.BufferAttribute(rgb,3));
    flat.setAttribute('surfaceKind',new THREE.BufferAttribute(masks,1));
    for(const key of Object.keys(flat.attributes))if(!['position','normal','color','surfaceKind'].includes(key))flat.deleteAttribute(key);
    parts.push(flat);
  }
  function ellipsoid(x,y,z,rx,ry,rz,kind,shade='#ffffff',segments=sides){
    const g=detailed ? new THREE.SphereGeometry(1,segments,segments>7?5:3) : new THREE.IcosahedronGeometry(1,0);g.scale(rx,ry,rz);g.translate(x,y,z);add(g,kind,shade);
  }
  function limb(a,b,r0,r1,kind,shade='#ffffff',depth=1){
    const A=new THREE.Vector3(...a),B=new THREE.Vector3(...b),v=B.clone().sub(A);
    const g=new THREE.CylinderGeometry(r1,r0,v.length(),sides,1,detailed?false:true);g.scale(1,1,depth);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),v.normalize()));
    const p=A.add(B).multiplyScalar(.5);g.translate(p.x,p.y,p.z);add(g,kind,shade);
  }
  function torso(rings,kind,shade='#ffffff'){
    const positions=[],ix=[];
    for(const [y,rx,rz,z=0] of rings)for(let j=0;j<sides;j++){const a=j*Math.PI*2/sides;positions.push(Math.sin(a)*rx,y,z+Math.cos(a)*rz);}
    for(let i=1;i<rings.length;i++)for(let j=0;j<sides;j++){
      const a=(i-1)*sides+j,b=(i-1)*sides+(j+1)%sides,c=i*sides+j,d=i*sides+(j+1)%sides;
      ix.push(a,b,c,b,d,c);
    }
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.setIndex(ix);g.computeVertexNormals();add(g,kind,shade);
  }
  const seated=pose==='seated', lean=pose==='leaning', cap=pose==='cap', folded=pose==='folded';
  // standing hip height .93 m; seated hip sits on the bench about .46 m up.
  const hip=seated?.48:.89, shoulder=hip+.50, head=shoulder+.22, neckZ=lean?.10:0;
  const bodyZ=lean?.045:0;
  const shoeY=.066;
  for(const sign of [-1,1]){
    const leg=sign*.103;
    const knee=seated?[leg,.41,.35]:[leg*1.21,.47,sign*.035];
    const ankle=seated?[leg*1.10,.105,.38]:[leg*1.26,.105,sign*.025];
    const top=[leg,hip,.01];
    if(detailed||seated){
      limb(top,knee,.088,.072,1,'#eeeeee',.98);
      limb(knee,ankle,.070,.052,1,'#dcdcdc',.94);
    }else limb(top,ankle,.084,.055,1,'#dfdfdf',.96);
    if(detailed)ellipsoid(ankle[0],shoeY,ankle[2]+.055,.073,.054,.133,4,'#353439',sides);
    else {const g=new THREE.BoxGeometry(.14,.10,.23);g.translate(ankle[0],shoeY,ankle[2]+.04);add(g,4,'#353439');}
  }
  // Tapered hips, waist, chest and shoulders rather than cubes.
  torso([[hip-.08,.185,.112,0],[hip+.07,.174,.123,bodyZ*.15]],1,'#e4e4e4');
  torso(detailed?[[hip+.015,.177,.111,bodyZ*.1],[hip+.20,.158,.115,bodyZ*.6],[shoulder-.09,.219,.127,bodyZ],[shoulder,.177,.098,neckZ*.7],[shoulder+.045,.074,.064,neckZ]]:
  [[hip+.015,.177,.111,bodyZ*.1],[shoulder-.07,.213,.122,bodyZ],[shoulder+.045,.074,.064,neckZ]],0);
  // Neck and a human-proportioned rounded face with ears/nose in the near model.
  if(detailed)limb([0,shoulder+.025,neckZ],[0,shoulder+.14,neckZ],.064,.055,2);
  ellipsoid(0,head,neckZ,.093,.135,.105,2,'#ffffff',detailed?9:6);
  const hair=new THREE.SphereGeometry(1,detailed?9:6,detailed?4:2,0,Math.PI*2,0,Math.PI*.52);
  hair.scale(.100,.137,.111);hair.translate(0,head+.015,neckZ-.009);add(hair,3,'#f2f2f2');
  if(detailed){
    for(const s of [-1,1]){
      ellipsoid(s*.096,head-.012,neckZ,.016,.029,.024,2,'#ecd5c4',5);
      ellipsoid(s*.035,head+.012,neckZ+.097,.009,.006,.006,4,'#3d3632',5);
    }
    ellipsoid(0,head-.019,neckZ+.102,.018,.032,.022,2,'#ece1d7',5);
  }
  if(cap){
    const g=new THREE.SphereGeometry(1,sides,3,0,Math.PI*2,0,Math.PI*.50);
    g.scale(.115,.10,.123);g.translate(0,head+.045,neckZ);add(g,0,'#c6c6c6');
    if(detailed)ellipsoid(0,head+.046,neckZ+.105,.111,.013,.113,0,'#a9a9a9',sides);
  }
  const arms=pose==='cheering'?
    [[[-.211,shoulder-.045,bodyZ],[-.34,shoulder+.15,.04],[-.22,shoulder+.38,.1]],[[.211,shoulder-.045,bodyZ],[.38,shoulder+.12,.02],[.49,shoulder+.28,.07]]]:
    folded?
    [[[-.21,shoulder-.055,0],[-.245,hip+.24,.105],[.095,hip+.31,.23]],[[.21,shoulder-.055,0],[.245,hip+.22,.10],[-.09,hip+.27,.24]]]:
    lean?
    [[[-.21,shoulder-.06,bodyZ],[-.23,hip+.25,.22],[-.19,hip+.25,.40]],[[.21,shoulder-.06,bodyZ],[.23,hip+.25,.22],[.18,hip+.25,.40]]]:
    seated?
    [[[-.205,shoulder-.06,0],[-.235,hip+.20,.14],[-.11,hip+.08,.34]],[[.205,shoulder-.06,0],[.235,hip+.20,.14],[.11,hip+.08,.34]]]:
    [[[-.21,shoulder-.055,0],[-.24,hip+.24,.015],[-.21,hip+.035,.045]],[[.21,shoulder-.055,0],[.26,hip+.24,-.018],[.24,hip+.04,.04]]];
  for(const [a,b,c] of arms){
    // Mix short sleeves with trackside jackets (some cuffs and exposed hands).
    const long=folded||lean||cap||seated;
    if(long){limb(a,b,.077,.059,0,'#f4f4f4');limb(b,c,.060,.039,0,'#e6e6e6');}
    else {
      const split=a.map((x,i)=>x+(b[i]-x)*.48);
      limb(a,split,.077,.066,0);
      limb(split,b,.059,.048,2,'#ececec');limb(b,c,.049,.032,2,'#eeeeee');
    }
    const end=c.map((x,i)=>x+(x-b[i])*.10);
    if(detailed)ellipsoid(...end,.035,.055,.033,2,'#f2f2f2',sides);
    else if(long)limb(c,end,.033,.025,2,'#eee7df');
  }
  if(detailed){
    // Suggest a crew-neck collar and the seam at waist without expensive textures.
    const g=new THREE.TorusGeometry(.060,.012,4,9);
    g.rotateX(Math.PI/2);g.translate(0,shoulder+.035,neckZ);add(g,0,'#bdbdbd');
  }
  const result=mergeGeometries(parts,false);parts.forEach(p=>p.dispose());
  if(child){const pos=result.attributes.position,norm=result.attributes.normal;const neck=shoulder+.075;for(let i=0;i<pos.count;i++){const y=pos.getY(i);const isHead=y>neck;pos.setXYZ(i,pos.getX(i)*(isHead?1.13:.86),y<hip?y*.80:hip*.80+(y-hip)*(isHead?1.0:.95),pos.getZ(i)*(isHead?1.1:.88));}pos.needsUpdate=true;result.computeVertexNormals();}
  result.computeBoundingSphere();return result;
}

// Single material per LOD, four palette attributes per instance.
// Colour attributes are already converted from sRGB into linear Three colours.
export function makeSpectatorMaterial(time,animated){
  const mat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.94});
  mat.onBeforeCompile=shader=>{
    shader.uniforms.crowdTime=time;
    shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
      attribute float surfaceKind;
      attribute vec3 personShirt;
      attribute vec3 personPants;
      attribute vec3 personSkin;
      attribute vec3 personHair;
      attribute float personPhase;
      uniform float crowdTime;`)
      .replace('#include <color_vertex>',`#include <color_vertex>
      vec3 garment = vec3(1.0);
      if(surfaceKind < 0.5) garment = personShirt;
      else if(surfaceKind < 1.5) garment = personPants;
      else if(surfaceKind < 2.5) garment = personSkin;
      else if(surfaceKind < 3.5) garment = personHair;
      vColor.rgb *= garment;`);
    if(animated)shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      float upper = clamp((position.y - 0.45) / 1.25, 0.0, 1.0);
      transformed.x += sin(crowdTime * 1.35 + personPhase) * 0.022 * upper;
      transformed.z += cos(crowdTime * 1.0 + personPhase) * 0.014 * upper;`);
  };
  mat.customProgramCacheKey=()=>animated?'spectator-palette-animated':'spectator-palette-static';
  return mat;
}

export function addSpectators(scene,spots,rand){
  const time={value:0},materials=[makeSpectatorMaterial(time,true),makeSpectatorMaterial(time,false)];
  const models=[new Map(),new Map()];
  // Small world-space cells let Three cull unseen rows and use the simpler model
  // far away. Even the mirror uses the appropriate LOD, without per-frame CPU loops.
  const CELL=78, cells=new Map();
  let children=0;
  for(const [x,y,z,yaw,seated=false,age=null] of spots){
    const i=Math.floor(x/CELL),j=Math.floor(z/CELL), key=i+','+j;
    if(!cells.has(key))cells.set(key,{x:(i+.5)*CELL,z:(j+.5)*CELL,people:[]});
    const child=age==='child';if(child)children++;
    const pose=child?(seated?'childSeated':'child'):seated?'seated':pick(['relaxed','relaxed','folded','cheering','leaning','cap'],rand);
    const scale=child?.58+rand()*.25:.91+rand()*.16;
    cells.get(key).people.push({x,y,z,yaw,pose,scale,width:.90+rand()*.20,shirt:pick(SHIRTS,rand),pants:pick(PANTS,rand),skin:pick(SKINS,rand),hair:pick(HAIRS,rand),phase:rand()*Math.PI*2});
  }
  const m=new THREE.Matrix4(),q=new THREE.Quaternion(),up=new THREE.Vector3(0,1,0),s=new THREE.Vector3(),c=new THREE.Color();
  for(const cell of cells.values()){
    const lod=new THREE.LOD();lod.name='Spectator cell';lod.position.set(cell.x,0,cell.z);
    for(let level=0;level<2;level++){
      const group=new THREE.Group();
      for(const pose of POSES){
        const people=cell.people.filter(a=>a.pose===pose);if(!people.length)continue;
        // Only the shared mesh vertex data is cloned. Palette arrays are unique per
        // cell; sharing an instanced attribute would overwrite neighbouring crowds.
        if(!models[level].has(pose))models[level].set(pose,createSpectatorGeometry(pose,level===0));
        const geo=models[level].get(pose).clone();
        const arrays=Object.fromEntries(['Shirt','Pants','Skin','Hair'].map(a=>[a,new Float32Array(people.length*3)]));
        const phase=new Float32Array(people.length);
        const mesh=new THREE.InstancedMesh(geo,materials[level],people.length);mesh.name='Spectators '+pose;
        people.forEach((p,i)=>{
          const seatLift=p.pose==='childSeated'?.48-.384*p.scale:p.pose==='seated'?.48*(1-p.scale):0;
          m.compose(new THREE.Vector3(p.x-cell.x,p.y+seatLift,p.z-cell.z),q.setFromAxisAngle(up,p.yaw),s.set(p.scale*p.width,p.scale,p.scale));mesh.setMatrixAt(i,m);
          for(const a of Object.keys(arrays)){c.set(p[a.toLowerCase()]);arrays[a].set([c.r,c.g,c.b],i*3);}
          phase[i]=p.phase;
        });
        for(const [name,data] of Object.entries(arrays))geo.setAttribute('person'+name,new THREE.InstancedBufferAttribute(data,3));
        geo.setAttribute('personPhase',new THREE.InstancedBufferAttribute(phase,1));
        mesh.computeBoundingSphere();mesh.castShadow=false;mesh.receiveShadow=true;group.add(mesh);
      }
      lod.addLevel(group,level===0?0:83,.12);
    }
    scene.add(lod);
  }
  for(const map of models)for(const geometry of map.values())geometry.dispose();
  return {time,count:spots.length,cells:cells.size,children};
}
