// Geographic reference layers use exactly the same calibration as game terrain.
// LINZ building polygons are CURRENT roof outlines, not historic ground footprints.
import { GEO } from './geodata.js';
import { toLonLat } from './terrain.js';
const M_LAT=111132, M_LON=111320*Math.cos(GEO.origin.lat*Math.PI/180);
const cos=Math.cos(GEO.rot), sin=Math.sin(GEO.rot);
export {toLonLat};
export function fromLonLat(lon,lat){
  const x=(lon-GEO.origin.lon)*M_LON-GEO.t[0],z=(GEO.origin.lat-lat)*M_LAT-GEO.t[1];
  return [cos*x+sin*z,-sin*x+cos*z];
}
export function geographicBounds(b){
  const p=[[b.minX,b.minZ],[b.minX,b.maxZ],[b.maxX,b.minZ],[b.maxX,b.maxZ]].map(p=>toLonLat(...p));
  return [Math.min(...p.map(q=>q[0])),Math.min(...p.map(q=>q[1])),Math.max(...p.map(q=>q[0])),Math.max(...p.map(q=>q[1]))];
}
export function referenceCamera(cam){
  const center=toLonLat(cam.x,cam.z);
  // 512px Web Mercator tile convention, map world-north axis is rotated by GEO.rot.
  const metresPerTile=2*Math.PI*6378137*Math.cos(center[1]*Math.PI/180);
  return {center,zoom:Math.log2(metresPerTile/(512*cam.scale)),bearing:GEO.rot*180/Math.PI,pitch:0};
}
// Static Mapbox Streets fallback for browsers without WebGL. Preserve the
// same centre, bearing and metres/CSS pixel as the interactive reference.
export function staticStreetMapUrl(cam,width,height,token){
  const c=referenceCamera(cam),factor=Math.min(1,1280/Math.max(width,height));
  const w=Math.max(1,Math.round(width*factor)),h=Math.max(1,Math.round(height*factor));
  const zoom=Math.max(0,Math.min(22,c.zoom+Math.log2(factor)));
  const bearing=(c.bearing+360)%360;
  return 'https://api.mapbox.com/styles/v1/mapbox/streets-v12/static/'+
    c.center.map(v=>v.toFixed(7)).join(',')+','+zoom.toFixed(2)+','+bearing.toFixed(2)+',0/'+w+'x'+h+
    '?access_token='+encodeURIComponent(token);
}
const ROOT='https://services.arcgis.com/xdsHIIxuCWByZiCB/ArcGIS/rest/services/';
export const LINZ_SERVICES={
  buildings:{url:ROOT+'LINZ_NZ_Building_Outlines/FeatureServer/0/query',fields:'OBJECTID,building_id,name,capture_source_from,capture_source_to'},
  addresses:{url:ROOT+'LINZ_NZ_Addresses/FeatureServer/0/query',fields:'OBJECTID,address_id,full_address_number,full_road_name,full_address,unit'}
};
export function linzQuery(kind,b,offset=0){
  const s=LINZ_SERVICES[kind];
  if(!s)throw new Error('Unknown LINZ reference type.');
  if(b.maxX-b.minX>1600||b.maxZ-b.minZ>1600)throw new Error('Zoom closer before loading modern LINZ references (max 1.6 km across).');
  const params=new URLSearchParams({f:'geojson',where:'1=1',geometry:geographicBounds(b).join(','),geometryType:'esriGeometryEnvelope',inSR:'4326',outSR:'4326',spatialRel:'esriSpatialRelIntersects',outFields:s.fields,returnGeometry:'true',orderByFields:'OBJECTID ASC',resultRecordCount:'1000',resultOffset:String(offset)});
  return s.url+'?'+params;
}
const validCoord=p=>Array.isArray(p)&&p.length>=2&&p.slice(0,2).every(Number.isFinite)&&p[0]>=170&&p[0]<=180&&p[1]>=-48&&p[1]<=-34;
const world=p=>fromLonLat(p[0],p[1]).map(n=>Math.round(n*100)/100||0);
function ringToWorld(ring){
  if(!Array.isArray(ring)||ring.length<4||!ring.every(validCoord))return null;
  const out=[];
  for(const p of ring){const q=world(p);if(!out.length||q[0]!==out.at(-1)[0]||q[1]!==out.at(-1)[1])out.push(q);}
  if(out.length>1&&out[0][0]===out.at(-1)[0]&&out[0][1]===out.at(-1)[1])out.pop();
  return out.length>=3?out:null;
}
export function parseLinzGeoJSON(data,kind){
  if(data?.type!=='FeatureCollection'||!Array.isArray(data.features))throw new Error('Expected LINZ WGS84 GeoJSON.');
  const records=[],seen=new Set();
  for(const [i,f] of data.features.entries()){
    const p=f.properties??{},g=f.geometry;
    if(!g)continue;
    if(kind==='buildings'&&(g.type==='Polygon'||g.type==='MultiPolygon')){
      const polygons=g.type==='Polygon'?[g.coordinates]:g.coordinates;
      const id=String(p.building_id??p.OBJECTID??f.id??i);
      for(const [j,rings] of polygons.entries()){
        const outer=ringToWorld(rings[0]);if(!outer)continue;
        const key='LINZ-B-'+id+'-'+j;if(seen.has(key))continue;seen.add(key);
        const inner=rings.slice(1).map(ringToWorld).filter(Boolean);
        if(outer.some(q=>q.some(n=>Math.abs(n)>4000)))continue;
        records.push({id:key,linzId:id,name:String(p.name??'').trim()||'LINZ roof '+id,pts:outer,holes:inner,captureFrom:p.capture_source_from??null,captureTo:p.capture_source_to??null});
      }
    }else if(kind==='addresses'&&g.type==='Point'&&validCoord(g.coordinates)){
      const point=world(g.coordinates);if(point.some(n=>Math.abs(n)>4000))continue;
      const number=String(p.full_address_number??'').trim(),street=String(p.full_road_name??'').trim(),label=[number,street].filter(Boolean).join(' ')||String(p.full_address??'').trim();
      if(!label)continue;
      // Repeated units on a single address point don't create dozens of labels.
      const key=label+'|'+point.map(Math.round).join(',');if(seen.has(key))continue;seen.add(key);
      records.push({id:'LINZ-A-'+String(p.address_id??p.OBJECTID??f.id??i),number,street,label,point});
    }
  }
  return records;
}
export async function loadLinz(kind,b,{signal,fetcher=fetch}={}){
  let records=[],offset=0,partial=false;
  for(let page=0;page<4;page++){
    const res=await fetcher(linzQuery(kind,b,offset),{signal});
    if(!res.ok)throw new Error('LINZ service returned HTTP '+res.status+'.');
    const data=await res.json();if(data.error)throw new Error(data.error.message||'LINZ query failed.');
    const parsed=parseLinzGeoJSON(data,kind);
    records.push(...parsed);const count=data.features.length;
    if(count<1000&&!data.exceededTransferLimit&&!data.properties?.exceededTransferLimit)break;
    offset+=count;
    if(page===3)partial=true;
    if(!count)break;
  }
  const unique=new Map(records.map(r=>[r.id,r]));
  return {records:[...unique.values()],partial};
}
