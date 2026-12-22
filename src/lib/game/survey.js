// Shared coordinate system for the historical building survey. World metres
// match every Three.js scene object: +x east, +z south, y is elevation.
// The JPEG is downsampled; always use the ORIGINAL 4925 x 2871 calibration.
import { AERIAL, AERIAL88, COVER88 } from './geodata.js';
import { activeBuildings, LANDMARK_KINDS } from './waterfrontLandmarks.js';
import { locationContext } from './streetSurvey.js';
import { researchFor } from './landmarkResearch.js';
import { footprintMetrics } from './footprintEditor.js';
import { toLonLat } from './terrain.js';

const S=AERIAL.metresPerPx;
export const GRID_SIZE=50;
export const GRID_ORIGIN={x:-600,z:-1200};
export const SURVEY_VERSION=1;
export const SURVEY_STORAGE='w500-building-survey-v1';
export const PHOTO_1993={year:1993,url:'/aerial/wellington-1993.jpg',x:-AERIAL.v0*S,z:AERIAL.u0*S,w:AERIAL.width*S,h:AERIAL.height*S};
export const PHOTO_1988={year:1988,url:'/aerial/wellington-1988.jpg',x:(AERIAL88.vmin-AERIAL.v0)*S,z:-(AERIAL88.umin-AERIAL.u0)*S,w:(AERIAL88.umax-AERIAL88.umin)*S,h:(AERIAL88.vmax-AERIAL88.vmin)*S,coverage:COVER88};
export const boundsOfPhoto=p=>({minX:p.x,maxX:p.x+p.h,minZ:p.z-p.w,maxZ:p.z});
export const PHOTO_BOUNDS=boundsOfPhoto(PHOTO_1993), EXTENDED_BOUNDS={minX:PHOTO_BOUNDS.minX,maxX:Math.max(PHOTO_BOUNDS.maxX,boundsOfPhoto(PHOTO_1988).maxX),minZ:PHOTO_BOUNDS.minZ,maxZ:Math.max(PHOTO_BOUNDS.maxZ,boundsOfPhoto(PHOTO_1988).maxZ)};
export const worldToPixel=(x,z)=>[AERIAL.u0-z/S,AERIAL.v0+x/S];
export const pixelToWorld=(u,v)=>[(v-AERIAL.v0)*S,-(u-AERIAL.u0)*S];
export const round=(v,places=2)=>Number(v.toFixed(places));
export function columnLabel(i){if(i<0||!Number.isInteger(i))return '';let a='';for(i++;i>0;i=Math.floor((i-1)/26))a=String.fromCharCode(65+(i-1)%26)+a;return a;}
export function columnIndex(label){if(!/^[A-Z]+$/.test(label))return -1;let n=0;for(const c of label)n=n*26+c.charCodeAt(0)-64;return n-1;}
export function gridAt(x,z){
  const col=Math.floor((x-GRID_ORIGIN.x)/GRID_SIZE),row=Math.floor((z-GRID_ORIGIN.z)/GRID_SIZE);
  if(col<0||row<0)return null;
  const label=columnLabel(col)+String(row+1).padStart(2,'0');
  return {col,row,label,x:GRID_ORIGIN.x+col*GRID_SIZE,z:GRID_ORIGIN.z+row*GRID_SIZE,size:GRID_SIZE};
}
export function parseGrid(label){
  const match=String(label).trim().toUpperCase().match(/^([A-Z]{1,3})\s*0*([1-9]\d*)$/);if(!match)return null;
  const col=columnIndex(match[1]),row=Number(match[2])-1;
  if(col<0||row<0||col>100||row>100)return null;
  return gridAt(GRID_ORIGIN.x+col*GRID_SIZE+.1,GRID_ORIGIN.z+row*GRID_SIZE+.1);
}
export function pointInPhoto(x,z,photo=PHOTO_1993){
  const b=boundsOfPhoto(photo);
  return x>=b.minX&&x<=b.maxX&&z>=b.minZ&&z<=b.maxZ;
}
export function gridCells(bounds){
  const result=[], col0=Math.max(0,Math.floor((bounds.minX-GRID_ORIGIN.x)/GRID_SIZE)), row0=Math.max(0,Math.floor((bounds.minZ-GRID_ORIGIN.z)/GRID_SIZE));
  const col1=Math.ceil((bounds.maxX-GRID_ORIGIN.x)/GRID_SIZE),row1=Math.ceil((bounds.maxZ-GRID_ORIGIN.z)/GRID_SIZE);
  for(let row=row0;row<row1;row++)for(let col=col0;col<col1;col++)result.push(gridAt(GRID_ORIGIN.x+col*GRID_SIZE+.1,GRID_ORIGIN.z+row*GRID_SIZE+.1));
  return result;
}
export function ringForBuilding(b){
  if(b.pts)return b.pts.map(p=>[...p]);
  const [x,z,r]=b.oct;
  return Array.from({length:8},(_,i)=>{const a=Math.PI/8+i*Math.PI/4;return [round(x+Math.cos(a)*r),round(z+Math.sin(a)*r)];});
}
export function polygonArea(pts){
  return Math.abs(pts.reduce((s,p,i)=>{const n=pts[(i+1)%pts.length];return s+p[0]*n[1]-p[1]*n[0];},0)/2);
}
export function centroid(pts){
  if(!pts?.length)return null;if(pts.length===1)return [...pts[0]];
  let a=0,x=0,z=0;
  for(let i=0;i<pts.length;i++){const p=pts[i],q=pts[(i+1)%pts.length],s=p[0]*q[1]-q[0]*p[1];a+=s;x+=(p[0]+q[0])*s;z+=(p[1]+q[1])*s;}
  if(Math.abs(a)<1e-6)return [pts.reduce((s,p)=>s+p[0],0)/pts.length,pts.reduce((s,p)=>s+p[1],0)/pts.length];
  return [x/(3*a),z/(3*a)];
}
export function footprintBounds(pts){
  return {minX:Math.min(...pts.map(p=>p[0])),maxX:Math.max(...pts.map(p=>p[0])),minZ:Math.min(...pts.map(p=>p[1])),maxZ:Math.max(...pts.map(p=>p[1]))};
}
export function buildingCatalogue(year=1993,{research=true}={}){
  return activeBuildings(year,{research}).map((b,i)=>{
    const pts=ringForBuilding(b),c=centroid(pts),evidence=research?researchFor(b.name):null;
    return {id:'B'+String(i+1).padStart(3,'0'),sourceKey:b.name,name:b.name,height:b.h,style:b.style||'',pts,geometry:'base',hasDetailedModel:!!LANDMARK_KINDS[b.name],source:'existing-game',notes:b.fitNote||'',from:b.from??null,until:b.until??null,grid:gridAt(...c)?.label??'Outside',center:c,lean:b.lean??0,metrics:footprintMetrics(pts),address:evidence?.address??'',addressSource:evidence?.address?'modern-linz':'unknown',reviewStatus:'approximate',research:evidence,roof:'unknown',storeys:null,linzId:null,coordinate:toLonLat(...c),...locationContext(c)};
  });
}
// Reject crossed edges and duplicate vertices before handing a footprint to Three.js.
export function validFootprint(pts){
  if(pts.length<3||polygonArea(pts)<1||new Set(pts.map(p=>p.join(','))).size!==pts.length)return false;
  const orient=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  const onSeg=(a,b,c)=>Math.abs(orient(a,b,c))<1e-8&&c[0]>=Math.min(a[0],b[0])&&c[0]<=Math.max(a[0],b[0])&&c[1]>=Math.min(a[1],b[1])&&c[1]<=Math.max(a[1],b[1]);
  const intersects=(a,b,c,d)=>{
    const o1=orient(a,b,c),o2=orient(a,b,d),o3=orient(c,d,a),o4=orient(c,d,b);
    return (o1*o2<0&&o3*o4<0)||onSeg(a,b,c)||onSeg(a,b,d)||onSeg(c,d,a)||onSeg(c,d,b);
  };
  for(let i=0;i<pts.length;i++)for(let j=i+2;j<pts.length;j++){
    if(i===0&&j===pts.length-1)continue;
    if(intersects(pts[i],pts[(i+1)%pts.length],pts[j],pts[(j+1)%pts.length]))return false;
  }
  return true;
}
const approxPoint=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&Math.abs(p[0])<4000&&Math.abs(p[1])<4000;
export function normalizeRecord(input){
  if(!input||typeof input.id!=='string'||!input.id.trim())throw new Error('Missing survey reference.');
  const pts=(input.pts??[]).map(p=>{if(!approxPoint(p))throw new Error('Invalid footprint coordinate.');return p.map(v=>round(v));});
  const geometry=['base','roof','pin'].includes(input.geometry)?input.geometry:'base';
  if(geometry==='pin'&&pts.length!==1)throw new Error('A pin must have one coordinate.');
  if(pts.length>200)throw new Error('Too many footprint corners.');
  if(geometry!=='pin'&&!validFootprint(pts))throw new Error('Trace at least three distinct corners in order, without crossing edges.');
  const height=input.height==null||input.height===''?null:Number(input.height);
  if(height!==null&&(!Number.isFinite(height)||height<=0||height>500))throw new Error('Height must be between 0 and 500 m.');
  const c=centroid(pts),pixel=worldToPixel(...c);
  const year=v=>{if(v==null||v==='')return null;const n=Number(v);if(!Number.isInteger(n)||n<1800||n>2100)throw new Error('Enter a year between 1800 and 2100.');return n;};
  const from=year(input.from),until=year(input.until);
  if(from!==null&&until!==null&&from>until)throw new Error('The end year must be after the start year.');
  const storeys=input.storeys==null||input.storeys===''?null:Number(input.storeys);
  if(storeys!==null&&(!Number.isInteger(storeys)||storeys<1||storeys>150))throw new Error('Storeys must be a whole number from 1 to 150.');
  const address=String(input.address??'').trim().slice(0,250);
  const addressSource=address&&['modern-linz','historical-verified','manual'].includes(input.addressSource)?input.addressSource:address?'manual':'unknown';
  const reviewStatus=['approximate','confirmed','unidentified','modern-only','demolished'].includes(input.reviewStatus)?input.reviewStatus:'approximate';
  const roof=['unknown','flat','gable','hip','barrel','sawtooth','other'].includes(input.roof)?input.roof:'unknown';
  const metrics=geometry==='pin'?null:footprintMetrics(pts);
  return {id:input.id.slice(0,80),sourceKey:typeof input.sourceKey==='string'?input.sourceKey.slice(0,200):null,name:String(input.name??'').trim().slice(0,200)||'Unnamed building',height,style:String(input.style??'').slice(0,80),geometry,source:['1988','linz-modern'].includes(input.source)?input.source:'1993',address,addressSource,reviewStatus,roof,storeys,from,until,linzId:input.linzId==null?null:String(input.linzId).slice(0,100),metrics:metrics?{length:round(metrics.length),width:round(metrics.width),rotation:round(metrics.rotation,1),area:round(metrics.area)}:null,coordinate:toLonLat(...c).map(v=>round(v,7)),notes:String(input.notes??'').slice(0,2500),pts,center:c.map(v=>round(v)),grid:gridAt(...c)?.label??'Outside',area:geometry==='pin'?null:round(polygonArea(pts)),originalPixel:pixel.map(v=>round(v,1)),...locationContext(c)};
}
export function exportSurvey(records){
  return {schema:'waterfront-racer-building-survey',version:SURVEY_VERSION,referenceYear:1993,coordinateFrame:{units:'metres',axes:'x east, z south; y elevation',aerialOriginal:AERIAL,gridOrigin:GRID_ORIGIN,gridMetres:GRID_SIZE},records:records.map(normalizeRecord)};
}
export function importSurvey(value){
  const data=typeof value==='string'?JSON.parse(value):value;
  if(data?.schema!=='waterfront-racer-building-survey'||data.version!==SURVEY_VERSION||!Array.isArray(data.records)||data.records.length>1000)throw new Error('Choose a Waterfront Racer survey JSON file.');
  const rows=data.records.map(normalizeRecord);
  if(new Set(rows.map(r=>r.id)).size!==rows.length)throw new Error('Duplicate survey references.');
  return rows;
}
export function mergeCatalogue(catalogue,drafts){
  const byKey=new Map(drafts.filter(r=>r.sourceKey).map(r=>[r.sourceKey,r]));
  return [...catalogue.map(b=>byKey.has(b.sourceKey)?{...b,...byKey.get(b.sourceKey),edited:true}:b),...drafts.filter(r=>!r.sourceKey||!catalogue.some(b=>b.sourceKey===r.sourceKey)).map(r=>({...r,edited:true}))];
}
export function referenceText(record){
  const c=centroid(record.pts),[u,v]=worldToPixel(...c);
  return [[record.blockId,record.grid,record.id].filter(Boolean).join(' · ')+' — '+record.name,record.blockName?'Survey block: '+record.blockName:'',record.nearStreet?'Near: '+record.nearStreet+' (approximate)':'','World centre: x '+round(c[0])+' m, z '+round(c[1])+' m','1993 calibration pixel: u '+round(u,1)+', v '+round(v,1),record.address?'Address: '+record.address+' ('+record.addressSource+')':'',record.reviewStatus?'Review status: '+record.reviewStatus:'',record.metrics?'Dimensions: '+round(record.metrics.length,2)+' × '+round(record.metrics.width,2)+' m; long-axis rotation '+round(record.metrics.rotation,1)+'° clockwise from game east':'',record.from||record.until?'Historical range: '+(record.from??'unknown')+'–'+(record.until??'unknown'):'',record.height?'Height: '+record.height+' m':'Height: unknown','Outline: '+record.geometry+'; '+record.pts.map(p=>'['+p.map(n=>round(n)).join(', ')+']').join(', '),record.research?.name?'Documented site: '+record.research.name+' · '+record.research.address:'',record.research?.year?'Documented construction/opening: '+record.research.year:'',record.research?.modern?'Modern roof reference: LINZ '+record.research.modern.id+' · '+record.research.modern.angle+'° · '+record.research.modern.length+' × '+record.research.modern.width+' m (not historical ground footprint)':'',record.research?.source?'Historical source: '+record.research.source:'',record.notes?'Notes: '+record.notes:''].filter(Boolean).join('\n');
}
