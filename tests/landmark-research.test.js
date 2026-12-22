import test from 'node:test';
import assert from 'node:assert/strict';
import {LANDMARK_RESEARCH,RESEARCHED_ROADS} from '../src/lib/game/landmarkResearch.js';
import {buildingCatalogue,validFootprint} from '../src/lib/game/survey.js';
import {activeBuildings} from '../src/lib/game/waterfrontLandmarks.js';
import {streetCrossings} from '../src/lib/game/streetReview.js';
import {onLand} from '../src/lib/game/track.js';
test('rescan covers every catalogued building across the racing eras',()=>{
 for(const y of [1985,1988,1990,1993,1995,1996])for(const r of buildingCatalogue(y))assert.ok(r.research,r.name);
 assert.ok(LANDMARK_RESEARCH.meta.addresses>10000);
 const rows=buildingCatalogue(1993);assert.equal(rows.filter(r=>r.research.status==='documented').length,31);
 assert.equal(rows.filter(r=>r.research.apply).length,14);
});
test('historically documented fits use measured exterior, clear present road centrelines, and preserve model keys',()=>{
 const rows=buildingCatalogue(1993);
 for(const r of rows.filter(r=>r.research.apply)){
  assert.ok(validFootprint(r.pts),r.name);assert.ok(r.pts.every(p=>onLand(...p)),r.name);
  assert.deepEqual(r.pts,r.research.modern.pts,r.name);
  assert.equal(streetCrossings(r.pts,RESEARCHED_ROADS).length,0,r.name);
  assert.ok(Math.abs(r.metrics.rotation-r.research.modern.angle)<.06,r.name);
  assert.equal(activeBuildings(1993).find(b=>b.name===r.sourceKey).pts.length,r.pts.length);
 }
 const amp=rows.find(r=>r.sourceKey==='AMP Building');
 assert.equal(amp.research.year,1928);assert.equal(amp.research.address,'86–90 Customhouse Quay');
 assert.equal(amp.research.modern.id,'5124936');
});
test('current address/roof candidates never establish a historical identity or construction year',()=>{
 for(const d of Object.values(LANDMARK_RESEARCH.buildings).filter(d=>d.status!=='documented')){
  assert.equal(d.apply,false);assert.equal(d.year,null);assert.equal(d.name,null);
 }
 for(const key of ['Freyberg Pool','Herd St Post & Telegraph building','Customhouse shed 1','Customhouse shed 2','Railway Station'])assert.equal(LANDMARK_RESEARCH.buildings[key].apply,false,key);
 assert.ok(!activeBuildings(1985).some(b=>b.name==='Central Library'));
 assert.ok(activeBuildings(1991).some(b=>b.name==='Central Library'));
});
