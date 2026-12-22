// Original, low-draw-call architectural interpretations of the historic port.
// Dimensions are metres; +Z is the front. No geometry or textures from another game.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GEO, BUILDINGS } from './geodata.js';
import { applyResearchFit } from './landmarkResearch.js';
import { applyStreetFit, TERMINAL_DIMENSIONS } from './buildingFootprintCorrections.js';

export const LANDMARK_KINDS = {
  'Harbour Board Bond Store': 'bond', 'Queens Wharf retail shed': 'shed7',
  'Customhouse shed 1': 'shed11', 'Customhouse shed 2': 'shed13',
  'Queens Wharf shed (stem)': 'shed5', 'Town Hall': 'townhall',
  'Queens Wharf Events Centre':'eventsCentre', 'Queens Wharf Retail Centre':'retailCentre', 'Shed 6':'shed6',
  'Overseas Passenger Terminal': 'terminal', 'AMP Building': 'amp',
  'Railway Station': 'station', 'NZ Post House': 'post', 'Shed 21': 'shed21',
  'Hotel Waterloo': 'hotel', 'Wellington Free Ambulance': 'ambulance',
  'Odlins Building': 'odlins', 'Shed 22': 'shed22',
  'Herd St Post & Telegraph building':'herd',
  'Taranaki St wharf shed':'shed26',
  'Chaffers St warehouses (red roofs)':'stables',
  'Chaffers St warehouse (west)':'workshop',
  'Chaffers St depot sheds':'depot',
  'Chaffers St workshop':'workshop',
  'Waterfront shed (Herd St)':'depot',
  'Waterfront store (Herd St)':'workshop',
  'Clyde Quay wharf shed':'depot',
  'Museum Hotel (original site)':'museumHotel',
  'Museum Hotel (relocated)':'museumHotel',
  'Freyberg Pool':'freyberg',
  'Clyde Quay boatsheds west':'boatsheds',
  'Clyde Quay boatsheds east':'boatsheds',
  'Royal Port Nicholson Yacht Club':'yachtclub',
  "St Gerard's Church and Monastery":'gerard',
  'Embassy Theatre':'embassy',
  'Oriental Parade villas west':'villas',
  'Oriental Parade villas east':'villas'
};

// Positions not in the original trace. Geographic control points are approximate;
// footprints use historic massing rather than exact cadastral survey boundaries.
export function geoToWorld(lat, lon) {
  const a = (lon - GEO.origin.lon) * 111320 * Math.cos(GEO.origin.lat * Math.PI / 180) - GEO.t[0];
  const b = (GEO.origin.lat - lat) * 111320 - GEO.t[1];
  return [a * Math.cos(GEO.rot) + b * Math.sin(GEO.rot), -a * Math.sin(GEO.rot) + b * Math.cos(GEO.rot)];
}
function rect(x,z,l,d,angle) {
  return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j]) => [
    x + i*l/2*Math.cos(angle)-j*d/2*Math.sin(angle),
    z + i*l/2*Math.sin(angle)+j*d/2*Math.cos(angle)
  ]);
}
const extra = (name, x, z, l, d, angle, h, from) =>
  ({name, pts:rect(x,z,l,d,angle), h, from, frontAngle:angle, style:'brick', distant:true});
export const EXTRA_LANDMARKS = [
  // OSM building centres (ways 38138828, 38139157, 38138812), converted
  // through the same aerial georeference. Dimensions/orientation are estimates
  // of the 1995 massing, not cadastral polygons or modern interior additions.
  extra('Queens Wharf Events Centre', ...geoToWorld(-41.28556,174.77879), 105, 54, 1.43, 18, 1995),
  extra('Queens Wharf Retail Centre', ...geoToWorld(-41.28435,174.77855), 83, 50, 1.43, 15, 1995),
  extra('Shed 6', ...geoToWorld(-41.28542,174.77925), 98, 19, 1.43, 10, 1995),
  extra('AMP Building', -207, -372, 31, 20, 1.43, 23, 1928),
  extra('Railway Station', 119, -1060, 105, 43, 0.62, 23.5, 1937),
  extra('NZ Post House', ...geoToWorld(-41.2807324,174.7793709), 57, 39, -1.01, 67, 1971),
  extra('Shed 21', 126, -898, 65, 23, -1.01, 14, 1910),
  extra('Hotel Waterloo', 47, -948, 39, 27, 0.62, 25, 1937),
  extra('Wellington Free Ambulance', 24, 142, 24, 37, 0.60, 12, 1933),
  extra('Odlins Building', 51, 160, 34, 38, 0.60, 14, 1907),
  extra('Shed 22', 85, 190, 33, 31, 0.60, 12, 1907),
  // Control points from the 1988 photograph. The hotel footprints are
  // approximations of the four-storey building before and after its 1993 move.
  {...extra('Museum Hotel (original site)',246,270,51,26,.12,15,1986),until:1992},
  extra('Museum Hotel (relocated)',307,369,49,24,.16,15,1993),
  extra('Freyberg Pool',947,322,54,26,1.12,12,1963),
  extra('Clyde Quay boatsheds west',719,377,96,12,0,5.5,1905),
  extra('Clyde Quay boatsheds east',845,377,82,12,-.04,5.5,1922),
  extra('Royal Port Nicholson Yacht Club',782,380,28,15,0,10,1957),
  extra("St Gerard's Church and Monastery",997,421,65,33,-.30,24,1932),
  extra('Embassy Theatre',461,616,38,53,.55,19,1924),
  extra('Oriental Parade villas west',727,422,70,21,-.09,9,1900),
  extra('Oriental Parade villas east',864,414,59,20,-.18,9,1900)
];
// The anonymous warehouse/cinema trace overlaps the three known Cable St buildings.
export const REPLACED_TRACES = new Set(['Cable St warehouse N','Cable St cinema','Cable St tower']);
const ERA_OVERRIDES = {
  // 1989 photographs document the former milk stables; their precise
  // demolition date is uncertain. Show the old building through 1990.
  'Chaffers St warehouses (red roofs)':{until:1990},
  'Cable St skylit shed':{until:1992},
};
// Use the same active footprints for architecture, parked cars and crowds.
export const activeBuildings = (year, {research=true}={}) => [
  ...BUILDINGS.filter(b=>!REPLACED_TRACES.has(b.name)).map(b=>({...b,...ERA_OVERRIDES[b.name]})),
  ...EXTRA_LANDMARKS,
  // Retain the south portion of the large industrial block, behind the
  // relocated hotel; the circuit's schematic Cable St alignment differs
  // slightly from the modern survey so the hotel is fitted south of it.
  {name:'Cable St skylit shed (remaining block)',pts:[[272.43,389],[370.49,389],[370.49,427.2],[272.43,427.2]],h:10,style:'warehouse',from:1993}
].map(applyStreetFit).map(b=>research?applyResearchFit(b):b).filter(b=>(!b.from||year>=b.from)&&(!b.until||year<=b.until));

const PALETTE = {
  brick: ['#864a3c','brick'], rust: ['#9e6250','brick'], buff: ['#c2aa88','stone'],
  cream: ['#e2d8be','stone'], stone: ['#b9b6ae','stone'], white: ['#dedcd0','stone'],
  concrete: ['#a8a7a0','stone'], granite: ['#71736e','stone'], dark: ['#41484a','stone'],
  slate: ['#4e5759','roof'], green: ['#526b64','roof'], redroof: ['#8b4f3f','roof'],
  roof: ['#777c7a','roof'], bronze: ['#445450','plain'], iron: ['#283333','plain'],
  glazed: ['#354650','glass'], litglass: ['#70818a','glass'], timber: ['#746950','wood'],
  yellow: ['#c49743','plain'], black: ['#222729','plain'],
  blue: ['#52758a','plain'], red: ['#994638','plain'], ivory: ['#f1e9ce','stone'],
  dirt: ['#8a7760','stone'], palegreen: ['#aab4a0','wood']
};
let materials;
export function resetLandmarkMaterials(){ materials=undefined; }
function hash(x,y) {
  let n = Math.imul(x+1, 374761393) ^ Math.imul(y+1, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}
function tile(kind) {
  const n=128, data=new Uint8Array(n*n*4);
  for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
    const grain=hash(x,y), broad=hash(x>>3,y>>3);
    let v=207+grain*28+broad*13;
    if(kind==='brick') {
      const row=Math.floor(y/16), bx=(x+(row%2)*16)%32;
      v=(bx<2||y%16<2) ? 157+grain*30 : 194+hash(Math.floor((x+(row%2)*16)/32),row)*41+grain*15;
    } else if(kind==='stone') {
      v=(y%32===0||(x+(Math.floor(y/32)%2)*32)%64===0)?183+grain*20:v;
    } else if(kind==='roof') v=190+(x%8<2?0:37)+grain*15+(y%32===0?-12:0);
    else if(kind==='wood') v=184+hash(x>>1,0)*46+grain*15-(x%16===0?22:0);
    else if(kind==='glass') v=155+Math.round(85*(1-y/n))+grain*5;
    const i=(y*n+x)*4;
    data[i]=data[i+1]=data[i+2]=Math.max(0,Math.min(255,v));data[i+3]=255;
  }
  const tex=new THREE.DataTexture(data,n,n,THREE.RGBAFormat);
  tex.colorSpace=THREE.SRGBColorSpace;tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
  tex.magFilter=THREE.LinearFilter;tex.minFilter=THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps=true;tex.anisotropy=8;tex.needsUpdate=true;
  return tex;
}
function mats(){
  if(materials)return materials;
  const maps={};materials={};
  for(const [key,[color,kind]] of Object.entries(PALETTE)){
    if(kind!=='plain'&&!maps[kind])maps[kind]=tile(kind);
    materials[key]=new THREE.MeshStandardMaterial({color,map:maps[kind]??null,
      roughness:kind==='glass'?.24:kind==='plain'?.53:.89,
      metalness:kind==='glass'?.25:kind==='plain'?.30:0});
  }
  return materials;
}
// Build each surface class as a single merged mesh. Textures use real-world
// tiling on boxes; no hundreds of separate draw calls for repetitive windows.
export function kit(name){
  const items=new Map(), g=new THREE.Group(), m=mats();
  function add(geo, mat, x=0,y=0,z=0,ry=0,rx=0,rz=0){
    const q=new THREE.Quaternion().setFromEuler(new THREE.Euler(rx,ry,rz,'YXZ'));
    geo.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x,y,z),q,new THREE.Vector3(1,1,1)));
    const flat=geo.index?geo.toNonIndexed():geo;
    if(flat!==geo)geo.dispose();
    for(const k of Object.keys(flat.attributes))if(!['position','normal','uv'].includes(k))flat.deleteAttribute(k);
    if(!items.has(mat))items.set(mat,[]);
    items.get(mat).push(flat);
  }
  function box(mat,x,y,z,w,h,d,ry=0,rz=0,rx=0){
    if(Math.min(w,h,d)<=0.001)return;
    const geo=new THREE.BoxGeometry(w,h,d), uv=geo.attributes.uv;
    const type=PALETTE[mat]?.[1], scale=type==='brick'?.72:type==='stone'?2:type==='roof'?1.35:type==='wood'?1:999;
    if(type && type!=='glass' && type!=='plain')
      for(let i=0;i<uv.count;i++){const face=Math.floor(i/4), u=face<2?d:w,v=face<2?h:face<4?d:h;uv.setXY(i,uv.getX(i)*u/scale,uv.getY(i)*v/scale);}
    add(geo,mat,x,y,z,ry,rx,rz);
  }
  function cylinder(mat,x,y,z,r,h,top=r,segments=12,rz=0){
    add(new THREE.CylinderGeometry(top,r,h,segments),mat,x,y,z,0,0,rz);
  }
  function finish(){
    g.name=name;
    for(const [key,geos] of items){
      const mesh=new THREE.Mesh(mergeGeometries(geos,false),m[key]);
      mesh.castShadow=true;mesh.receiveShadow=true;g.add(mesh);geos.forEach(a=>a.dispose());
    }
    return g;
  }
  return {g,box,add,cylinder,finish};
}

export function createLandmark(kind, {len:L,dep:D,h:H}){
  const k=kit(kind), {box,add,cylinder}=k;
  const B=(mat,y,w=L,d=D,h=.3,x=0,z=0)=>box(mat,x,y,z,w,h,d);
  const mass=(mat,h,w=L,d=D,x=0,z=0,y=0)=>box(mat,x,y+h/2,z,w,h,d);
  function face(side,fn){
    const a=side*Math.PI/2, sin=Math.sin(a), cos=Math.cos(a), width=side%2?D:L, depth=side%2?L:D;
    const p=(x,z)=>[x*cos+z*sin,-x*sin+z*cos];
    const at=(mat,x,y,w,h,d=.16,z=0,rz=0)=>{const [xx,zz]=p(x,depth/2+z+d/2);box(mat,xx,y,zz,w,h,d,a,rz);};
    const shape=(mat,s,x,y,z=0)=>{const [xx,zz]=p(x,depth/2+z);add(new THREE.ShapeGeometry(s,12),mat,xx,y,zz,a);};
    const line=(mat,y,h=.25,d=.28)=>at(mat,0,y,width,h,d);
    const window=(x,b,w,h,arch=false,frame='cream',glass='glazed')=>{
      const r=w/2, t=Math.min(.18,w*.12);
      if(arch){
        const make=(W,H)=>{const s=new THREE.Shape(),R=W/2,base=H-R;s.moveTo(-R,0);s.lineTo(R,0);s.lineTo(R,base);s.absarc(0,base,R,0,Math.PI,false);s.lineTo(-R,0);return s;};
        shape(frame,make(w+2*t,h+2*t),x,b-t,.025);
        shape(glass,make(w,h),x,b,.055);
      } else {at(frame,x,b+h/2,w+2*t,h+2*t,.18,.025);at(glass,x,b+h/2,w,h,.055,.21);}
      const z=arch?.09:.27;
      at(frame,x,b+h*.35,.075,h*.70,.07,z);
      at(frame,x,b+h*.53,w,.085,.07,z);
      at(frame,x,b-.11,w+.38,.20,.36);
    };
    function bays(n,fn,margin=.6){
      const step=(width-margin*2)/n;
      for(let i=0;i<n;i++)fn(-width/2+margin+step*(i+.5),step,i);
    }
    fn({at,shape,line,window,bays,width,side});
  }
  const all=fn=>[0,1,2,3].forEach(s=>face(s,fn));
  function roof(y,rise,mat='slate',w=L,d=D){
    const angle=Math.atan2(rise,d/2), span=Math.hypot(rise,d/2);
    for(const side of [-1,1])box(mat,0,y+rise/2,side*d/4,w,.24,span,0,0,side*angle);
    const s=new THREE.Shape([new THREE.Vector2(-d/2,0),new THREE.Vector2(d/2,0),new THREE.Vector2(0,rise)]);
    add(new THREE.ShapeGeometry(s),'brick',w/2,y,0,Math.PI/2);
    add(new THREE.ShapeGeometry(s),'brick',-w/2,y,0,-Math.PI/2);
    box(mat,0,y+rise,0,w,.15,.25);
  }
  function label(text,y,w=L*.48,side=0){
    if(typeof document==='undefined')return;
    const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=128;
    const c=canvas.getContext('2d');c.fillStyle='#d8d1bc';c.fillRect(0,0,1024,128);
    c.fillStyle='#303630';c.font='bold 76px Georgia';c.textAlign='center';c.textBaseline='middle';c.fillText(text,512,65,950);
    const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
    const sign=new THREE.Mesh(new THREE.PlaneGeometry(w,w/8),new THREE.MeshStandardMaterial({map:texture,roughness:.9}));
    sign.position.set(0,y,D/2+.32);sign.rotation.y=side*Math.PI/2;k.g.add(sign);
  }
  function classical({wall='cream',floors=3,columns=false,frontArch=true,base=1.6,top=H-1}={}){
    mass(wall,top);B('granite',.72,L,D,1.44);B('cream',top-.25,L+.30,D+.30,.5);
    const storey=(top-base-.9)/floors;
    all(({at,line,window,bays,width,side})=>{
      line('stone',base,.38);line('cream',top-.85,.28);
      const n=Math.max(2,Math.round(width/4.4));
      bays(n,(x,s,i)=>{
        if(columns&&i>0){at('cream',x-s/2,base+(top-base)/2,.46,top-base-.6,.34);at('cream',x-s/2,top-1.05,.75,.4,.42);}
        for(let f=0;f<floors;f++){
          const bottom=base+.35+f*storey, wh=storey*.71,ww=Math.min(s*.56,2.5);
          window(x,bottom,ww,wh,frontArch&&(f===0||f===floors-1),'cream',i%5===2?'litglass':'glazed');
        }
      });
      for(let f=1;f<floors;f++)line('cream',base+f*storey,.22);
    });
  }
  if(kind==='bond'){
    const e=H*.71,rise=H-e;
    classical({wall:'buff',floors:3,columns:true,top:e});
    const s=Math.min(D*.18,3.0), pitch=Math.atan2(rise,s), span=Math.hypot(rise,s);
    for(const v of [-1,1]){
      box('slate',0,e+rise/2,v*(D/2-s/2),L,.25,span,0,0,v*pitch);
      box('slate',v*(L/2-s/2),e+rise/2,0,span,.25,D,0,-v*pitch);
    }
    mass('slate',.45,L-2*s,D-2*s,0,0,H-.45);
    all(({at,bays,width})=>bays(Math.max(2,Math.round(width/6)),(x,step)=>{
      at('stone',x,e+rise*.38,Math.min(step*.47,1.6),rise*.66,.4,-s*.55);
      at('glazed',x,e+rise*.38,Math.min(step*.31,1.05),rise*.46,.09,-s*.12);
      at('cream',x,e+rise*.73,Math.min(step*.50,1.7),.24,.55,-s*.48);
    }));
    label('HARBOUR BOARD',e-.66,Math.min(12,L*.5));
  } else if(['shed11','shed13','shed5','shed22','shed7','odlins','shed21'].includes(kind)){
    const ornate=['shed7','odlins','shed21'].includes(kind), cargo=['shed11','shed13','shed5','shed22'].includes(kind);
    const e=H*(kind==='shed7'?.76:kind==='shed21'?.86:.76), rise=H-e;
    mass(kind==='shed5'?'rust':'brick',e);
    B('granite',.45,L,D,.9);
    roof(e,rise,kind==='shed7'?'green':kind==='shed5'?'redroof':'roof');
    all(({at,line,window,bays,width,side})=>{
      line('cream',e-.35,.38);line('cream',.95,.18);
      const n=Math.max(2,Math.round(width/(cargo?5.3:4.4)));
      bays(n,(x,s,i)=>{
        at('cream',x-s/2,e*.52,.28,e-.8,.22);
        if(cargo&&side%2===0){
          const dh=e*.62,dw=Math.min(s*.60,3.2);
          at('cream',x,dh*.5+.1,dw+.32,dh+.2,.18);
          at('timber',x,dh*.5,dw,dh,.06,.22);
          at('iron',x,dh*.50,.09,dh,.07,.30);
          window(x,e*.76,Math.min(s*.45,2.1),e*.13,false);
        }else{
          window(x,1.15,Math.min(s*.57,2.25),e*(ornate?.30:.58),true);
          if(ornate)window(x,e*.53,Math.min(s*.51,2),e*.34,true,'cream',i%4===1?'litglass':'glazed');
        }
      });
      if(ornate)line('cream',e*.47,.3);
    });
    if(cargo&&D>5){
      box('glazed',0,e+rise+.15,0,L*.88,.26,Math.min(D*.17,1.5));
      for(let x=-L*.4;x<L*.43;x+=3)box('cream',x,e+rise+.33,0,.08,.09,Math.min(D*.17,1.5));
    }
    if(kind==='shed7'||kind==='shed21'){
      const r=Math.min(D*.14,L*.09,2.7),x=L/2-r-.2,z=D/2-r-.2;
      cylinder('brick',x,e*.66,z,r,e*1.32,r,8);
      cylinder('cream',x,e*1.31,z,r+.14,.35,r+.14,8);
      cylinder(kind==='shed7'?'green':'slate',x,e*1.31+r*.50,z,r+.15,r,.12,8);
    }
    label(({shed7:'SHED 7',shed11:'SHED 11',shed13:'SHED 13',shed5:'SHED 5',shed22:'SHED 22',shed21:'SHED 21',odlins:'ODLINS'})[kind],e-.8,Math.min(L*.38,10));
  } else if(kind==='amp'||kind==='townhall'||kind==='station'){
    const top=H*.88;
    classical({wall:kind==='station'?'rust':'cream',floors:kind==='townhall'?2:3,columns:kind!=='station',top});
    B('cream',top+.26,L*.98,D*.98,.52);
    mass('slate',H-top-.7,L*.83,D*.75,0,0,top+.5);
    face(0,({at,window,bays})=>{
      const w=L*(kind==='amp'?.56:kind==='townhall'?.62:.31);
      const n=kind==='station'?6:4;
      at('cream',0,top*.49,w+.6,top*.78,.38);
      const archW=Math.min(w*.58,7), archH=top*.48;
      if(kind==='amp'){
        const ar=new THREE.Shape();const r=archW/2;ar.moveTo(-r,0);ar.lineTo(r,0);ar.lineTo(r,archH-r);ar.absarc(0,archH-r,r,0,Math.PI,false);ar.lineTo(-r,0);
        const [zz]=[D/2+.42];add(new THREE.ShapeGeometry(ar,16),'dark',0,1.0,zz);
        at('cream',0,top*.83,w*.65,.35,.8,.39);
      } else {
        for(let j=-1;j<=1;j++){
          at('glazed',j*w*.22,top*.58,w*.16,top*.24,.08,.39);
        }
      }
      for(let j=0;j<n;j++){
        const x=-w/2+w*j/(n-1);
        at('stone',x,top*.48,.46,top*.69,.84,.54);
        at('cream',x,top*.83,.85,.48,1,.54);
        at('stone',x,top*.13,.86,.65,1,.54);
      }
      // Entry is placed forward of the central pavilion.
      const nDoors=kind==='amp'?0:3;
      for(let j=0;j<nDoors;j++)at('iron',(j-(nDoors-1)/2)*w*.24,top*.23,Math.min(w*.18,3.4),top*.32,.11,.57);
      at('cream',0,top*.89,w+1,.75,1.2,.65);
    });
    if(kind==='station'||kind==='townhall'){
      // shallow triangular pediment above the central colonnade
      const pW=L*(kind==='station'?.31:.63),pH=H*.10;
      const ped=new THREE.Shape([new THREE.Vector2(-pW/2,0),new THREE.Vector2(pW/2,0),new THREE.Vector2(0,pH)]);
      add(new THREE.ExtrudeGeometry(ped,{depth:.45,bevelEnabled:false}),'cream',0,top*.89,D/2+.65);
    }
    label(kind==='station'?'RAILWAY STATION':kind==='amp'?'A.M.P. SOCIETY':'TOWN HALL',top*.95,Math.min(16,L*.55));
  } else if(kind==='ambulance'||kind==='hotel'){
    const top=H*.90, floors=kind==='ambulance'?2:6;
    mass('white',top); B('granite',.45,L,D,.9); B('cream',top,L,D,.45);
    mass('white',H-top,L*.43,D*.92,0,0,top);
    all(({at,window,bays,width,side,line})=>{
      line('stone',top-.5,.30);
      bays(Math.max(2,Math.round(width/(kind==='hotel'?3.25:4.6))),(x,s,i)=>{
        at('cream',x-s/2,top*.55,.25,top*.88,.36);
        for(let f=0;f<floors;f++){
          let fh=(top-1.3)/floors;
          if(f===0&&kind==='ambulance'&&side===0){
            at('granite',x,fh*.45,s*.74,fh*.78,.22);
            at('timber',x,fh*.45,s*.64,fh*.68,.07,.25);
          }else window(x,1+f*fh,Math.min(s*.64,2.1),fh*.59,false,'stone',i%4===2?'litglass':'glazed');
        }
      });
      if(kind==='ambulance')line('stone',top*.48,.35);
    });
    label(kind==='ambulance'?'FREE AMBULANCE':'HOTEL WATERLOO',top-.95,Math.min(13,L*.64));
  } else if(kind==='post'){
    const pod=H*.37, tw=L*.83,td=D*.73;
    mass('concrete',pod);mass('concrete',H-pod,tw,td,0,0,pod);
    const stripes=(w,d,start,end,floors)=>{
      for(let side=0;side<4;side++){
        const a=side*Math.PI/2,sn=Math.sin(a),cs=Math.cos(a),W=side%2?d:w,Dp=side%2?w:d;
        const n=Math.round(W/2.6),step=W/n;
        for(let f=0;f<floors;f++){
          const fh=(end-start)/floors,Y=start+(f+.52)*fh;
          for(let i=0;i<n;i++){
            let x=(i+.5)*step-W/2,z=Dp/2+.09;
            box(i%5===2?'litglass':'glazed',x*cs+z*sn,Y,-x*sn+z*cs,step*.82,fh*.58,.17,a);
          }
        }
      }
    };
    stripes(L,D,2,pod-.5,5);stripes(tw,td,pod,H-.8,8);
    B('granite',pod,L,D,.55);B('concrete',H,tw,td,.5);
    mass('concrete',1.9,tw*.3,td*.35,0,0,H);
  } else if(kind==='terminal'){
    // Main 191m passenger hall, with the lower 33m landward wing.
    // Local +x points south along the wharf; no modern apartment massing.
    const main=L*TERMINAL_DIMENSIONS.mainLength/TERMINAL_DIMENSIONS.length;
    const wing=L-main, mx=-wing/2, wx=main/2, top=H*.85;
    mass('concrete',top,main,D,mx);
    B('white',top+.22,main,D,.44,mx);
    mass('concrete',top*.58,wing,D,wx);
    B('white',top*.58+.18,wing,D,.36,wx);
    for(const side of [-1,1]){
      for(const y of [top*.32,top*.73]){
        box('dark',mx,y,side*(D/2+.035),main,top*.21,.07);
        const n=Math.max(2,Math.round(main/3.1)),step=main/n;
        for(let i=0;i<n;i++)box(i%5===1?'litglass':'glazed',-L/2+(i+.5)*step,y,side*(D/2+.10),step*.84,top*.17,.09);
        // Place glazing on the exterior rather than at the hall centre.
        // The dark continuous band provides the shadow line behind it.
      }
      box('white',mx,top*.52,side*(D/2+.10),main,.45,.20);
      box('granite',mx,1.15,side*(D/2+.07),main,.75,.14);
      box('glazed',wx,top*.35,side*(D/2+.07),wing*.85,top*.18,.12);
    }
    // A stepped roof and shallow end glazing preserve the low liner silhouette.
    B('white',top+.55,main*.84,D*.78,.28,mx);
    box('glazed',-L/2-.05,top*.60,0,.10,top*.28,D*.78);
    label('OVERSEAS PASSENGER TERMINAL',top-.25,Math.min(26,main*.6));
  } else if(kind==='herd'){
    // Interwar Moderne / Art Deco: chamfered western corner, stepped wings,
    // stacked horizontal glazing, concrete piers and a recessed sixth floor.
    const top=H*.89,r=Math.min(D*.24,7), left=-L/2+r, front=D/2-r;
    const corner=(mat,y,height,rr=r)=>add(new THREE.CylinderGeometry(rr,rr,height,20,1,false,Math.PI*1.5,Math.PI/2),mat,left,y,front);
    const slab=(mat,y,height)=>{
      box(mat,r/2,y,0,L-r,height,D);
      box(mat,-L/2+r/2,y,-r/2,r,height,D-r);
      corner(mat,y,height,r);
    };
    slab('cream',top/2,top);slab('granite',.6,1.2);
    for(let f=0;f<6;f++){
      const y=2.6+f*(top-3.3)/6;
      slab('white',y+1.15,.32);
      // Curved window ribbon follows the actual rounded corner.
      for(let a=0;a<8;a++){
        const t=(a+.5)*Math.PI/16, xx=left-r*Math.cos(t), zz=front+r*Math.sin(t);
        box('glazed',xx,y,zz,r*.18,1.65,.12,-Math.PI/2+t);
      }
      for(let x=left+1.7;x<L/2-1;x+=3.4){
        box('glazed',x,y,D/2+.07,2.63,1.67,.14);
        box('stone',x,y,D/2+.17,.09,1.67,.12);
      }
      for(let x=-L/2+1.8;x<L/2-1;x+=3.4)box('glazed',x,y,-D/2-.07,2.65,1.67,.14);
      for(let z=-D/2+1.7;z<front;z+=3.4)box('glazed',-L/2-.07,y,z,2.65,1.67,.14,Math.PI/2);
      for(let z=-D/2+1.7;z<D/2-1;z+=3.4)box('glazed',L/2+.07,y,z,2.65,1.67,.14,Math.PI/2);
    }
    slab('cream',top,.8);
    mass('white',H-top,L*.63,D*.70,L*.12,-D*.06,top);
    B('stone',H,L*.63,D*.70,.35,L*.12,-D*.06);
    face(0,({at})=>{at('granite',L*.15,1.6,4.5,3.2,.25);at('iron',L*.15,1.6,3.8,3,.12,.25);});
    label('POST & TELEGRAPH',top-.63,Math.min(17,L*.4));
  } else if(['shed26','stables','depot','workshop'].includes(kind)){
    const e=H*(kind==='shed26'?.77:.73),rise=H-e;
    const wall=kind==='stables'?'rust':kind==='shed26'?'concrete':kind==='depot'?'buff':'brick';
    mass(wall,e);B('granite',.32,L,D,.64);
    roof(e,rise,kind==='stables'?'redroof':kind==='workshop'?'rust':'roof');
    all(({at,line,bays,window,side,width})=>{
      line('stone',e-.2,.37);
      bays(Math.max(2,Math.round(width/(kind==='shed26'?7:4.6))),(x,w,i)=>{
        at(kind==='stables'?'brick':'concrete',x-w/2,e*.50,.35,e,.26);
        if(side%2===0){
          const dh=e*.70,dw=Math.min(w*.64,4.6);
          at('dark',x,dh/2,dw+.16,dh,.15);
          at(kind==='stables'?'timber':'roof',x,dh*.49,dw,dh*.92,.10,.18);
          if(kind==='shed26'||kind==='depot')for(let y=.3;y<dh;y+=.34)at('dark',x,y,dw,.035,.06,.28);
          else at('iron',x,dh*.49,.08,dh*.92,.06,.30);
          window(x,e*.78,Math.min(w*.49,2.5),e*.13,false,'stone');
        } else window(x,e*.38,Math.min(w*.55,2.4),e*.43,kind==='stables','cream');
      });
    });
    if(kind==='shed26'){
      for(let x=-L*.43;x<L*.45;x+=L/9){
        box('litglass',x,e+rise*.52,0,.75,.22,D*.33);
        for(const side of [-1,1])box('white',x,e+rise*.30,side*D*.35,.23,.30,D*.27,0,0,side*Math.atan2(rise,D/2));
      }
      label('SHED 26',e-.55,Math.min(9,L*.28));
    } else if(kind==='stables'){
      // Repeated narrow stable bays, timber doors, red iron roof.
      for(let x=-L*.36;x<L*.4;x+=L/4)box('brick',x,e+rise*.38,-D*.2,.85,1.8,.80);
    }
  } else if(kind==='museumHotel'){
    const top=H*.93;mass('concrete',top);
    const floors=4,fh=(top-1)/floors;
    all(({at,line,bays,width,side})=>{
      line('stone',.55,.85);
      bays(Math.max(2,Math.round(width/3.5)),(x,w,i)=>{
        at('white',x-w*.5,top*.52,.47,top*.93,.39);
        for(let f=0;f<floors;f++){
          const y=1+fh*(f+.50);
          at(i%4===2?'litglass':'glazed',x,y,w*.82,fh*.68,.12,.05);
          at('stone',x,y,.10,fh*.68,.10,.19);
        }
      });
      for(let f=1;f<=floors;f++)line('white',.8+f*fh,.48,.32);
      if(side===0){at('dark',0,1.6,5.5,3.2,.24);at('cream',0,3.4,8.2,.37,1.3,.24);}
    });
    B('stone',top+.15,L,D,.40);
    mass('concrete',H-top,L*.28,D*.43,0,0,top);
    // No contemporary QT facade, roof additions or murals.
    label('HOTEL',top-.5,7);
  } else if(kind==='freyberg'){
    // Low concrete-and-glass natatorium with a shallow curved timber roof.
    const e=H*.67,rise=H-e;
    mass('white',1.1);mass('concrete',e,L,D*.84);
    for(const side of [-1,1]){
      box('glazed',0,(e+1.1)/2,side*D*.47,L-.5,e-1.1,.16);
      box('white',0,1.25,side*D*.48,L,.45,.42);
      box('white',0,e-.25,side*D*.48,L,.55,.45);
      for(let x=-L/2+.6;x<L/2;x+=2.6)box('stone',x,(e+1.1)/2,side*D*.48,.14,e-1.1,.25);
    }
    const N=24;
    for(let i=0;i<N;i++){
      const t0=i/N*Math.PI,t1=(i+1)/N*Math.PI,
        z0=Math.cos(t0)*D/2,z1=Math.cos(t1)*D/2,y0=Math.sin(t0)*rise,y1=Math.sin(t1)*rise;
      box('roof',0,e+(y0+y1)/2,(z0+z1)/2,L+.35,.25,Math.hypot(z1-z0,y1-y0)+.05,0,0,Math.atan2(y0-y1,z1-z0));
    }
    const arch=new THREE.Shape();arch.moveTo(-D/2,0);
    for(let i=0;i<=N;i++)arch.lineTo(-Math.cos(i/N*Math.PI)*D/2,Math.sin(i/N*Math.PI)*rise);
    arch.lineTo(D/2,0);
    for(const side of [-1,1])add(new THREE.ShapeGeometry(arch),'white',side*L/2,e,0,side*Math.PI/2);
    face(1,({window,bays})=>bays(5,(x,w)=>window(x,1.4,w*.67,e*.58,false,'white')));
  } else if(kind==='boatsheds'){
    // Rows of little concrete boat garages with repeated individual ridges.
    const n=Math.max(3,Math.round(L/5.8)),w=L/n,e=H*.68,rise=H-e;
    B('concrete',.2,L,D,.4);
    for(let i=0;i<n;i++){
      const x=-L/2+w*(i+.5);
      box('white',x,e/2,0,w-.08,e,D);
      for(const side of [-1,1])box('slate',x+side*w/4,e+rise/2,0,Math.hypot(rise,w/2),.16,D,0,-side*Math.atan2(rise,w/2));
      for(const side of [-1,1]){
        const gable=new THREE.Shape([new THREE.Vector2(-w/2,0),new THREE.Vector2(w/2,0),new THREE.Vector2(0,rise)]);
        add(new THREE.ShapeGeometry(gable),'white',x,e,side*D/2,side>0?0:Math.PI);
        box(['blue','green','red','timber'][i%4],x,e*.40,side*(D/2+.06),w*.80,e*.77,.12);
        box('white',x,e*.4,side*(D/2+.15),.08,e*.77,.09);
      }
    }
  } else if(kind==='eventsCentre'||kind==='retailCentre'||kind==='shed6'){
    // 1995 shed-inspired architecture: a raised central gable, low side
    // aisles, ribbed metal cladding and restrained glazing. No barrel roof.
    const arena=kind==='eventsCentre', retail=kind==='retailCentre';
    const e=arena?H*.54:retail?H*.76:H*.73;
    const upper=arena?H*.79:e, core=arena?D*.72:D;
    mass('concrete',.65);
    mass('white',e-.65,L,D,0,0,.65);
    if(arena){
      mass('white',upper-e,L,core,0,0,e);
      for(const side of [-1,1]){
        const wing=(D-core)/2;
        box('roof',0,e+.10,side*(core/2+wing/2),L,.22,wing);
        for(let x=-L/2+2;x<L/2-1;x+=3.2)box('concrete',x,(upper+e)/2,side*(core/2+.04),.11,upper-e,.12);
      }
    }
    // Pitched roof panels with the correct upward ridge and solid gable ends.
    const rise=H-upper, span=Math.hypot(core/2,rise), pitch=Math.atan2(rise,core/2);
    for(const side of [-1,1])box('roof',0,upper+rise/2,side*core/4,L,.22,span,0,0,side*pitch);
    for(const side of [-1,1]){
      const s=new THREE.Shape([new THREE.Vector2(-core/2,0),new THREE.Vector2(core/2,0),new THREE.Vector2(0,rise)]);
      add(new THREE.ShapeGeometry(s),'white',side*L/2,upper,0,side*Math.PI/2);
    }
    box('slate',0,H,0,L,.16,.22);
    all(({at,bays,line,side})=>{
      line('concrete',.55,.8,.12);
      line('slate',e-.18,.22,.14);
      bays(Math.max(3,Math.round((side%2?D:L)/3.8)),(x,w,i)=>{
        at('concrete',x,e*.54,.12,e*.83,.12);
        if(retail){
          for(let f=0;f<3;f++)at('glazed',x,1.85+f*(e-2.4)/3,w*.70,Math.min(2.0,e*.19),.12);
        }else if(!arena||side%2||i%5===1){
          at('glazed',x,e*.73,w*.64,e*.20,.12);
        }
        if(i%7===2)at('dark',x,1.35,w*.62,2.7,.14);
      });
    });
    if(arena||retail){
      // Recessed-looking glazed foyer bays on the plaza-facing gable ends.
      for(const side of [-1,1]){
        const x=side*(L/2+.07);
        for(let i=-2;i<=2;i++)box('glazed',x,2.5,i*D*.105,.15,4.0,D*.086);
        box('slate',x,4.85,0,.65,.24,D*.58);
      }
    }
    k.g.userData.period='1995 Queens Wharf';
  } else if(kind==='yachtclub'){
    const e=H*.78;mass('white',e);roof(e,H-e,'green');
    B('granite',.6,L,D,1.2);
    all(({at,bays,line})=>{
      line('roof',e*.5,.28);
      bays(5,(x,w)=>{at('glazed',x,e*.74,w*.79,e*.27,.12);at('timber',x,e*.26,w*.48,e*.40,.13);});
    });
    label('PORT NICHOLSON',e-.6,Math.min(L*.65,12));
  } else if(kind==='gerard'){
    // Gothic red-brick church and four-storey monastery mass on the hillside.
    const e=H*.70,w=L*.58,d=D*.84;
    mass('brick',e,w,d,-L*.20,0);
    for(let f=0;f<4;f++)for(let i=0;i<7;i++){
      const x=-L*.48+(i+.5)*w/7,y=2.3+f*e/4;
      for(const z of [-d/2-.06,d/2+.06]){
        box('cream',x,y,z,2.35,2.8,.13);
        box('glazed',x,y,z+Math.sign(z)*.10,1.95,2.48,.09);
        box('stone',x,y,z+Math.sign(z)*.16,.10,2.48,.06);
      }
    }
    for(let f=1;f<=4;f++)B('cream',e*f/4,w+.2,d+.2,.26,-L*.20);
    for(const side of [-1,1])box('slate',-L*.20,e+2,side*d/4,w,.24,Math.hypot(d/2,4),0,0,side*Math.atan2(4,d/2));
    const cw=L*.40,cd=D*.70,cx=L*.29,ce=H*.70;
    mass('rust',ce,cw,cd,cx,0);
    for(const side of [-1,1])box('slate',cx+side*cw/4,ce+(H-ce)/2,0,Math.hypot(cw/2,H-ce),.24,cd,0,-side*Math.atan2(H-ce,cw/2));
    for(const side of [-1,1]){
      const z=side*(cd/2+.05),s=new THREE.Shape([new THREE.Vector2(-cw/2,0),new THREE.Vector2(cw/2,0),new THREE.Vector2(0,H-ce)]);
      add(new THREE.ShapeGeometry(s),'brick',cx,ce,z,side>0?0:Math.PI);
      for(let i=-1;i<=1;i++){
        const a=new THREE.Shape();a.moveTo(-1.15,0);a.lineTo(1.15,0);a.lineTo(1.15,4.5);a.quadraticCurveTo(1.05,5.6,0,6.6);a.quadraticCurveTo(-1.05,5.6,-1.15,4.5);a.closePath();
        add(new THREE.ShapeGeometry(a),'glazed',cx+i*3.5,ce-8,z+side*.06,side>0?0:Math.PI);
      }
      for(let i=-2;i<=2;i++)box('cream',cx+i*cw*.18,ce*.48,z,.32,ce*.88,.35);
    }
    box('iron',cx,H+.6,0,.15,1.8,.15);box('iron',cx,H+.95,0,1.35,.14,.15);
  } else if(kind==='embassy'){
    const top=H*.87;classical({wall:'cream',floors:3,columns:true,top,frontArch:true});
    B('cream',top+.35,L,D,.7);
    mass('white',H-top-.7,L*.62,D*.94,0,0,top+.7);
    face(0,({at})=>{
      at('dark',0,1.5,L*.58,3,.21);
      at('cream',0,3.65,L*.70,.48,2,.23);
      at('red',0,4.05,L*.63,.62,.20,.33);
      at('cream',0,top*.64,L*.62,.4,.45);
    });
    label('EMBASSY',top-.65,Math.min(11,L*.55));
  } else if(kind==='villas'){
    const n=Math.max(3,Math.round(L/13)),w=L/n,e=H*.69;
    for(let i=0;i<n;i++){
      const x=-L/2+w*(i+.5),d=D*(.76+.06*(i%3)),hh=e*(.90+.06*(i%3));
      box(['cream','white','palegreen'][i%3],x,hh/2,0,w*.86,hh,d);
      for(const side of [-1,1])box(i%2?'redroof':'green',x+side*w*.215,hh+(H-hh)/2,0,Math.hypot(w*.43,H-hh),.16,d,0,-side*Math.atan2(H-hh,w*.43));
      for(const z of [-d/2-.06,d/2+.06]){
        for(let j=-1;j<=1;j++)for(let f=0;f<2;f++)box('glazed',x+j*w*.24,hh*(.29+f*.43),z,w*.16,hh*.24,.14);
        box('timber',x,1.1,z,w*.16,2.2,.15);
        box('white',x,2.75,z+Math.sign(z)*.45,w*.87,.25,1.1);
      }
      box('brick',x+w*.25,H-.3,0,.65,2.2,.65);
    }
  } else throw new Error('Unknown landmark '+kind);
  return k.finish();
}

// These are original interpretations of cast-iron gates and travelling jib cranes.
// All positions are on the wharf side of the road, subject to scenery clearance.
export function makeWharfGate(){
  const k=kit('Historic iron wharf gate'),{box,cylinder}=k;
  for(const x of [-2.6,2.6]){
    box('stone',x,.6,0,.60,1.2,.65);
    cylinder('iron',x,2.25,0,.17,2.9,.17,12);
    cylinder('iron',x,3.9,0,.28,.38,.08,10);
  }
  for(let x=-2.25;x<=2.3;x+=.30){
    const h=2.15+.28*(1-Math.abs(x)/2.4);
    box('iron',x,.45+h/2,0,.055,h,.055);
    cylinder('iron',x,.45+h+.09,0,.08,.24,0,4);
  }
  box('iron',0,.57,0,4.9,.10,.09);
  box('iron',0,2.35,0,4.9,.10,.09);
  return k.finish();
}
export function makeWharfCrane(){
  const k=kit('Historic wharf crane'),{box,cylinder}=k;
  for(const x of [-1.7,1.7])for(const z of [-1.6,1.6]){
    box('iron',x,.33,z,1,.66,1);
    box('bronze',x,2.55,z,.37,4.4,.37,0,x>0?.13:-.13);
  }
  box('bronze',0,4.8,0,4.1,.55,4.1);
  cylinder('iron',0,5.5,0,1.28,.85,1.28,12);
  box('green',0,6.8,0,3.5,2.0,2.55);
  box('glazed',.7,7.1,1.29,1.3,.95,.08);
  box('iron',0,8.65,0,.55,2.8,.55);
  // Lattice jib: diagonal beams and a suspended hook line.
  const beam=(a,b,mat='bronze',w=.18)=>{
    const A=new THREE.Vector3(...a),B=new THREE.Vector3(...b),v=B.clone().sub(A),mid=A.clone().add(B).multiplyScalar(.5);
    const geo=new THREE.BoxGeometry(w,v.length(),w);
    geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),v.normalize()));
    k.add(geo,mat,mid.x,mid.y,mid.z);
  };
  for(const z of [-.36,.36]){
    beam([0,8,z],[10.5,17,z]);beam([0,10,z],[10.5,17,z]);
    for(let i=0;i<5;i++){
      const a=i/5,b=(i+1)/5;
      beam([10.5*a,8+9*a,z],[10.5*b,10+7*b,z],'iron',.115);
    }
  }
  beam([10.5,17,0],[10.5,7.2,0],'iron',.06);
  cylinder('iron',10.5,7,0,.23,.43,.18,8);
  return k.finish();
}
