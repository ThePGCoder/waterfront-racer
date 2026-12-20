import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ROAD_CARS, chooseRoadCar, carFootprint, createRoadCarGeometry } from '../src/lib/game/periodTraffic.js';
import { POSES, createSpectatorGeometry, makeSpectatorMaterial, addSpectators } from '../src/lib/game/spectators.js';
import { buildScenery } from '../src/lib/game/scenery.js';
import { activeBuildings } from '../src/lib/game/waterfrontLandmarks.js';
import { pitReserved } from '../src/lib/game/pitlane.js';
import { Track, TRACK_WIDTH, onLand, pointInPoly, LAYOUTS } from '../src/lib/game/track.js';

function rng(seed=1987){return()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);}
const boundsOf=parts=>Object.values(parts).reduce((b,g)=>b.union(g.boundingBox),new THREE.Box3());

test('six distinct period road cars have real scales, independent paint and trim, and ground-contact tyres',()=>{
  for(const s of ROAD_CARS){
    const g=createRoadCarGeometry(s),b=boundsOf(g);
    assert.deepEqual(Object.keys(g),['paint','glass','trim']);
    assert.ok(Math.abs(b.min.y)<.001,s.id+' tyre ground contact');
    assert.ok(Math.abs(b.max.y-s.h)<.04,s.id+' height');
    assert.ok(b.max.x-b.min.x<s.w+.36,s.id+' width');
    assert.ok(b.max.z-b.min.z<s.l+.27,s.id+' length');
    assert.ok(Object.values(g).reduce((n,a)=>n+a.attributes.position.count/3,0)<1800,s.id+' triangle budget');
    for(const geom of Object.values(g))assert.ok(geom.attributes.position.array.every(Number.isFinite));
    const low=createRoadCarGeometry(s,false);
    assert.ok(Object.values(low).reduce((n,a)=>n+a.attributes.position.count/3,0)<800,s.id+' distance budget');
    Object.values(g).forEach(a=>a.dispose());Object.values(low).forEach(a=>a.dispose());
  }
  const early=rng(),late=rng(),earlyModels=new Set(),lateModels=new Set();
  for(let i=0;i<1000;i++){earlyModels.add(chooseRoadCar(1985,early).id);lateModels.add(chooseRoadCar(1996,late).id);}
  assert.equal(earlyModels.size,5);assert.equal(lateModels.size,6);
  assert.ok(!earlyModels.has('aero'));assert.ok(lateModels.has('aero'));
});

test('parking clearance samples follow the actual oriented car body',()=>{
  const s=ROAD_CARS[1],p0=carFootprint(s,0,0,0),p1=carFootprint(s,0,0,Math.PI/2);
  assert.ok(Math.max(...p0.map(p=>p[1]))>Math.max(...p0.map(p=>p[0])));
  assert.ok(Math.max(...p1.map(p=>p[0]))>Math.max(...p1.map(p=>p[1])));
});

test('spectator poses use human dimensions and simplified distant meshes',()=>{
  for(const pose of POSES){
    const hi=createSpectatorGeometry(pose,true),lo=createSpectatorGeometry(pose,false);
    hi.computeBoundingBox();lo.computeBoundingBox();
    assert.ok(hi.boundingBox.min.y>=-.03);
    const seated=pose==='seated'||pose==='childSeated',child=pose.startsWith('child');
    assert.ok(hi.boundingBox.max.y>(seated?(child?1.15:1.25):(child?1.45:1.60)));
    assert.ok(hi.boundingBox.max.y<(seated?1.45:1.95));
    assert.ok(hi.attributes.position.count/3<900);
    assert.ok(lo.attributes.position.count/3<230);
    assert.ok(hi.attributes.surfaceKind.array.includes(0)&&hi.attributes.surfaceKind.array.includes(1)&&hi.attributes.surfaceKind.array.includes(2)&&hi.attributes.surfaceKind.array.includes(3));
    hi.dispose();lo.dispose();
  }
});

test('crowd palette shader preserves vertex colors and uses the same time reference',()=>{
  const t={value:0},mat=makeSpectatorMaterial(t,true),shader={uniforms:{},vertexShader:'#include <common>\n#include <color_vertex>\n#include <begin_vertex>'};
  mat.onBeforeCompile(shader);
  assert.equal(shader.uniforms.crowdTime,t);
  assert.match(shader.vertexShader,/attribute vec3 personPants/);
  assert.match(shader.vertexShader,/vColor\.rgb \*= garment/);
  assert.match(shader.vertexShader,/transformed\.x \+=/);
  const scene=new THREE.Scene(),result=addSpectators(scene,[[0,0,0,0,false],[1,0,1,2,true],[120,0,0,1]],rng());
  assert.equal(result.count,3);assert.equal(result.cells,2);
  for(const lod of scene.children){
    assert.ok(lod.isLOD);assert.equal(lod.levels.length,2);
    for(const {object} of lod.levels)for(const mesh of object.children){
      assert.equal(mesh.geometry.attributes.personSkin.count,mesh.count);
      assert.equal(mesh.geometry.attributes.personShirt.count,mesh.count);
      assert.ok(mesh.boundingSphere.radius>0);
    }
  }
});

// Mock drawing-only canvas operations and asynchronous aerial texture loads.
// This exercises actual scenery placement in Node, not a substitute circuit.
globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>new Proxy({},{
  get:(_,key)=>key==='createLinearGradient'||key==='createRadialGradient'?()=>({addColorStop(){}}):key==='createImageData'||key==='getImageData'?(...a)=>({data:new Uint8ClampedArray(a.at(-1)*a.at(-2)*4)}):()=>{},
  set:()=>true
})})};
test('all race layouts populate real car bays and crowd cells off the driving surface',()=>{
  const original=THREE.TextureLoader.prototype.load;
  THREE.TextureLoader.prototype.load=function(){return new THREE.Texture();};
  try{
    const years={original:1985,grandprix:1990,revised:1996};
    for(const layout of Object.keys(LAYOUTS)){
      const t=new Track(layout),scene=new THREE.Scene();
      // Simulated satellite source exercises the actual hard geographic boundary,
      // shader setup and fallback without network/WebGL or an access token.
      const terrain=layout!=='original'?{elevation:(x,z)=>layout==='revised'&&x>400&&x<500&&z>250&&z<420?24:2.5,imagery:{near:{canvas:{width:1,height:1},uvOf:(x,z)=>[(x+3200)/8000,(z+4200)/7800]}}}:null;
      const world=buildScenery(scene,t,years[layout],terrain);
      const g93=scene.getObjectByName('1993 land surface'),g88=scene.getObjectByName('1988 land surface');
      const streets=scene.getObjectByName('Reconstructed street surfaces');
      assert.equal(world.historicGround,true,'original ground is the default');
      assert.ok(g93?.material.map?.isTexture&&g88?.material.map?.isTexture);
      assert.ok(!g93.material.map.isDataTexture&&!g88.material.map.isDataTexture);
      assert.notEqual(g93.material.map,g88.material.map);
      assert.ok(g93.material.alphaMap&&g88.material.alphaMap&&!streets.visible);
      const outer=scene.getObjectByName('Mapbox terrain transition');
      if(terrain){
        assert.ok(outer.material.map.isCanvasTexture,'historic ground has an unmasked satellite backdrop');
        assert.equal(outer.geometry.attributes.uv,outer.geometry.attributes.satUV);
      }
      if(layout==='revised'){
        // Simulate a modern DEM height spike across the archival photo seam.
        assert.equal(world.groundY(430,350),0);
        assert.equal(world.groundY(440,350),0);
        for(const mesh of [g93,g88,outer]){
          const p=mesh.geometry.attributes.position;let count=0;
          for(let i=0;i<p.count;i++){
            const x=p.getX(i),z=p.getZ(i);
            if(x>=400&&x<=480&&z>=300&&z<=400&&onLand(x,z)){
              assert.ok(p.getY(i)>-.4&&p.getY(i)<.01,mesh.name+' artificial seam');
              count++;
            }
          }
          assert.ok(count>0,mesh.name+' missing seam samples');
        }
        for(const name of ['Queens Wharf Events Centre','Queens Wharf Retail Centre','Shed 6'])assert.ok(scene.getObjectByName(name)?.isGroup,name+' missing');
      }
      const historicOuter=outer.material;
      const landmark=scene.getObjectByName('Herd St Post & Telegraph building');
      assert.ok(landmark?.isGroup,'upgraded architecture remains in default mode');
      world.setPhoto(false);
      assert.ok(g93.material.map.isDataTexture&&g88.material.map.isDataTexture&&streets.visible);
      assert.equal(scene.getObjectByName('Herd St Post & Telegraph building'),landmark);
      if(terrain){
        for(const g of [g93,g88,scene.getObjectByName('Mapbox terrain transition')]){
          const a=g.geometry.attributes;
          assert.equal(a.satUV.count,a.position.count);
          assert.equal(a.satWeight.count,a.position.count);
          let near=0,far=0;
          for(let i=0;i<a.position.count;i++){
            const x=a.position.getX(i),z=a.position.getZ(i),w=a.satWeight.getX(i);
            assert.ok(w===0||w===1);
            if(x>90&&x<635&&z>90&&z<428){assert.equal(w,0);near++;}
            if(w>0.99)far++;
          }
          assert.ok(near>0&&far>0);
          const shader={uniforms:{},vertexShader:THREE.ShaderLib.standard.vertexShader,fragmentShader:THREE.ShaderLib.standard.fragmentShader};
          g.material.onBeforeCompile(shader);
          assert.ok(shader.uniforms.groundSatellite.value.isTexture);
          assert.match(shader.vertexShader,/vSatWeight=satWeight/);
          assert.match(shader.fragmentShader,/if\(vSatWeight>=0\.5\) diffuseColor\.rgb=texture2D\(groundSatellite/);
          assert.doesNotMatch(shader.fragmentShader,/mix\(diffuseColor\.rgb,texture2D\(groundSatellite/);
        }
      }
      if(terrain){
        const oldMask=g93.material.alphaMap;
        assert.equal(world.setGroundMode('mapbox'),true);
        assert.equal(world.groundMode,'mapbox');
        assert.equal(g93.material.alphaMap,oldMask,'historic shoreline is retained');
        assert.equal(streets.visible,false);
        assert.equal(outer.material,historicOuter);
        for(const mesh of [g93,g88]){
          assert.equal(mesh.material.userData.fullSatellite,true);
          const shader={uniforms:{},vertexShader:THREE.ShaderLib.standard.vertexShader,fragmentShader:THREE.ShaderLib.standard.fragmentShader};
          mesh.material.onBeforeCompile(shader);
          assert.ok(shader.uniforms.groundSatellite.value.isCanvasTexture);
          assert.match(shader.fragmentShader,/diffuseColor\.rgb=texture2D\(groundSatellite,vSatUV\)/);
          assert.doesNotMatch(shader.fragmentShader,/if\(vSatWeight/);
        }
      }else {
        assert.equal(world.setGroundMode('mapbox'),false);
        assert.equal(world.groundMode,'reconstructed');
      }
      world.setPhoto(true);
      assert.ok(!streets.visible&&!g93.material.map.isDataTexture&&!g88.material.map.isDataTexture);
      assert.notEqual(g93.material.map,g88.material.map,'reference mode must preserve separate 1988 and 1993 photos');
      assert.equal(outer.material,historicOuter);
      world.setPhoto(false);
      assert.ok(streets.visible&&g93.material.map.isDataTexture&&g88.material.map.isDataTexture);
      const park=scene.getObjectByName('Frank Kitts Park reconstructed 1990');
      const deck=scene.getObjectByName('Frank Kitts Park lawn');
      if(years[layout]>=1990){
        assert.ok(deck?.material.map.isDataTexture);
        assert.ok(scene.getObjectByName('Frank Kitts Park walkways')?.visible);
        assert.equal(park.userData.seatRows,6);
        assert.ok(park.userData.seatSlots>140,'curved seating must have spectators');
        assert.ok(park.userData.trees>=12,'park needs its tree plantings');
        const trees=scene.getObjectByName('Frank Kitts Park trees');
        assert.equal(trees.children.reduce((n,m)=>n+m.count,0),park.userData.trees);
        const seats=scene.getObjectByName('Frank Kitts Park amphitheatre seating');
        const seatBounds=new THREE.Box3().setFromObject(seats);
        assert.ok(seatBounds.max.y-seatBounds.min.y>3,'raised seating');
        const pt=new THREE.Vector3();
        park.updateMatrixWorld(true);
        park.traverse(m=>{
          if(!m.isMesh||m.isInstancedMesh)return;
          const a=m.geometry.attributes.position;
          assert.ok(a.array.every(Number.isFinite));
          for(let i=0;i<a.count;i+=Math.max(1,Math.floor(a.count/300))){
            pt.fromBufferAttribute(a,i).applyMatrix4(m.matrixWorld);
            assert.ok(t.distTo(pt.x,pt.z)>TRACK_WIDTH/2,layout+' park intrudes on circuit');
          }
        });
        world.setPhoto(true);
        assert.equal(scene.getObjectByName(park.name),park);
        assert.ok(park.visible&&seats.visible&&trees.visible,'park detail remains in original aerial mode');
        world.setPhoto(false);
      }else assert.equal(park,undefined,'1990 redevelopment should not exist in 1985');

      const fleet=scene.getObjectByName('Clyde Quay yacht fleet');
      assert.ok(fleet?.userData.count>20&&fleet.children.length<10);
      const portProps=scene.children.filter(g=>/^(Chaffers freight container|Chaffers dock forklift|Chaffers period flatbed truck|Historic street sign|Historic timber utility pole)/.test(g.name));
      assert.ok(portProps.length>=20,layout+' dock detail missing');
      for(const g of portProps){
        g.updateMatrixWorld(true);
        g.traverse(m=>{
          if(!m.isMesh)return;
          const a=m.geometry.attributes.position,p=new THREE.Vector3();
          for(let i=0;i<a.count;i+=Math.max(1,Math.floor(a.count/75))){
            p.fromBufferAttribute(a,i).applyMatrix4(m.matrixWorld);
            assert.ok(t.distTo(p.x,p.z)>TRACK_WIDTH/2,layout+' dock object in racing surface');
          }
        });
      }
      if(years[layout]>=1993)assert.equal(scene.getObjectByName('Te Papa construction '+years[layout])?.userData.stage,years[layout]-1993);
      const cars=scene.getObjectByName('Period road cars');
      assert.ok(cars?.isGroup,layout+' no parked cars');
      const specs=new Map(ROAD_CARS.map(s=>[s.id,s]));
      let count=0;const types=new Set();
      const mat=new THREE.Matrix4(),p=new THREE.Vector3(),q=new THREE.Quaternion(),scale=new THREE.Vector3();
      scene.updateMatrixWorld(true);
      for(const cell of cars.children)for(const m of cell.levels[0].object.children.filter(m=>m.name.endsWith(' paint'))){
        const spec=specs.get(m.name.split(' ')[0]);types.add(spec.id);count+=m.count;
        for(let i=0;i<m.count;i++){
          m.getMatrixAt(i,mat);mat.premultiply(m.matrixWorld).decompose(p,q,scale);
          const forward=new THREE.Vector3(0,0,1).applyQuaternion(q);
          const yaw=Math.atan2(forward.x,forward.z);
          for(const [x,z] of carFootprint(spec,p.x,p.z,yaw)){
            assert.ok(onLand(x,z),layout+' parked car in water');
            assert.ok(t.distTo(x,z)>TRACK_WIDTH/2+2.9,layout+' car protrudes onto racing surface');
          }
        }
      }
      assert.ok(count>25,layout+' too few parked cars: '+count);
      assert.ok(types.size>=4,layout+' too little vehicle variety: '+types.size);
      assert.ok(world.crowd.count>{original:2945,grandprix:5382,revised:6500}[layout]);
      assert.ok(world.crowd.children>100);
      assert.ok(world.crowd.cells>8);
      const stands=scene.getObjectByName('Open-air pit straight grandstand');
      assert.ok(stands?.userData.modules>0,layout+' missing safe grandstand');
      const buildings=activeBuildings(years[layout]);
      const pt=new THREE.Vector3(),inst=new THREE.Matrix4();
      for(const mesh of stands.children)for(let n=0;n<mesh.count;n++){
        mesh.getMatrixAt(n,inst);
        const a=mesh.geometry.attributes.position;
        for(let i=0;i<a.count;i++){
          pt.fromBufferAttribute(a,i).applyMatrix4(inst);
          assert.ok(onLand(pt.x,pt.z)&&t.distTo(pt.x,pt.z)>TRACK_WIDTH/2);
          assert.ok(!pitReserved(world.pit,t,pt.x,pt.z),layout+' stand inside pit lane');
          assert.ok(!buildings.some(b=>b.pts?pointInPoly(pt.x,pt.z,b.pts):Math.hypot(pt.x-b.oct[0],pt.z-b.oct[1])<b.oct[2]),layout+' stand inside building');
        }
      }
      assert.equal(scene.getObjectByName('Temporary Jervois Quay pit lane')?.userData.bays,6);
      assert.ok(scene.getObjectByName('Trackside fence posts')?.count>0);
      scene.updateMatrixWorld(true);
      for(const lod of scene.children.filter(o=>o.isLOD&&o.name==='Spectator cell'))for(const mesh of lod.levels[0].object.children){
        for(let i=0;i<mesh.count;i++){
          mesh.getMatrixAt(i,mat);p.setFromMatrixPosition(mat).applyMatrix4(mesh.matrixWorld);
          assert.ok(onLand(p.x,p.z),layout+' crowd in water');
          assert.ok(t.distTo(p.x,p.z)>TRACK_WIDTH/2+1.0,layout+' crowd on road');
          assert.ok(!pitReserved(world.pit,t,p.x,p.z),layout+' crowd in pit lane');
          assert.ok(!buildings.some(b=>b.pts?pointInPoly(p.x,p.z,b.pts):Math.hypot(p.x-b.oct[0],p.z-b.oct[1])<b.oct[2]),layout+' crowd inside building');
        }
      }
      console.log(layout+': '+count+' parked cars, '+types.size+' types, '+world.crowd.count+' spectators in '+world.crowd.cells+' cells');
    }
  }finally{THREE.TextureLoader.prototype.load=original;}
});

test('Chaffers dock props and the construction stages have substantial original geometry',async()=>{
  const {freightContainer,forklift,flatbedTruck,telegraphPole,yachtFleet,tePapaWorksite}=await import('../src/lib/game/chaffersScenery.js');
  for(const make of [freightContainer,forklift,flatbedTruck,telegraphPole]){
    const g=make(),b=new THREE.Box3().setFromObject(g);
    assert.ok(!b.isEmpty()&&b.max.y>2&&g.children.length<10);
  }
  const fleet=yachtFleet([{x:0,z:0,yaw:0},{x:0,z:15,yaw:.2}]);
  assert.equal(fleet.userData.count,2);assert.ok(fleet.children.length<10);
  const stages=[1993,1994,1995,1996].map(y=>tePapaWorksite(y,159,96));
  assert.deepEqual(stages.map(g=>g.userData.stage),[0,1,2,3]);
  const triangles=g=>g.children.reduce((n,m)=>n+m.geometry.attributes.position.count/3,0);
  assert.ok(triangles(stages[0])<triangles(stages[1]));
  assert.ok(triangles(stages[1])<triangles(stages[2]));
  assert.ok(triangles(stages[2])<triangles(stages[3]));
  assert.ok(new THREE.Box3().setFromObject(stages[0]).max.y<3);
  assert.ok(new THREE.Box3().setFromObject(stages[3]).max.y>40);
});


test('native and street trees have branching, shaded irregular canopies within a bounded triangle budget',async()=>{
  const {pohutukawaGeometry,cabbageTreeGeometry,streetTreeGeometry}=await import('../src/lib/game/nature.js');
  for(const make of [pohutukawaGeometry,cabbageTreeGeometry,streetTreeGeometry]){
    const g=make(rng(1990));g.computeBoundingBox();
    assert.ok(g.boundingBox.max.y>4&&g.boundingBox.max.y<9);
    assert.ok(g.boundingBox.min.y<.1);
    assert.ok(g.boundingBox.max.x-g.boundingBox.min.x>2);
    assert.ok(g.attributes.normal.array.every(Number.isFinite));
    assert.equal(g.attributes.color.count,g.attributes.position.count);
    assert.ok(g.attributes.position.count/3>800&&g.attributes.position.count/3<10000);
    g.dispose();
  }
});
