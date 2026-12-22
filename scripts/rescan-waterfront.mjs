// Offline reproducible spatial match. Input: WGS84 GeoJSON exports from LINZ
// Buildings, Addresses, Roads and WCC operative heritage schedule. See docs.
import fs from 'node:fs';
import {parseLinzGeoJSON,fromLonLat} from '../src/lib/game/surveyReference.js';
import {buildingCatalogue,centroid,footprintBounds,polygonArea} from '../src/lib/game/survey.js';
import {footprintMetrics} from '../src/lib/game/footprintEditor.js';
import {pointInPoly,onLand} from '../src/lib/game/track.js';
import {streetCrossings,nearestStreetAxis} from '../src/lib/game/streetReview.js';
const [folder='/tmp',out='src/lib/game/landmarkResearchData.js']=process.argv.slice(2);
const read=k=>JSON.parse(fs.readFileSync(folder+'/w500-'+k+'.json'));
const roofs=parseLinzGeoJSON(read('buildings'),'buildings');
const addresses=parseLinzGeoJSON(read('addresses'),'addresses');
const heritage=read('heritage').features.map(f=>({name:f.properties.Name,address:f.properties.FullAddress,ref:String(f.properties.DPRef),pt:fromLonLat(...f.geometry.coordinates)}));
const round=(x,d=1)=>Number(x.toFixed(d)), pt=p=>p.map(n=>round(n,2));
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const bounds=footprintBounds;
const overlaps=(a,b)=>a.minX<=b.maxX&&a.maxX>=b.minX&&a.minZ<=b.maxZ&&a.maxZ>=b.minZ;
const within=(p,r)=>pointInPoly(...p,r.pts)&&!r.holes.some(h=>pointInPoly(...p,h));
const items=roofs.map(r=>({...r,b:bounds(r.pts),center:centroid(r.pts),area:polygonArea(r.pts)}));
// Sample shared area at 2m spacing, not nearest-address guessing. Scores
// are candidates only: camera tilt/redevelopment make a low score ambiguous.
function intersection(a,b){
 const box=bounds(a), r=b.b;
 if(!overlaps(box,r))return 0;
 let n=0;for(let x=Math.max(box.minX,r.minX)+1;x<Math.min(box.maxX,r.maxX);x+=2)
  for(let z=Math.max(box.minZ,r.minZ)+1;z<Math.min(box.maxZ,r.maxZ);z+=2)
   if(pointInPoly(x,z,a)&&within([x,z],b))n++;
 return n*4;
}
function matchRoof(r){
 const a=addresses.filter(a=>within(a.point,r)).sort((a,b)=>dist(a.point,r.center)-dist(b.point,r.center));
 if(a.length)return [...new Map(a.map(a=>[a.label,a.label])).values()].slice(0,6);
 return addresses.map(a=>({...a,d:dist(a.point,r.center)})).filter(a=>a.d<30).sort((a,b)=>a.d-b.d).slice(0,2).map(a=>a.label+' (nearby)');
}
const H=n=>'https://www.heritage.org.nz/list-details/'+n+'/Listing';
const curated={
 'Michael Fowler Centre':[3427106,'Michael Fowler Centre','111 Wakefield Street',1983,'https://archivesonline.wcc.govt.nz/nodes/view/936381',false,'The archival opening date and current address are verified; retain the custom auditorium shape.'],
 'Central Library':[3456756,'Wellington Central Library','65 Victoria Street',1991,H(9761),false,'Opened in 1991; do not show this modern library in earlier race years. The current roof has later alterations.'],
 'NZ Post House':[5129048,'New Zealand Post Office Headquarters','7 Waterloo Quay',1971,'https://wellington.govt.nz/~/media/your-council/plans-policies-and-bylaws/district-plan/changes/completed-variations/files/var11att-section32.pdf',false,'Tower and podium have different outlines; retain the tower model until the original ground plan is checked.'],
 'Wakefield tower':[5125665,'Hyams Building (former)','118–120 Wakefield Street',null,null,false,'WCC heritage point and numbered address match this site; construction and historic massing need checking.'],
 'Customhouse office':[5125734,'New Zealand Insurance Building (former)','131–133 Featherston Street',null,null,false,'WCC heritage point and numbered address match; historic massing needs checking.'],
 'Red roof 2':[5125989,'Dominion Farmers’ Institute (former)','110–118 Featherston Street',1917,H(1359),false,'The original 1917 structure was partly redeveloped and connected to a new building in 1985; modern roof cannot establish the original massing.'],

 'AMP Building':[5124936,'AMP Society Building','86–90 Customhouse Quay',1928,H(209),true],
 'Railway Station':[5123084,'Wellington Railway Station','2 Bunny Street',1937,H(1452),false,'Full roof has wings; retain the original station massing until a historic ground plan is traced.'],
 'Hotel Waterloo':[5122012,'Hotel Waterloo','29 Waterloo Quay',1937,'https://wellingtoncityheritage.org.nz/~/media/heritage/buildings/pdf-reports/338-28-waterloo-quay-waterloo-hotel-1936-public-report-2015.ashx',true],
 'Shed 21':[3457149,'Wellington Harbour Board Shed 21','28 Waterloo Quay',1910,H(237),true],
 'Queens Wharf retail shed':[3457143,'Wellington Harbour Board Shed 7','1 Queen’s Wharf',1896,H(1446),true],
 'Customhouse shed 1':[3457147,'Wellington Harbour Board Shed 11','41 Customhouse Quay',1905,H(235),false,'Modern surveyed shed lies too close to the current schematic race line; retain the playable historic trace pending route reconciliation.'],
 'Customhouse shed 2':[3457148,'Wellington Harbour Board Shed 13','37 Customhouse Quay',1905,H(236),false,'Modern surveyed shed lies too close to the current schematic race line; retain the playable historic trace pending route reconciliation.'],
 'Harbour Board Bond Store':[3456764,'Wellington Harbour Board Head Office and Bond Store','3 Jervois Quay',1892,H(234),true],
 'Customhouse block':[5125972,'Government Life Insurance Head Office','50–64 Customhouse Quay',1939,H(3618),true],
 'Hunter St brick':[3456881,'Huddart Parker Building','2–6 Jervois Quay',1924,'https://wellingtoncityheritage.org.nz/~/media/heritage/buildings/pdf-reports/155-2-6-jervious-quay-huddart-parker-building-1923-public-report-2015.ashx',true],
 'Town Hall':[3426670,'Wellington Town Hall','101 Wakefield Street',1904,'https://archivesonline.wcc.govt.nz/nodes/view/935872',true],
 'City Gallery block':[3456459,'City Gallery (former Central Library)','25 Harris Street',1940,'https://archivesonline.wcc.govt.nz/nodes/view/940709',true],
 'Wellington Free Ambulance':[5125902,'Wellington Free Ambulance Building','5–9 Cable Street',1933,H(3644),true],
 'Odlins Building':[5124892,'Odlins Building','11–21 Cable Street',1907,H(7418),true],
 'Shed 22':[5125663,'Shed 22','23 Cable Street',1907,'https://wellington.govt.nz/-/media/recreation/enjoy-the-outdoors/walks-and-walkways/files/heritage-trails/maritimetrail.pdf',true],
 'Queens Wharf shed (stem)':[3456765,'Shed 5','Queens Wharf',1887,'https://shed5.co.nz/about',true],
 'Featherston towers':[5124957,'Investment Centre (former)','20 Ballance / Whitmore / Featherston Streets',null,null,false,'Roof covers a complex; not enough evidence for original tower massing.'],
 'Featherston 2':[5124958,'Investment Centre (former)','Ballance / Whitmore / Featherston Streets',null,null,false,'Roof covers a complex; not enough evidence for original tower massing.'],
 'Embassy Theatre':[3566477,'De Luxe / Embassy Theatre','9–11 Kent Terrace',1924,H(7500),true],
 'Herd St Post & Telegraph building':[5128188,'Post and Telegraph Building','22 Herd Street',1940,H(7419),false,'Built 1938–40. Modern outline and 1988 image disagree locally; modern outline is off the game landmask.'],
 'Freyberg Pool':[5128238,'Freyberg Pool','139 Oriental Parade',1963,H(9440),false,'1988 alignment offset: the modern outline falls in game water; keep the aerial position.'],
 'Royal Port Nicholson Yacht Club':[5128246,'Royal Port Nicholson Yacht Club clubhouse','103 Oriental Parade',null,null,false,'Site verified, building-era and 1988 alignment need checking.'],
 'Clyde Quay boatsheds east':[5120441,'Clyde Quay boat sheds (38–49 modern reference)','103 Oriental Parade',null,null,false,'A group of historic boatsheds, not a verified one-to-one footprint match.'],
 'Clyde Quay boatsheds west':[5122965,'Clyde Quay boat sheds (14–27 modern reference)','103 Oriental Parade',null,null,false,'A group of historic boatsheds, not a verified one-to-one footprint match.'],
 "St Gerard's Church and Monastery":[3566373,"St Gerard’s Church and Monastery",'73–75 Hawker Street',null,null,false,'Combined church and monastery site; modern outline is off the historical game landmask.'],
};
const roadFeatures=read('roads').features;
const roads=[];
for(const f of roadFeatures){
 const name=f.properties.full_road_name;
 if(!name||!f.geometry)continue;
 const parts=f.geometry.type==='LineString'?[f.geometry.coordinates]:f.geometry.coordinates;
 for(let i=0;i<parts.length;i++){
  // Decimate sub-metre vertices; retain bends. Only keep segments inside
  // the waterfront study envelope, not entire regional roads.
  const coords=parts[i].map(p=>pt(fromLonLat(...p)));let seg=[];
  const flush=()=>{if(seg.length>1)roads.push({id:'road-'+f.properties.OBJECTID+'-'+i+'-'+roads.length,name,pts:seg,approx:false});seg=[];};
  for(const p of coords){
   if(p[0]<-380||p[0]>1130||p[1]<-1190||p[1]>750){flush();continue;}
   if(!seg.length||dist(p,seg.at(-1))>=2)seg.push(p);
  }flush();
 }
}
const catalog=new Map();for(const y of [1985,1988,1990,1993,1995,1996])for(const r of buildingCatalogue(y,{research:false}))catalog.set(r.sourceKey,r);
const data={};
for(const [key,b] of catalog){
 const c=b.center, ba=polygonArea(b.pts), candidates=items.filter(r=>dist(c,r.center)<100&&r.area>20).map(r=>({r,overlap:intersection(b.pts,r)})).filter(x=>x.overlap>8).sort((a,b)=>b.overlap-a.overlap).slice(0,3);
 const info=curated[key], confirmed=info&&items.find(r=>r.linzId===String(info[0]));
 let best=confirmed||candidates[0]?.r;
 const metric=best?footprintMetrics(best.pts):null;
 const modern=best?{id:best.linzId,pts:best.pts,holes:best.holes,center:pt(best.center),length:round(metric.length),width:round(metric.width),angle:round(metric.rotation),addresses:matchRoof(best),overlap:round(Math.min(100,intersection(b.pts,best)/ba*100)),shift:round(dist(c,best.center)),captureFrom:best.captureFrom,captureTo:best.captureTo}:null;
 const nearbyHeritage=heritage.filter(h=>dist(h.pt,c)<45).sort((a,b)=>dist(a.pt,c)-dist(b.pt,c)).slice(0,3).map(h=>({name:h.name,address:h.address,ref:h.ref,distance:round(dist(h.pt,c))}));
 const street=nearestStreetAxis(c,roads),crossings=streetCrossings(b.pts,roads).map(h=>({name:h.name,metres:round(h.metres)}));
 const apply=Boolean(info?.[5]&&confirmed&&confirmed.pts.every(p=>onLand(...p))&&!streetCrossings(confirmed.pts,roads).length);
 data[key]={status:confirmed?'documented':modern?'candidate':'unmatched',name:info?.[1]??null,address:info?.[2]??null,year:info?.[3]??null,source:info?.[4]??null,apply,note:info?.[6]??(confirmed?'Documentary identity and LINZ location agree; compared the surviving roof mass with the period aerial.':'Modern spatial candidate only; construction/demolition dates and identity not established.'),modern,nearbyHeritage,street:street?{name:street.name,angle:round(street.angle),distance:round(street.distance)}:null,crossings,alternatives:confirmed?[]:candidates.slice(1).map(({r,overlap})=>({id:r.linzId,addresses:matchRoof(r),overlap:round(Math.min(100,overlap/ba*100))}))};
}
const report={meta:{date:'2026-12-23',buildings:roofs.length,addresses:addresses.length,heritage:heritage.length,roads:roadFeatures.length,scope:'Waterfront and surrounding central Wellington; WGS84 modern reference only'},buildings:data,roads};
fs.writeFileSync(out,'// Generated by scripts/rescan-waterfront.mjs. Modern LINZ data (CC BY 4.0); heritage register WCC.\nexport const LANDMARK_RESEARCH = '+JSON.stringify(report)+';\n');
console.log(Object.keys(data).length,'records,',Object.values(data).filter(d=>d.apply).length,'corrections,',roads.length,'road fragments');
