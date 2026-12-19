import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createLandmark, LANDMARK_KINDS, EXTRA_LANDMARKS, activeBuildings, makeWharfGate, makeWharfCrane } from '../src/lib/game/waterfrontLandmarks.js';
import { buildTracedCity } from '../src/lib/game/citybuild.js';
import { makeBuildingClearance } from '../src/lib/game/buildingClearance.js';
import { Track, LAYOUTS, TRACK_WIDTH, onLand } from '../src/lib/game/track.js';

// The texture painting helpers use Canvas in the browser; provide a minimal
// 2D context for geometry and placement tests in Node.
globalThis.document = { createElement: () => ({
  width: 0, height: 0,
  getContext: () => new Proxy({}, {
    get: (_,key) => key==='createLinearGradient' ? ()=>({addColorStop(){}}) : ()=>{},
    set:()=>true
  })
}) };

test('every named architectural model has finite, batched, metre-scale geometry', () => {
  for(const [name,kind] of Object.entries(LANDMARK_KINDS)){
    const group=createLandmark(kind,{len:42,dep:20,h:20});
    const bounds=new THREE.Box3().setFromObject(group);
    assert.ok(!bounds.isEmpty(),name);
    assert.ok(bounds.min.toArray().concat(bounds.max.toArray()).every(Number.isFinite),name);
    assert.ok(group.children.length<15,name+' excessive draw calls');
    assert.ok(bounds.max.x-bounds.min.x<46,name+' footprint width');
    assert.ok(bounds.max.z-bounds.min.z<25,name+' footprint depth');
  }
});

test('all additional building footprint control points are on land',()=>{
  for(const b of EXTRA_LANDMARKS)for(const p of b.pts)assert.ok(onLand(...p), b.name);
});

test('historic landmarks remain present and clear of the racing surface on all three layouts',()=>{
  for(const key of Object.keys(LAYOUTS)){
    const track=new Track(key), scene=new THREE.Scene();
    const result=buildTracedCity(scene,1990,(x,z)=>[x,z+100],makeBuildingClearance(track),()=>0,()=>true);
    for(const {name} of activeBuildings(1990).filter(b=>LANDMARK_KINDS[b.name])){
      const g=result.byName.get(name);
      assert.ok(g?.isGroup, key+' missing '+name);
      g.updateMatrixWorld(true);
      // Check actual geometry vertices rather than only the footprint.
      g.traverse(m=>{
        if(!m.isMesh||!m.geometry?.attributes.position)return;
        const pos=m.geometry.attributes.position;
        for(let i=0;i<pos.count;i+=Math.max(1,Math.floor(pos.count/120))){
          const p=new THREE.Vector3().fromBufferAttribute(pos,i).applyMatrix4(m.matrixWorld);
          assert.ok(track.distTo(p.x,p.z)>TRACK_WIDTH/2-.05, key+' '+name+' protrudes into road');
        }
      });
    }
    assert.ok(result.byName.get('Michael Fowler Centre')?.isGroup);
  }
});
test('historic props have physical 3D geometry with modest mesh counts',()=>{
  for(const create of [makeWharfGate,makeWharfCrane]){
    const g=create(),b=new THREE.Box3().setFromObject(g);
    assert.ok(!b.isEmpty()&&b.max.y>3&&g.children.length<12);
  }
});

test('Chaffers era footprints reflect the hotel relocation and shed removal',()=>{
  const names=year=>new Set(activeBuildings(year).map(b=>b.name));
  assert.ok(!names(1985).has('Museum Hotel (original site)'));
  assert.ok(names(1986).has('Museum Hotel (original site)'));
  assert.ok(names(1992).has('Taranaki St wharf shed'));
  assert.ok(!names(1993).has('Taranaki St wharf shed'));
  assert.ok(!names(1993).has('Museum Hotel (original site)'));
  assert.ok(names(1993).has('Museum Hotel (relocated)'));
  for(const key of Object.keys(LAYOUTS)){
    const t=new Track(key),scene=new THREE.Scene();
    const {byName}=buildTracedCity(scene,1996,(x,z)=>[x,z+100],makeBuildingClearance(t));
    const hotel=byName.get('Museum Hotel (relocated)');
    assert.ok(hotel?.isGroup,key+' relocated hotel missing');
    hotel.updateMatrixWorld(true);
    hotel.traverse(m=>{
      if(!m.isMesh)return;
      const a=m.geometry.attributes.position,p=new THREE.Vector3();
      for(let i=0;i<a.count;i+=Math.max(1,Math.floor(a.count/150))){
        p.fromBufferAttribute(a,i).applyMatrix4(m.matrixWorld);
        assert.ok(t.distTo(p.x,p.z)>TRACK_WIDTH/2-.05,key+' relocated hotel on road');
      }
    });
  }
});

test('modern imagery stays outside the reconstructed circuit and named heritage footprints',async()=>{
  const {makeSatelliteMask}=await import('../src/lib/game/groundSurfaces.js');
  for(const key of Object.keys(LAYOUTS)){
    const t=new Track(key),mask=makeSatelliteMask(t,1990);
    for(const p of t.samples.filter((_,i)=>i%7===0))assert.equal(mask(p.x,p.z),0);
    for(const b of activeBuildings(1990).filter(b=>LANDMARK_KINDS[b.name])){
      for(const [x,z] of b.pts)assert.equal(mask(x,z),0,b.name);
    }
    assert.equal(mask(4000,4000),1);
    assert.equal(mask(520,350),0);
    assert.equal(mask(900,320),0);
    // The material selection must be binary everywhere, with both regions represented.
    const cut=Array.from({length:80},(_,i)=>mask(-100-i*10,-250));
    assert.ok(cut.every(w=>w===0||w===1));
    assert.ok(cut.includes(0)&&cut.includes(1));
  }
});
