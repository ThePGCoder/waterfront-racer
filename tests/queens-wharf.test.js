import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {activeBuildings,createLandmark,geoToWorld} from '../src/lib/game/waterfrontLandmarks.js';
test('1995 Queens Wharf centres use mapped positions, not the old barrel roof footprint',()=>{
  const names=['Queens Wharf Events Centre','Queens Wharf Retail Centre','Shed 6'];
  const coords=[[-41.28556,174.77879],[-41.28435,174.77855],[-41.28542,174.77925]];
  for(const [i,name] of names.entries()){
    assert.ok(!activeBuildings(1993).some(b=>b.name===name));
    const b=activeBuildings(1996).find(b=>b.name===name);
    assert.ok(b);
    const center=[0,1].map(j=>b.pts.reduce((s,p)=>s+p[j],0)/4);
    const target=geoToWorld(...coords[i]);
    assert.ok(Math.hypot(center[0]-target[0],center[1]-target[1])<.01);
    const g=createLandmark(['eventsCentre','retailCentre','shed6'][i],{len:80,dep:40,h:18});
    const box=new THREE.Box3().setFromObject(g);
    assert.ok(box.max.y<18.3&&box.max.y>17.8);
    assert.ok(g.children.length>3);
    assert.ok(g.children.every(m=>m.geometry.attributes.position.array.every(Number.isFinite)));
  }
});
