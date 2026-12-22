import {test} from 'node:test';
import assert from 'node:assert/strict';
import {activeBuildings} from '../src/lib/game/waterfrontLandmarks.js';
import {STREET_FITS,TERMINAL_DIMENSIONS,terminalFootprint} from '../src/lib/game/buildingFootprintCorrections.js';
import {buildingCatalogue,validFootprint} from '../src/lib/game/survey.js';
import {onLand} from '../src/lib/game/track.js';
import {footprintMetrics} from '../src/lib/game/footprintEditor.js';

test('street fits are valid and shared by the 1993 catalogue and live scene',()=>{
  const live=activeBuildings(1993),catalogue=buildingCatalogue(1993);
  for(const b of live.filter(b=>STREET_FITS[b.name])){
    assert.ok(validFootprint(b.pts),b.name);
    const draft=catalogue.find(c=>c.name===b.name);
    assert.deepEqual(draft.pts,b.pts,b.name);
    assert.match(draft.notes,b.fitNote?.startsWith('LINZ')?/LINZ \/ WCC/:/Street-aligned/);
  }
});
test('original terminal is 224m by 16.8m and lies on the historic wharf',()=>{
  const pts=terminalFootprint(),m=footprintMetrics(pts);
  assert.ok(Math.abs(m.length-TERMINAL_DIMENSIONS.length)<1e-6);
  assert.ok(Math.abs(m.width-TERMINAL_DIMENSIONS.width)<1e-6);
  for(let i=0;i<pts.length;i++){
    const a=pts[i],b=pts[(i+1)%pts.length];
    for(let j=0;j<=100;j++)assert.ok(onLand(a[0]+(b[0]-a[0])*j/100,a[1]+(b[1]-a[1])*j/100),'terminal edge off wharf');
  }
  for(const year of [1985,1993,1996])assert.deepEqual(activeBuildings(year).find(b=>b.name==='Overseas Passenger Terminal').pts,pts);
});
