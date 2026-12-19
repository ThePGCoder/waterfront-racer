import test from 'node:test';
import assert from 'node:assert/strict';
import { AERIAL } from '../src/lib/game/geodata.js';
import { px } from '../src/lib/game/track.js';
import { PHOTO_1993, PHOTO_BOUNDS, GRID_SIZE, columnLabel, columnIndex, gridAt, parseGrid, gridCells, pixelToWorld, worldToPixel, buildingCatalogue, validFootprint, normalizeRecord, exportSurvey, importSurvey, mergeCatalogue } from '../src/lib/game/survey.js';

test('survey and race use the same historical pixel calibration',()=>{
  for(const p of [[0,0],[AERIAL.width,AERIAL.height],[1600,1650],[2709.3,1793.2]]){
    assert.deepEqual(pixelToWorld(...p),px(...p));
    worldToPixel(...pixelToWorld(...p)).forEach((v,i)=>assert.ok(Math.abs(v-p[i])<1e-8));
  }
  assert.deepEqual(pixelToWorld(0,0),[PHOTO_1993.x,PHOTO_1993.z]);
  assert.deepEqual(pixelToWorld(AERIAL.width,AERIAL.height),[PHOTO_BOUNDS.maxX,PHOTO_BOUNDS.minZ]);
});
test('grid references are stable and invertible',()=>{
  for(let i=0;i<70;i++)assert.equal(columnIndex(columnLabel(i)),i);
  assert.equal(gridAt(-600,-1200).label,'A01');
  assert.equal(gridAt(-550,-1150).label,'B02');
  assert.equal(parseGrid(' k21 ').label,'K21');
  for(const c of gridCells(PHOTO_BOUNDS))assert.equal(gridAt(c.x+GRID_SIZE/2,c.z+GRID_SIZE/2).label,parseGrid(c.label).label);
});
test('catalogue maps every active 1993 building with distinct IDs and valid footprint',()=>{
  const c=buildingCatalogue();
  assert.equal(c.length,74);
  assert.equal(new Set(c.map(r=>r.id)).size,c.length);
  assert.equal(new Set(c.map(r=>r.sourceKey)).size,c.length);
  assert.ok(c.every(r=>validFootprint(r.pts)&&r.grid!=='Outside'));
});
test('correction export/import roundtrip and merge do not mutate game catalogue',()=>{
  const c=buildingCatalogue(), before=JSON.stringify(c);
  const r=normalizeRecord({...c[0],name:'Corrected name',geometry:'base',height:11,notes:'Period photograph'});
  const pin=normalizeRecord({id:'N-test',name:'New building',geometry:'pin',pts:[[50,50]]});
  const records=[r,pin], decoded=importSurvey(JSON.stringify(exportSurvey(records)));
  assert.deepEqual(decoded,records);
  const merged=mergeCatalogue(c,decoded);
  assert.equal(merged.length,c.length+1);
  assert.equal(merged[0].name,'Corrected name');
  assert.equal(merged[0].edited,true);
  assert.equal(JSON.stringify(c),before);
  assert.equal(pin.grid,'N26');
});
test('rejects overlapping, crossed, degenerate and duplicate footprints',()=>{
  for(const pts of [[[0,0],[12,12],[0,12],[8,0]],[[0,0],[1,1],[2,2]],[[0,0],[5,0],[5,5],[0,0]]]){
    assert.throws(()=>normalizeRecord({id:'invalid',pts,geometry:'base'}));
  }
  assert.ok(validFootprint([[0,0],[10,0],[10,10],[4,4],[0,10]]));
});
