import test from 'node:test';
import assert from 'node:assert/strict';
import { streetCrossings, streetReview, nearestStreetAxis } from '../src/lib/game/streetReview.js';
import * as THREE from 'three';
import { buildStreetGuide } from '../src/lib/game/groundSurfaces.js';
import { buildingCatalogue } from '../src/lib/game/survey.js';
const square=[[0,0],[10,0],[10,10],[0,10]];
const street=(pts)=>({id:'test',name:'Test Street',year:1993,pts});
test('only centreline length within the ground footprint is counted',()=>{
  assert.equal(streetCrossings(square,[street([[-5,5],[15,5]])])[0].metres,10);
  assert.equal(streetCrossings(square,[street([[2,5],[8,5]])])[0].metres,6);
  assert.equal(streetCrossings(square,[street([[-5,0],[15,0]])]).length,0);
  assert.equal(streetCrossings(square,[street([[-5,-5],[-1,-1]])]).length,0);
  assert.equal(streetCrossings([[2,2]],[street([[0,2],[10,2]])]).length,0);
});
test('reversing trace direction gives the same street angle and crossing length',()=>{
  const s=street([[0,0],[10,10]]);
  const a=nearestStreetAxis([5,6],[s]),b=nearestStreetAxis([5,6],[{...s,pts:[...s.pts].reverse()}]);
  assert.equal(a.angle,45);assert.equal(a.angle,b.angle);
  assert.ok(Math.abs(a.distance-b.distance)<1e-9);
});
test('1993 building review exposes crossings without modifying the catalogue',()=>{
  const rows=buildingCatalogue(1993),before=JSON.stringify(rows),hits=streetReview(rows);
  assert.ok(hits.size>0&&hits.size<rows.length);
  assert.ok(hits.get(rows.find(r=>r.name==='Railway Station').id)?.some(h=>h.name==='Waterloo Quay'));
  assert.equal(JSON.stringify(rows),before);
  assert.ok(hits.has(rows.find(r=>r.name==='AMP Building').id),'old approximate Featherston trace still conflicts with measured AMP roof');
  assert.ok(!hits.has(rows.find(r=>r.name==='Jervois white tower').id),'preserve previous street-fit corrections');
});

test('3D guide is independent, hidden initially, and creates finite land-following ribbon geometry',()=>{
  const scene=new THREE.Scene(),group=buildStreetGuide(scene,(x,z)=>Math.max(0,x/100+z/100));
  assert.equal(group.parent,scene);assert.equal(group.visible,false);assert.ok(group.children.length>20);
  for(const mesh of group.children){assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));assert.equal(mesh.material.depthWrite,false);mesh.geometry.dispose();}
  group.visible=true;assert.equal(group.visible,true);
});
