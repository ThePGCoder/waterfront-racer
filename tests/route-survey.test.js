import test from 'node:test';
import assert from 'node:assert/strict';
import { YEARS, Track, pointInPoly } from '../src/lib/game/track.js';
import { WATER, WATER88, AERIAL_BOUNDS } from '../src/lib/game/geodata.js';
import { ROUTE_GROUPS, visibleRouteGroups, routeForYear, pathForPoints, routeLength, gameRouteGroups } from '../src/lib/game/routeSurvey.js';
test('all actual event years are represented and 1995 is not invented',()=>{
  assert.deepEqual(ROUTE_GROUPS.flatMap(r=>r.years),YEARS);
  assert.equal(routeForYear(1995),undefined);
  assert.equal(visibleRouteGroups('all').length,4);
  assert.deepEqual(visibleRouteGroups('none'),[]);
  for (const year of YEARS) assert.equal(visibleRouteGroups(String(year)).length,1);
  assert.notEqual(routeForYear(1996),routeForYear(1993));
});
test('route hypotheses are closed, finite and reasonably sampled in game metres',()=>{
  for(const route of ROUTE_GROUPS){
    assert.ok(route.points.length>50);
    const length=routeLength(route.points);
    assert.ok(length>1700&&length<3800);
    assert.ok(pathForPoints(route.points).startsWith('M'));
    assert.ok(pathForPoints(route.points).endsWith('Z'));
    for(let i=0;i<route.points.length;i++){
      const a=route.points[i],b=route.points[(i+1)%route.points.length];
      assert.ok(a.every(Number.isFinite));
      const d=Math.hypot(b[0]-a[0],b[1]-a[1]);
      assert.ok(d>0.01&&d<50);
      // Sample at <=2m intervals on the historical land mask. This verifies
      // the route doesn't simply draw across water, not that it is a certified course.
      const steps=Math.ceil(d/2);
      for(let j=0;j<=steps;j++){
        const x=a[0]+(b[0]-a[0])*j/steps,z=a[1]+(b[1]-a[1])*j/steps;
        assert.ok(!(x<AERIAL_BOUNDS.maxX?WATER:WATER88).some(p=>pointInPoly(x,z,p)),route.id+' over water at '+x+','+z);
      }
    }
  }
});
test('compare mode uses the exact existing sampled game layouts',()=>{
  const all=gameRouteGroups('all');
  assert.equal(all.length,3);
  for(const r of all){
    const track=new Track(r.id);
    assert.equal(track.length,r.length);
    assert.deepEqual(r.points,track.samples.filter((_,i)=>i%3===0).map(p=>[p.x,p.z]));
  }
  assert.deepEqual(gameRouteGroups(1996).map(r=>r.id),['revised']);
});
