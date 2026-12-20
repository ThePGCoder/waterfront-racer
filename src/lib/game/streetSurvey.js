// Named reference layer drawn in the existing 1993 aerial world frame.
// These are working visual survey areas, NOT legal parcel lines, race lines,
// or road reserves. Road names checked against period archive indexes and
// waterfront heritage records; locations traced on the supplied photos.
import { STREETS } from './geodata.js';

const street=(id,name,pts,extra={})=>({id,name,pts,year:1993,...extra});
const quayAt=z=>{
  const p=STREETS.jervois;
  for(let i=1;i<p.length;i++)if(z<=p[i-1][1]&&z>=p[i][1]){
    const a=p[i-1],b=p[i],t=(z-a[1])/(b[1]-a[1]);return [a[0]+(b[0]-a[0])*t,z];
  }
  return [...(z>p[0][1]?p[0]:p.at(-1))];
};
const quayBetween=(a,b)=>[quayAt(a),...STREETS.jervois.filter(p=>p[1]<a&&p[1]>b),quayAt(b)];
const quayNorth=quayBetween(-398,-784).reverse();
const quaySouth=quayBetween(160,-398).reverse();
const cable93=STREETS.cable.filter(p=>p[0]<=435.41);

// Side streets' visible central-city sections, west-to-east.
// Cross-street endpoints at the main quay are shared by block boundaries.
const cross=[
  street('whitmore','Whitmore Street',[[-208,-1030],[-162,-960],[-105,-878],[-48,-796],quayAt(-755)]),
  street('ballance','Ballance Street',[[-155,-782],[-140,-777],[-95,-766],[-65,-756],quayAt(-736)],{approx:true}),
  street('waring','Waring Taylor Street',[[-253,-750],[-178,-722],[-110,-695],quayAt(-670)]),
  street('johnston','Johnston Street',[[-270,-665],[-184,-638],[-125,-620],quayAt(-594)]),
  street('brandon','Brandon Street',[[-278,-591],[-196,-565],[-148,-548],quayAt(-532)]),
  street('panama','Panama Street',[[-297,-522],[-206,-491],[-161,-476],quayAt(-461)]),
  street('grey','Grey Street',[[-302,-450],[-209,-424],[-156,-409],quayAt(-398)]),
  street('hunter','Hunter Street',[[-280,-352],[-210,-320],[-155,-300],quayAt(-285)]),
  street('willeston','Willeston Street',[[-245,-211],[-178,-188],[-121,-168],quayAt(-155)]),
  street('harris','Harris Street',[[-277,-103],[-199,-80],[-121,-51],quayAt(-24)]),
];

export const SURVEY_STREETS=[
  street('bunny','Bunny Street',[[0,-1028],[49,-995],[116,-960]]),
  street('waterloo','Waterloo Quay',[[0,-784],[35,-840],[74,-902],[116,-961],[159,-1025],[207,-1101],[248,-1175]]),
  street('customhouse','Customhouse Quay',quayNorth),
  street('jervois','Jervois Quay',quaySouth),
  street('cable','Cable Street',cable93),
  ...cross,
  street('featherston','Featherston Street',[[29,-1002],[-29,-926],[-84,-853],[-140,-777],[-178,-722],[-184,-638],[-196,-565],[-206,-491],[-209,-424],[-210,-320]],{approx:true}),
  street('lambton','Lambton Quay',[[-187,-1125],[-211,-1037],[-249,-957],[-256,-871],[-253,-750],[-270,-665],[-278,-591],[-297,-522],[-302,-450],[-280,-352],[-238,-257]],{approx:true}),
  street('willis','Willis Street',[[-238,-257],[-249,-205],[-272,-129],[-299,-55],[-317,8],[-343,83]],{approx:true}),
  street('victoria','Victoria Street',[[-213,-320],[-235,-242],[-258,-164],[-277,-103],[-284,-49],[-270,23],[-225,83]],{approx:true}),
  street('wakefield','Wakefield Street',[[-268,60],[-207,115],[-158,160],[-101,200],[-43,240],[10,280],[67,324],[115,355],[175,383],[245,412],[315,440],[392,466],[435,486]]),
  street('taranaki','Taranaki Street',[[89,230],[66,281],[36,351],[5,423],[-29,500],[-61,566]]),
  street('cuba','Cuba Street',[[-139,179],[-168,246],[-199,315],[-232,396],[-261,469]],{approx:true}),
  street('tory','Tory Street',[[268,323],[248,374],[221,439],[191,506],[166,569]],{approx:true}),
  street('barnett','Barnett Street',[[369,349],[382,302],[393,260]],{approx:true}),
  street('herd','Herd Street',[[448,309],[484,307],[534,310],[575,324],[613,354]],{year:1988,approx:true}),
  street('chaffers','Chaffers Street',[[382,444],[400,397],[419,352],[437,317]],{year:1988,approx:true}),
  street('cable-east','Cable Street (east)',[[435,370],[476,380],[528,390],[575,397],[630,402]],{year:1988,approx:true}),
  street('oriental','Oriental Parade',[[630,402],[680,399],[762,402],[849,400],[904,392],[946,371]],{year:1988}),
];

const area=(id,name,pts,streetIds,extra={})=>({id,name,pts,streetIds,year:1993,...extra});
// Main commercial blocks from the Featherston intersection to the quays.
// Use the same cross-street traces and quay points on both adjoining blocks.
// The result is a street-aligned index, not an invented cadastral survey.
const cityBlocks=[];
const pairs=[
  ['Q-01','Ballance – Waring Taylor','ballance','waring'],
  ['Q-02','Waring Taylor – Johnston','waring','johnston'],
  ['Q-03','Johnston – Brandon','johnston','brandon'],
  ['Q-04','Brandon – Panama','brandon','panama'],
  ['Q-05','Panama – Grey','panama','grey'],
  ['Q-06','Grey – Hunter','grey','hunter'],
  ['Q-07','Hunter – Willeston','hunter','willeston'],
  ['Q-08','Willeston – Harris','willeston','harris']
];
for(const [id,name,n,s] of pairs){
  const north=cross.find(r=>r.id===n).pts.slice(id==='Q-08'?0:1);
  const south=cross.find(r=>r.id===s).pts.slice(id==='Q-07'||id==='Q-08'?0:1);
  const edge=quayBetween(south.at(-1)[1],north.at(-1)[1]).reverse();
  cityBlocks.push(area(id,name,[...north,...edge.slice(1,-1),...[...south].reverse(),...(id==='Q-07'?[[-238,-257]]:id==='Q-08'?[[-258,-164]]:[])],[n,s,id==='Q-07'||id==='Q-08'?'victoria':'featherston',id==='Q-06'||id==='Q-07'||id==='Q-08'?'jervois':'customhouse']));
}

export const SURVEY_BLOCKS=[
  ...cityBlocks,
  area('N-04','Whitmore – Ballance / city offices',[[-140,-777],[-95,-766],[-65,-756],quayAt(-736),quayAt(-755),[-48,-796],[-105,-878],[-140,-830]],['whitmore','ballance','featherston'],{approx:true}),
  area('N-01','Railway Station & Bunny Street',[[20,-1165],[179,-1165],[226,-1090],[170,-1026],[116,-960],[52,-1002],[0,-1040]],['waterloo','bunny'],{approx:true}),
  area('N-02','Waterloo Quay – Post House',[[52,-1002],[116,-960],[74,-902],[35,-840],[0,-784],[-43,-805],[-53,-851],[-19,-930]],['waterloo','featherston']),
  area('N-03','Railway wharves & Shed 21',[[116,-960],[188,-930],[180,-893],[156,-846],[121,-813],[88,-783],[35,-770],[3,-784],[36,-840],[74,-902]],['waterloo']),
  area('W-01','Sheds 11 & 13 / port frontage',[[...quayAt(-741)],[31,-741],[40,-677],[34,-663],[40,-624],[38,-615],[21,-550],[5,-515],[...quayAt(-515)],...quayBetween(-515,-741).slice(1,-1)],['customhouse','waring','johnston','brandon']),
  area('W-02','Queens Wharf – north sheds',[[...quayAt(-515)],[5,-515],[16,-427],[30,-426],[29,-438],[58,-444],[46,-493],[38,-520],[48,-533],[83,-539],[89,-536],[106,-407],[...quayAt(-398)],...quayBetween(-398,-515).slice(1,-1)],['customhouse','panama','grey']),
  area('W-03','Queens Wharf – south sheds & Bond Store',[[...quayAt(-398)],[106,-407],[117,-312],[85,-307],[75,-401],[34,-393],[48,-282],[14,-273],[...quayAt(-270)],...quayBetween(-270,-398).slice(1,-1)],['jervois','grey','hunter']),
  area('W-04','Frank Kitts Park',[[...quayAt(-270)],[14,-273],[18,-238],[28,-175],[35,-138],[44,-91],[48,-53],[26,-43],[-30,-36],quayAt(-36),...quayBetween(-36,-270).slice(1,-1)],['jervois','willeston','harris']),
  // The lagoon is left open; the strip to the east includes the boat sheds.
  area('W-05','Lagoon & Taranaki Wharf',[[49,-46],[69,-17],[101,-16],[119,112],[119,132],[89,230],[54,209],[17,193],[-27,178],[-25,160],[-31,121],[-35,77],[-16,68],[12,72],[34,53],[39,18],[24,-12]],['jervois','cable','taranaki']),
  area('C-01','Civic Square & Town Hall',[[...quayAt(-24)],[-121,-51],[-199,-80],[-277,-103],[-284,-49],[-270,23],[-225,83],[-158,160],[-101,200],[-44,232],[-27,178],quayAt(107),quayAt(36)],['harris','jervois','wakefield','victoria']),
  area('C-02','Cable – Wakefield / Taranaki',[[17,193],[54,209],[89,230],[66,281],[53,313],[10,280],[-43,240],[-27,178]],['cable','wakefield','taranaki']),
  area('C-03','Cable – Wakefield / Tory',[[89,230],[124,251],[160,274],[196,298],[232,311],[268,323],[248,374],[235,407],[175,383],[115,355],[67,324],[53,313],[66,281]],['cable','wakefield','taranaki','tory'],{approx:true}),
  area('C-04','Cable – Wakefield / Barnett',[[268,323],[303,332],[339,342],[369,349],[435,370],[435,486],[392,466],[315,440],[245,412],[235,407],[248,374]],['cable','wakefield','tory','barnett'],{approx:true}),
  area('W-06','Taranaki Wharf / museum site',[[119,132],[159,127],[195,120],[296,105],[352,99],[374,121],[390,180],[419,215],[435,229],[435,370],[369,349],[303,332],[232,311],[196,298],[160,274],[124,251],[89,230]],['cable','taranaki','barnett'],{approx:true}),
  area('E-01','Herd Street / Chaffers dock yards',[[435,244],[555,250],[580,251],[594,277],[642,285],[640,358],[650,385],[630,402],[575,397],[528,390],[476,380],[435,370]],['herd','chaffers','cable-east'],{year:1988,approx:true}),
  area('E-02','Chaffers Street / works depot',[[435,370],[476,380],[528,390],[575,397],[630,402],[599,453],[542,504],[501,540],[435,501]],['chaffers','cable-east'],{year:1988,approx:true}),
  area('E-03','Clyde Quay Wharf / terminal',[[552,48],[578,39],[616,209],[623,254],[638,260],[642,285],[594,277],[580,251],[565,206]],['herd'],{year:1988,approx:true}),
  area('E-04','Boat harbour / Oriental Parade',[[650,365],[900,366],[944,329],[962,366],[903,421],[850,428],[775,431],[695,433],[650,411]],['oriental'],{year:1988,approx:true}),
  area('E-05','Freyberg Pool & Oriental Bay',[[944,277],[986,272],[1022,315],[1040,400],[963,421],[903,421],[962,366],[944,329]],['oriental'],{year:1988,approx:true}),
  area('E-06','Mount Victoria / Embassy vicinity',[[435,501],[501,540],[540,548],[567,583],[568,671],[435,676]],[],{year:1988,approx:true}),
  area('E-07','Oriental Bay hillside',[[903,421],[963,421],[1040,400],[1060,490],[1040,560],[957,551],[911,485]],['oriental'],{year:1988,approx:true})
];

export const STREET_SOURCES=[
  {name:'Wellington City Archives · 1989–92 aerial transparencies (1:500)',url:'https://archivesonline.wcc.govt.nz/nodes/view/1951'},
  {name:'WCC city record sheets · older cadastral and footprint information',url:'https://archivesonline.wcc.govt.nz/nodes/view/1568'},
  {name:'January 1992 sheet 36.55 · Harris, Jervois, Willis, Hunter, Willeston',url:'https://archivesonline.wcc.govt.nz/nodes/view/10216'},
  {name:'Heritage NZ · wharf gates and named intersections',url:'https://www.heritage.org.nz/list-details/1447/1447'},
  {name:'National Library · Te Aro reclamation plan (1933, older street names)',url:'https://natlib.govt.nz/records/22894375'},
  {name:'1996 circuit retrospective · later changed streets',url:'https://www.theracetorque.com/2024/05/28-years-later-revisiting-the-wellington-street-circuit/'}
];

export function insideBlock([x,z],pts){
  let hit=false;
  for(let i=0,j=pts.length-1;i<pts.length;j=i++){
    const a=pts[i],b=pts[j];
    if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])hit=!hit;
  }
  return hit;
}
export function blockAt(x,z,include1988=true){
  return SURVEY_BLOCKS.find(b=>(include1988||b.year===1993)&&insideBlock([x,z],b.pts))??null;
}
export function distanceToStreet(point,pts){
  let best=Infinity;
  for(let i=1;i<pts.length;i++){
    const a=pts[i-1],b=pts[i],dx=b[0]-a[0],dz=b[1]-a[1];
    const t=Math.max(0,Math.min(1,((point[0]-a[0])*dx+(point[1]-a[1])*dz)/(dx*dx+dz*dz||1)));
    best=Math.min(best,Math.hypot(point[0]-a[0]-t*dx,point[1]-a[1]-t*dz));
  }
  return best;
}
export function nearestStreet(point,include1988=true,maxDistance=100){
  let best=null;
  for(const s of SURVEY_STREETS){
    if(!include1988&&s.year===1988)continue;
    const distance=distanceToStreet(point,s.pts);
    if(distance<=maxDistance&&(!best||distance<best.distance))best={...s,distance};
  }
  return best;
}
export function locationContext(point,include1988=true){
  const block=blockAt(...point,include1988),street=nearestStreet(point,include1988);
  return {blockId:block?.id??null,blockName:block?.name??null,nearStreet:street?.name??null};
}
