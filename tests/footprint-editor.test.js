import test from 'node:test';
import assert from 'node:assert/strict';
import {moveOutline,rotateOutline,moveCorner,insertCorner,angleDelta,rotationHandle,footprintMetrics,shortestAxisTurn} from '../src/lib/game/footprintEditor.js';
import {centroid,polygonArea,validFootprint,normalizeRecord,importSurvey,exportSurvey} from '../src/lib/game/survey.js';
import {fromLonLat,toLonLat,geographicBounds,referenceCamera,linzQuery,parseLinzGeoJSON,loadLinz} from '../src/lib/game/surveyReference.js';
const pts=[[0,0],[40,0],[40,20],[0,20]],c=[20,10];
const near=(a,b,t=1e-5)=>assert.ok(Math.abs(a-b)<t,`${a} versus ${b}`);
test('move all corners, keep area and orientation',()=>{
  const moved=moveOutline(pts,125,-40);
  assert.deepEqual(centroid(moved),[145,-30]);
  assert.deepEqual(pts,[[0,0],[40,0],[40,20],[0,20]]);
  near(polygonArea(moved),800);near(footprintMetrics(moved).rotation,0);
});
test('rotate around centre, maintain dimensions and clockwise axis',()=>{
  const rotated=rotateOutline(pts,c,37);
  centroid(rotated).forEach((v,i)=>near(v,c[i]));
  const m=footprintMetrics(rotated);near(m.length,40);near(m.width,20);near(m.rotation,37);near(polygonArea(rotated),800);
  near(shortestAxisTurn(170,10),20);near(shortestAxisTurn(10,170),-20);
  near(angleDelta([20,-20],[50,10],c),90);assert.ok(rotationHandle(pts,c,1)[1]<0);
});
test('corner move and insertion preserve original vertices and reject crossing',()=>{
  const moved=moveCorner(pts,0,[-5,-5]);assert.deepEqual(moved[0],[-5,-5]);assert.ok(validFootprint(moved));
  const inserted=insertCorner(pts,0,[20,0]);assert.equal(inserted.length,5);assert.ok(validFootprint(inserted));
  assert.equal(validFootprint(moveCorner(pts,1,[-10,10])),false);
});
test('survey metadata persists and legacy v1 drafts remain valid',()=>{
  const record=normalizeRecord({id:'B001',name:'Example',pts,address:'25 Cable Street',addressSource:'modern-linz',source:'linz-modern',linzId:'LINZ-B-1-0',roof:'gable',storeys:3,from:1985,until:1996,reviewStatus:'approximate',height:14,geometry:'roof'});
  assert.deepEqual(importSurvey(exportSurvey([record])),[record]);assert.equal(record.metrics.length,40);assert.equal(record.metrics.width,20);
  assert.equal(record.addressSource,'modern-linz');assert.equal(record.source,'linz-modern');assert.equal(record.roof,'gable');
  const legacy=importSurvey({schema:'waterfront-racer-building-survey',version:1,records:[{id:'old',name:'old',pts}]})[0];assert.equal(legacy.reviewStatus,'approximate');assert.equal(legacy.from,null);
  assert.throws(()=>normalizeRecord({...record,from:1999,until:1993}),/end year/);
  assert.throws(()=>normalizeRecord({...record,storeys:1.5}),/Storeys/);
});
test('geo transform and Mapbox camera align to game coordinates',()=>{
  for(const p of [[0,0],[610,290],[45,-995],[-200,140]])fromLonLat(...toLonLat(...p)).forEach((n,i)=>near(n,p[i]));
  const b=geographicBounds({minX:0,maxX:50,minZ:0,maxZ:50});assert.ok(b[0]<b[2]&&b[1]<b[3]);
  const camera=referenceCamera({x:20,z:10,scale:1});assert.deepEqual(camera.center,toLonLat(20,10));near(referenceCamera({x:20,z:10,scale:.5}).zoom-camera.zoom,1);
  const url=new URL(linzQuery('buildings',{minX:0,maxX:50,minZ:0,maxZ:50},1000));assert.equal(url.searchParams.get('outSR'),'4326');assert.equal(url.searchParams.get('resultOffset'),'1000');
  assert.throws(()=>linzQuery('addresses',{minX:0,maxX:2000,minZ:0,maxZ:50}),/Zoom closer/);
});
const ring=p=>[...p,p[0]].map(q=>toLonLat(...q));
const polygon={type:'Feature',properties:{building_id:42,name:'Example'},geometry:{type:'Polygon',coordinates:[ring(pts),ring([[5,5],[10,5],[10,10],[5,10]])]}};
const address={type:'Feature',properties:{address_id:12,full_address_number:'25',full_road_name:'Cable Street'},geometry:{type:'Point',coordinates:toLonLat(20,10)}};
const collection=features=>({type:'FeatureCollection',features});
test('LINZ polygon holes, multipolygon parts and address labels',()=>{
  const [r]=parseLinzGeoJSON(collection([polygon]),'buildings');assert.deepEqual(r.pts,pts);assert.equal(r.holes.length,1);
  const multi={...polygon,geometry:{type:'MultiPolygon',coordinates:[polygon.geometry.coordinates,[ring(moveOutline(pts,100,50))]]}};
  assert.equal(parseLinzGeoJSON(collection([multi]),'buildings').length,2);
  const [a]=parseLinzGeoJSON(collection([address,address]),'addresses');assert.equal(a.label,'25 Cable Street');assert.deepEqual(a.point,[20,10]);assert.equal(parseLinzGeoJSON(collection([address,address]),'addresses').length,1);
  assert.throws(()=>parseLinzGeoJSON({},'buildings'),/GeoJSON/);
});
test('LINZ fetch pagination and service error handling',async()=>{
  const bounds={minX:0,maxX:100,minZ:0,maxZ:100};let calls=0;
  const result=await loadLinz('buildings',bounds,{fetcher:async url=>{calls++;const offset=new URL(url).searchParams.get('resultOffset');return {ok:true,json:async()=>offset==='0'?{...collection([polygon]),exceededTransferLimit:true}:collection([polygon])};}});
  assert.equal(calls,2);assert.equal(result.records.length,1);assert.equal(result.partial,false);
  await assert.rejects(loadLinz('addresses',bounds,{fetcher:async()=>({ok:false,status:503})}),/HTTP 503/);
});


test('static street fallback uses the same calibrated camera and caps image size',async()=>{
  const {staticStreetMapUrl,referenceCamera}=await import('../src/lib/game/surveyReference.js');
  const cam={x:-100,z:-400,scale:.7};
  const url=new URL(staticStreetMapUrl(cam,1600,800,'pk.test'));
  assert.match(url.pathname,/1280x640$/);
  const args=url.pathname.split('/').at(-2).split(',').map(Number);
  const c=referenceCamera(cam);
  assert.ok(Math.abs(args[0]-c.center[0])<1e-6&&Math.abs(args[1]-c.center[1])<1e-6);
  assert.ok(Math.abs(args[2]-c.zoom-Math.log2(.8))<.006);
  assert.equal(url.searchParams.get('access_token'),'pk.test');
});
