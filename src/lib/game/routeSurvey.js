// Independent, non-playable route hypotheses for the historical map survey.
// Hand-traced against the 1993 and registered 1988 photographs, in the same
// world X/Z metres as track.js. These are NOT surveyed race-day barrier lines.
// Permanent roads and dock access routes are distinguishable; uncertain historic
// configurations are explicitly flagged. Do not feed these into game physics
// until period plans or footage establish the route.
import { Track, YEARS, layoutForYear, J, Jdir, C, LANE, CLANE } from './track.js';
import { AERIAL } from './geodata.js';

const u=z=>AERIAL.u0-z/AERIAL.metresPerPx;
const v=x=>AERIAL.v0+x/AERIAL.metresPerPx;
const quay=(z,side)=>J(u(z),side);
const cable=(x,side)=>C(v(x),side);
const unique=pts=>{const out=pts.filter((p,i)=>!i||Math.hypot(p[0]-pts[i-1][0],p[1]-pts[i-1][1])>.05);if(Math.hypot(out[0][0]-out.at(-1)[0],out[0][1]-out.at(-1)[1])<.05)out.pop();return out;};
const between=(a,b,s)=>{const out=[a];for(let k=a+Math.sign(b-a)*s;Math.sign(b-a)*(b-k)>0;k+=Math.sign(b-a)*s)out.push(k);out.push(b);return out;};
const quayRun=(from,to,side)=>between(from,to,18).map(z=>quay(z,side));
const cableRun=(from,to,side)=>between(from,to,18).map(x=>cable(x,side));
// Northern road hairpin. Different placements require evidence, not just a
// forced lap length; the 1985 apex and 1987 extension remain review items.
const hairpin=(z,fromSide=LANE)=>{
  const [x,y]=quay(z,0),[dx,dz]=Jdir(u(z)),r=Math.abs(fromSide);
  const sign=Math.sign(fromSide);
  return Array.from({length:9},(_,i)=>{const a=Math.PI*i/8,along=r*Math.sin(a),cross=r*Math.cos(a)*sign;return [x+dx*along-dz*cross,y+dz*along+dx*cross];});
};
// Southbound city-side approach and Cable Street eastbound lane. The old
// track trace clipped the junction's traffic island; follow the curved road.
const townCorner=[quay(112,-LANE),[-32,126],[-28,144],[-17,164],[-4,178],[17,199]];
const cableEast=x=>cableRun(17,x,CLANE);
const northboundViaCable=[ [118,221],[100,218],[76,202],[52,188],[22,177],[-1,164],[-20,143],quay(112,LANE) ];

// For the original shorter loop, only the Taranaki Gates vicinity is established.
// The exact race-day turn and northern hairpin location remain approximate.
const original=unique([
  ...quayRun(-265,112,-LANE),...townCorner,...cableEast(132),
  [142,257],[150,245],[147,232],[135,224],...northboundViaCable,
  ...quayRun(112,-607,LANE),...hairpin(-607),...quayRun(-607,-265,-LANE)
]);

// 1988 photo: south of the dock carpark along the evident access corridor,
// around the Overseas Passenger Terminal and on the port road, rather than
// through the parked rows. Temporary chicanes / exact race lanes unconfirmed.
const herdLoop=[
  ...cableEast(396),[423,358],[440,353],[453,340],[466,320],
  [481,317],[512,318],[542,318],[565,314],[579,304],[590,290],
  [597,275],[596,260],[585,252],[567,251],[545,252],[515,253],
  [480,253],[450,253],[420,253],[392,252],[364,251],[338,249],
  [310,246],[281,244],[251,242],[221,239],[191,234],[162,229],
  [149,216],[135,215],...northboundViaCable
];
const grandprix=unique([
  ...quayRun(-265,112,-LANE),...townCorner,...herdLoop,
  ...quayRun(112,-699,LANE),...hairpin(-699),...quayRun(-699,-265,-LANE)
]);

// Waterfront return as observed in the aerial: inner centre of the promenade
// rather than the seawall, and the Union bends alongside Shed 22. The east end
// was redeveloped; the 1996 course ran around the new museum construction site.
const harbourReturn=[
  [401,353],[398,337],[389,318],[388,293],[400,273],[397,254],
  [389,234],[383,209],[376,181],[366,155],[352,140],[331,133],
  [300,135],[267,135],[230,138],[198,139],[168,139],
  [148,145],[141,158],[127,166],[117,155],[115,139],
  [113,124],[110,103],[109,78],[107,53],[104,30],[99,9],
  [91,-5],[78,-11],[61,-13],[46,-16],[38,-27],[35,-45],
  [29,-63],[24,-85],[23,-110],[22,-135],[21,-160],
  [18,-185],[16,-210],[11,-230],[4,-247],[-8,-260],
  [-30,-273],[-51,-286],[-72,-300],[-86,-311],quay(-327,LANE)
];
const revised=unique([
  ...quayRun(-230,112,-LANE),...townCorner,...cableEast(381),
  [391,355],...harbourReturn,...quayRun(-327,-699,LANE),...hairpin(-699),
  ...quayRun(-699,-230,-LANE)
]);

// The 1996 retrospective explicitly identifies a southbound harbour-side
// grid, crossing the median by Hunter Street at the end of the lap, and
// a second median-crossing chicane before the Cable Street split. The 1996
// hairpin is estimated near the north end of the existing parallel wharf sheds.
const final96=unique([
  ...quayRun(-220,-38,LANE),quay(-31,LANE),quay(-24,0),quay(-19,-LANE),
  quay(-10,-LANE),quay(-3,0),quay(4,LANE),...quayRun(4,105,LANE),
  [-26,117],[-20,133],[-8,151],[8,170],[25,190],
  ...cableRun(25,381,-CLANE),[391,346],...harbourReturn.slice(1),
  ...quayRun(-327,-638,LANE),...hairpin(-638),
  ...quayRun(-638,-328,-LANE),quay(-320,-LANE),quay(-312,0),
  quay(-303,LANE),...quayRun(-303,-220,LANE)
]);

export const ROUTE_SOURCES=[
  {name:'Wellington City Archives · race history',url:'https://archivesonline.wcc.govt.nz/nodes/view/937854'},
  {name:'Layout chronology and historical diagrams',url:'https://en.wikipedia.org/wiki/Wellington_500#Layout'},
  {name:'1996 street-by-street reconstruction and aerial overlay',url:'https://www.theracetorque.com/2024/05/28-years-later-revisiting-the-wellington-street-circuit/'},
  {name:'Earlier circuit diagram (label/date uncertain)',url:'https://commons.wikimedia.org/wiki/File:NZL_Wellington_1985.jpg'},
  {name:'1996 schematic',url:'https://commons.wikimedia.org/wiki/File:NZL_Wellington_1996.png'},
  {name:'Retrolens historic photographs',url:'https://retrolens.co.nz/'}
];
export const ROUTE_GROUPS=[
  {id:'early',label:'1985–86',years:[1985,1986],color:'#f8db4e',points:original,description:'Short Taranaki Gates loop. Exact gates turn, start position and northern hairpin are still unverified.',requires1988:false},
  {id:'extended',label:'1987–92',years:[1987,1988,1989,1990,1991,1992],color:'#58d9ff',points:grandprix,description:'Extended Chaffers / Herd Street loop. Road-aligned 1988 reference; the documented 1991–92 safer Cable Street approach is not separately established, so these years share the same provisional route.',requires1988:true},
  {id:'revised',label:'1993–94',years:[1993,1994],color:'#ff9b50',points:revised,description:'Revised waterfront loop, approximate paved corridor. The 1994 modification, Barnett Street and exact northern hairpin need period plans; 1993 and 1994 share a provisional line.',requires1988:false},
  {id:'final',label:'1996',years:[1996],color:'#ef82ff',points:final96,description:'Separate final-race reconstruction with Jervois carriageway crossings, Barnett Street, Union corner and lagoon crossing. Exact apexes and hairpin locations remain approximate; the 1993 and 1988 photos predate this race.',requires1988:false}
];
export const routeForYear=year=>ROUTE_GROUPS.find(r=>r.years.includes(Number(year)));
export const visibleRouteGroups=year=>year==='all'?ROUTE_GROUPS:year==='none'?[]:ROUTE_GROUPS.filter(r=>r.years.includes(Number(year)));
export const pathForPoints=points=>points.map((p,i)=>(i?'L':'M')+p.map(n=>n.toFixed(2)).join(',')).join(' ')+'Z';
export const routeLength=pts=>pts.reduce((s,p,i)=>s+Math.hypot(p[0]-pts[(i+1)%pts.length][0],p[1]-pts[(i+1)%pts.length][1]),0);
// Existing sampled game centreline retained for comparison, grouped by
// actual game geometry. The game does not have unique layouts for each year.
export function gameRouteGroups(year){
  const keys=year==='all'?[...new Set(YEARS.map(layoutForYear))]:year==='none'?[]:[layoutForYear(Number(year))];
  return keys.map(id=>{const t=new Track(id);return {id,points:t.samples.filter((_,i)=>i%3===0).map(p=>[p.x,p.z]),length:t.length,yearRange:t.era};});
}
export const ROUTE_REVIEW=[
  {id:'north',name:'Northern hairpin',x:-46,z:-645,span:260,note:'Hairpin moved between eras; exact barrier positions not established.'},
  {id:'hunter',name:'Hunter St / Queens Wharf',x:-71,z:-310,span:245,note:'1996 return chicane crosses the median here; confirm the precise crossing.'},
  {id:'south',name:'Jervois / City to Sea',x:-41,z:-45,span:200,note:'1996 grid and turn-one median crossing; exact apexes are approximate.'},
  {id:'cable',name:'Town Hall / Cable St',x:24,z:177,span:260,note:'1991–92 safer approach documented; original race-day geometry uncertain.'},
  {id:'union',name:'Taranaki Wharf / Union',x:141,z:135,span:260,note:'Later return followed loading yards around Shed 22, not the seawall.'},
  {id:'barnett',name:'Barnett / Te Papa',x:384,z:285,span:280,note:'The 1993 aerial predates later construction and demolition; confirm year-specific access road.'},
  {id:'herd',name:'Herd / Chaffers loop',x:527,z:290,span:320,early:true,note:'1988 coverage is the best available photo for this loop; precise temporary barriers are unknown.'}
];
