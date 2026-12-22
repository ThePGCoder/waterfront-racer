import test from 'node:test';
import assert from 'node:assert/strict';
import { SURVEY_BLOCKS, SURVEY_STREETS, insideBlock, blockAt, distanceToStreet, nearestStreet, locationContext } from '../src/lib/game/streetSurvey.js';
import { buildingCatalogue, exportSurvey, importSurvey, normalizeRecord, gridAt, validFootprint, centroid, referenceText } from '../src/lib/game/survey.js';

test('street and block layer has stable unique references and valid polygons',()=>{
  assert.equal(new Set(SURVEY_STREETS.map(s=>s.id)).size,SURVEY_STREETS.length);
  assert.equal(new Set(SURVEY_BLOCKS.map(b=>b.id)).size,SURVEY_BLOCKS.length);
  const ids=new Set(SURVEY_STREETS.map(s=>s.id));
  for(const b of SURVEY_BLOCKS){
    assert.ok(validFootprint(b.pts),b.id);
    assert.ok(insideBlock(centroid(b.pts),b.pts),b.id);
    assert.ok(b.streetIds.every(id=>ids.has(id)),b.id);
  }
  for(const s of SURVEY_STREETS)assert.ok(s.pts.length>=2&&s.pts.flat().every(Number.isFinite));
});
test('street-aligned blocks distinguish adjacent city areas, wharves and 1988 extension',()=>{
  assert.equal(blockAt(-140,-640).id,'Q-02');
  assert.equal(blockAt(-141,-568).id,'Q-03');
  assert.equal(blockAt(0,-450).id,'W-02');
  assert.equal(blockAt(-78,-350).id,'W-03');
  assert.equal(blockAt(-12,-120).id,'W-04');
  assert.equal(blockAt(-135,90).id,'C-01');
  assert.equal(blockAt(511,278).id,'E-01');
  assert.equal(blockAt(511,278,false),null);
  assert.equal(blockAt(220,-440),null);
  for(let x=-300;x<1050;x+=5)for(let z=-1180;z<700;z+=5){
    assert.ok(SURVEY_BLOCKS.filter(b=>insideBlock([x,z],b.pts)).length<=1,`Overlapping blocks at ${x},${z}`);
  }
});
test('street lookup distinguishes nearby streets from harbour and earlier-only data',()=>{
  assert.equal(distanceToStreet([3,4],[[0,0],[10,0]]),4);
  assert.equal(nearestStreet([-68,-130],true,20).name,'Jervois Quay');
  assert.equal(nearestStreet([511,310],true,20).name,'Herd Street');
  assert.equal(nearestStreet([511,310],false,20),null);
  assert.equal(nearestStreet([220,-300]),null);
});
test('all existing buildings have named context while legacy grid and export remain stable',()=>{
  const catalogue=buildingCatalogue(1993);
  assert.equal(catalogue.length,74);
  assert.ok(catalogue.every(b=>(b.blockId||b.research?.apply&&b.nearStreet)&&b.grid===gridAt(...b.center).label));
  const bond=catalogue.find(r=>r.name==='Harbour Board Bond Store');
  assert.equal(bond.blockId,'W-03');
  const old=normalizeRecord({id:'old',name:'Warehouse',pts:[[25,-330],[28,-330],[28,-340],[25,-340]],geometry:'base'});
  const payload=exportSurvey([old]);
  // Simulate the old version-1 file without the new contextual fields.
  delete payload.records[0].blockId;delete payload.records[0].blockName;delete payload.records[0].nearStreet;
  const rebuilt=importSurvey(payload)[0];
  assert.equal(rebuilt.blockId,'W-03');
  assert.equal(rebuilt.grid,old.grid);
  assert.deepEqual(rebuilt.pts,old.pts);
  assert.match(referenceText(rebuilt),/W-03/);
  assert.deepEqual(locationContext(bond.center).blockId,bond.blockId);
});
