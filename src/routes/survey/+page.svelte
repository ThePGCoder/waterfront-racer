<script>
  import { onMount } from 'svelte';
  import SurveyMapbox from '$lib/components/SurveyMapbox.svelte';
  import SurveyBuildingPreview from '$lib/components/SurveyBuildingPreview.svelte';
  import {moveOutline,rotateOutline,moveCorner,insertCorner,angleDelta,rotationHandle,footprintMetrics,shortestAxisTurn} from '$lib/game/footprintEditor.js';
  import {loadLinz,parseLinzGeoJSON,toLonLat} from '$lib/game/surveyReference.js';
  import { LANDMARK_RESEARCH, RESEARCHED_ROADS } from '$lib/game/landmarkResearch.js';
  import { streetReview, streetCrossings, nearestStreetAxis } from '$lib/game/streetReview.js';
  import { SURVEY_BLOCKS, SURVEY_STREETS, STREET_SOURCES, blockAt, nearestStreet, locationContext } from '$lib/game/streetSurvey.js';
  import { YEARS, pointInPoly } from '$lib/game/track.js';
  import { ROUTE_GROUPS, ROUTE_SOURCES, ROUTE_REVIEW, routeForYear, visibleRouteGroups, pathForPoints, gameRouteGroups, routeLength } from '$lib/game/routeSurvey.js';
  import {
    PHOTO_1993, PHOTO_1988, PHOTO_BOUNDS, EXTENDED_BOUNDS, GRID_SIZE, SURVEY_STORAGE,
    gridAt, parseGrid, gridCells, worldToPixel, pointInPhoto, polygonArea, validFootprint, centroid, footprintBounds,
    buildingCatalogue, normalizeRecord, importSurvey, exportSurvey, mergeCatalogue, referenceText, round
  } from '$lib/game/survey.js';

  const catalogue=buildingCatalogue(1993);
  const documentedCount=catalogue.filter(r=>r.research?.status==='documented').length;
  const correctedCount=catalogue.filter(r=>r.research?.apply).length;
  const candidateCount=catalogue.filter(r=>r.research?.status==='candidate').length;
  const gamePaths=gameRouteGroups('all').map(r=>({...r,path:pathForPoints(r.points)}));
  const routePaths=ROUTE_GROUPS.map(r=>({...r,path:pathForPoints(r.points)}));
  function gameForYear(year){return year==='all'?gamePaths:year==='none'?[]:gamePaths.filter(r=>year<=1986?r.id==='original':year<=1992?r.id==='grandprix':r.id==='revised');}

  const photoTransform=p=>'translate('+p.x+' '+p.z+') rotate(-90)';
  const ptsString=pts=>pts.map(p=>p.join(',')).join(' ');
  const cellBounds=cell=>({minX:cell.x,minZ:cell.z,maxX:cell.x+GRID_SIZE,maxZ:cell.z+GRID_SIZE});
  const regions=[
    {name:'Frank Kitts & lagoon',x:-25,z:-102,span:390},
    {name:'Queens Wharf',x:28,z:-365,span:490},
    {name:'Cable Street',x:125,z:200,span:570},
    {name:'Railway Station',x:45,z:-995,span:480},
    {name:'Chaffers (1988)',x:610,z:290,span:620,early:true}
  ];

  let svg=$state(null),viewport=$state(null),fileInput=$state(null),listSearch=$state(null);
  let width=$state(900),height=$state(650),cam=$state({x:-25,z:-170,scale:1.05});
  let showCrossings=$state(true),showRescanRoads=$state(true),showScannedRoofs=$state(false);
  let earlier=$state(true),prefer1988=$state(false),showGrid=$state(false),showBlocks=$state(true),showStreets=$state(true),showBuildings=$state(true),showGame=$state(false),showLabels=$state(true),routeYear=$state('none');
  const currentRoutes=$derived(routePaths.filter(p=>visibleRouteGroups(routeYear).some(r=>r.id===p.id)));
  const currentGame=$derived(gameForYear(routeYear));
  const selectedRoute=$derived(routeForYear(routeYear));
  const sourceForPoint=p=>earlier&&pointInPoly(...p,PHOTO_1988.coverage)&&(prefer1988||!pointInPhoto(...p))?'1988':'1993';
  let drafts=$state([]),selectedId=$state(null),activeCell=$state(null),activeBlock=$state(null),hover=$state(null);
  let query=$state(''),scope=$state('all'),mode=$state('select'),points=$state([]),anchor=$state(null),editingId=$state(null);
  let name=$state(''),modelHeight=$state(''),geometry=$state('base'),notes=$state(''),source=$state('1993');
  let status=$state(''),error=$state(''),ready=$state(false),storageOkay=$state(true),photoReady=$state(false),photoError=$state(false);
  let address=$state(''),addressSource=$state('unknown'),reviewStatus=$state('approximate'),roof=$state('unknown'),storeys=$state(''),fromYear=$state(''),untilYear=$state(''),linzId=$state(null);
  let selectedCorner=$state(null),undoStack=$state([]),showCorners=$state(true),snapLinz=$state(false),showPreview=$state(true);
  let modernOpen=$state(false),showLinz=$state(false),showAddresses=$state(false),referencePick=$state(false),references=$state([]),addressPoints=$state([]),activeReference=$state(null),activeAddress=$state(null),referenceStatus=$state(''),referenceError=$state(''),loadingRefs=$state(false),refFile=$state(null);
  let mapboxOn=$state(false),mapboxReady=$state(false),mapboxError=$state(''),mapboxOpacity=$state(.65),mapboxToken=$state((import.meta.env.VITE_MAPBOX_TOKEN||import.meta.env.VITE_MAPBOX_ACCESS_TOKEN||'').trim());
  let dragRotatePoint=$state(null),mapboxConnection=$state(0);
  let gesture=null,resizeObserver,refController,refSeq=0;
  const clonePts=pts=>pts.map(p=>[...p]);
  const referencePath=r=>[r.pts,...r.holes].map(ring=>'M'+ring.map(p=>p.join(',')).join('L')+'Z').join(' ');
  const insideView=p=>p[0]>=view.x-50&&p[0]<=view.x+view.w+50&&p[1]>=view.z-50&&p[1]<=view.z+view.h+50;
  const inHistoricalCoverage=p=>pointInPhoto(...p)||earlier&&pointInPoly(...p,PHOTO_1988.coverage);

  const visibleBlocks=$derived(SURVEY_BLOCKS.filter(b=>earlier||b.year===1993));
  const visibleStreets=$derived(SURVEY_STREETS.filter(s=>earlier||s.year===1993));
  const bounds=$derived(earlier?EXTENDED_BOUNDS:PHOTO_BOUNDS);
  const cells=$derived(gridCells(bounds));
  const rows=$derived(mergeCatalogue(catalogue,drafts));
  const crossingReview=$derived(streetReview(rows,visibleStreets));
  const modernCrossings=$derived(streetReview(rows,RESEARCHED_ROADS));
  const chosen=$derived(rows.find(r=>r.id===selectedId)??null);
  const visibleRows=$derived(rows.filter(r=>earlier||pointInPhoto(...centroid(r.pts))));
  const list=$derived(rows.filter(r=>{
    const text=(r.name+' '+r.id+' '+r.grid+' '+(r.sourceKey??'')+' '+(r.blockId??'')+' '+(r.blockName??'')+' '+(r.nearStreet??'')+' '+(r.address??'')+' '+(r.research?.name??'')+' '+(r.research?.modern?.addresses??[]).join(' ')).toLowerCase();
    return (!query||text.includes(query.trim().toLowerCase()))&&(scope!=='crossings'||crossingReview.has(r.id))&&(scope!=='documented'||r.research?.status==='documented')&&(scope!=='candidates'||r.research?.status!=='documented')&&(scope!=='drafts'||r.edited)&&(scope!=='cell'||activeCell&&r.grid===activeCell.label)&&(scope!=='block'||activeBlock&&r.blockId===activeBlock.id);
  }));
  const view=$derived({x:cam.x-width*cam.scale/2,z:cam.z-height*cam.scale/2,w:width*cam.scale,h:height*cam.scale});
  const scaleMeters=$derived([5,10,20,50,100,200,500].reduce((best,n)=>Math.abs(n/cam.scale-85)<Math.abs(best/cam.scale-85)?n:best,5));
  const viewBox=$derived([view.x,view.z,view.w,view.h].join(' '));
  const displayedCells=$derived(cells.filter(c=>c.x+GRID_SIZE>view.x&&c.x<view.x+view.w&&c.z+GRID_SIZE>view.z&&c.z<view.z+view.h));
  const filteredMapRows=$derived(visibleRows.filter(r=>{const c=centroid(r.pts);return c[0]>view.x-160&&c[0]<view.x+view.w+160&&c[1]>view.z-160&&c[1]<view.z+view.h+160;}));
  const hoverRef=$derived(hover?gridAt(...hover):null);
  const currentPoint=$derived(points.length?centroid(points):chosen?centroid(chosen.pts):anchor);
  const currentGrid=$derived(currentPoint?gridAt(...currentPoint):activeCell);
  const hoverBlock=$derived(hover?blockAt(...hover,earlier):null);
  const hoverStreet=$derived(hover?nearestStreet(hover,earlier,25):null);
  const selectedLocation=$derived(currentPoint?locationContext(currentPoint,earlier):null);
  const streetLabels=$derived(visibleStreets.flatMap(s=>labelsOnStreet(s,cam.scale)).filter(l=>l.x>=view.x-20&&l.x<=view.x+view.w+20&&l.z>=view.z-20&&l.z<=view.z+view.h+20));
  const blockLabels=$derived(visibleBlocks.map(b=>({...b,labelPoint:centroid(b.pts)})).filter(b=>b.labelPoint[0]>view.x-80&&b.labelPoint[0]<view.x+view.w+80&&b.labelPoint[1]>view.z-80&&b.labelPoint[1]<view.z+view.h+80));
  const selectedBounds=$derived(chosen?footprintBounds(chosen.pts):null);
  const editingOutline=$derived(mode==='form'?points:mode==='select'&&chosen?chosen.pts:[]);
  const outlineCenter=$derived(editingOutline.length?centroid(editingOutline):null);
  const outlineRotation=$derived(editingOutline.length>=3?(dragRotatePoint??rotationHandle(editingOutline,outlineCenter,cam.scale)):null);
  const outlineMetrics=$derived(footprintMetrics(editingOutline));
  const currentCrossings=$derived(streetCrossings(editingOutline,visibleStreets));
  const currentStreetAxis=$derived(nearestStreetAxis(outlineCenter,visibleStreets));
  const outlineValid=$derived(editingOutline.length<3||validFootprint(editingOutline));
  const visibleRefs=$derived(references.filter(r=>{const b=footprintBounds(r.pts);return b.minX<view.x+view.w&&b.maxX>view.x&&b.minZ<view.z+view.h&&b.maxZ>view.z;}));
  const visibleAddresses=$derived(addressPoints.filter(a=>insideView(a.point)));
  const addressResults=$derived(query.trim().length>1?addressPoints.filter(a=>a.label.toLowerCase().includes(query.trim().toLowerCase())).slice(0,6):[]);
  const nearbyAddresses=$derived(outlineCenter?addressPoints.map(a=>({...a,distance:Math.hypot(a.point[0]-outlineCenter[0],a.point[1]-outlineCenter[1]),inside:editingOutline.length>2&&pointInPoly(...a.point,editingOutline)})).filter(a=>a.inside||a.distance<65).sort((a,b)=>Number(b.inside)-Number(a.inside)||a.distance-b.distance).slice(0,4):[]);
  const coordinates=$derived(currentPoint?toLonLat(...currentPoint):null);
  const mapboxAlpha=$derived(mapboxOn&&mapboxReady?Number(mapboxOpacity):0);

  function setMapbox(on){
    mapboxError='';mapboxReady=false;
    if(on&&!mapboxToken.startsWith('pk.')){mapboxOn=false;mapboxError='Enter a public Mapbox token (pk.…), or use LINZ without a token.';modernOpen=true;return;}
    mapboxOn=on;if(on)mapboxConnection++;
  }
  async function loadReferences(){
    refController?.abort();const controller=new AbortController();refController=controller;const seq=++refSeq;
    modernOpen=true;showLinz=true;showAddresses=true;referenceError='';loadingRefs=true;
    const b={minX:Math.max(view.x,cam.x-700,EXTENDED_BOUNDS.minX-100),maxX:Math.min(view.x+view.w,cam.x+700,EXTENDED_BOUNDS.maxX+100),minZ:Math.max(view.z,cam.z-700,EXTENDED_BOUNDS.minZ-100),maxZ:Math.min(view.z+view.h,cam.z+700,EXTENDED_BOUNDS.maxZ+100)};
    if(b.minX>=b.maxX||b.minZ>=b.maxZ){loadingRefs=false;referenceError='Pan onto the historical waterfront first.';return;}
    const result=await Promise.allSettled([loadLinz('buildings',b,{signal:controller.signal}),loadLinz('addresses',b,{signal:controller.signal})]);
    if(seq!==refSeq||controller.signal.aborted)return;
    const [buildings,addresses]=result;
    const merge=(old,loaded)=>[...new Map([...old,...loaded].map(v=>[v.id,v])).values()];
    if(buildings.status==='fulfilled')references=merge(references,buildings.value.records);
    if(addresses.status==='fulfilled')addressPoints=merge(addressPoints,addresses.value.records);
    const failed=result.filter(r=>r.status==='rejected');
    referenceError=failed.length?'Some LINZ data could not load. Zoom in and retry or import WGS84 GeoJSON. '+failed[0].reason.message:'';
    const partial=result.some(r=>r.status==='fulfilled'&&r.value.partial);
    referenceStatus=references.length+' modern roof outlines · '+addressPoints.length+' addresses loaded'+(partial?' · zoom in for the rest':'');
    loadingRefs=false;
  }
  async function importReference(e){
    try{
      const f=e.currentTarget.files?.[0];if(!f)return;
      const data=JSON.parse(await f.text());const b=parseLinzGeoJSON(data,'buildings'),a=parseLinzGeoJSON(data,'addresses');
      if(!b.length&&!a.length)throw new Error('No Wellington WGS84 roof or address features in that GeoJSON.');
      references=[...new Map([...references,...b].map(v=>[v.id,v])).values()];addressPoints=[...new Map([...addressPoints,...a].map(v=>[v.id,v])).values()];
      modernOpen=true;showLinz=true;showAddresses=true;referenceStatus=references.length+' imported/loaded modern outlines · '+addressPoints.length+' addresses';referenceError='';
    }catch(e){referenceError=e.message;}finally{if(refFile)refFile.value='';}
  }
  function useAddress(a){
    if(!a)return;
    if(mode!=='form'&&chosen)edit(chosen);
    if(mode!=='form'&&mode!=='draw')return fail('Select or draw a historical building first.');
    address=a.label;addressSource='modern-linz';activeAddress=a;announce('Modern address attached; verify that it applied in 1993.');
  }
  function useModernOutline(ref,replace=false){
    if(!ref)return;
    if(ref.holes.length||ref.pts.length>200||!validFootprint(ref.pts))return fail('This roof is complex or has internal courtyards. Trace it manually rather than discarding geometry.');
    if(!inHistoricalCoverage(centroid(ref.pts)))return fail('This roof is outside the historical aerial coverage.');
    if(replace){
      if(!chosen&&mode!=='form')return fail('Select a historical building first.');
      if(mode!=='form'&&chosen)edit(chosen);
      if(mode!=='form')return;
      rememberOutline();points=clonePts(ref.pts);
    }else{
      startNew('draw');mode='form';points=clonePts(ref.pts);name=ref.name;
    }
    geometry='roof';source='linz-modern';linzId=ref.id;reviewStatus='approximate';selectedCorner=null;referencePick=false;
    showBuildings=true;fit(footprintBounds(points),30);announce('Modern roof copied into a draft. Compare it with the 1993 photo before saving.');
  }
  function rememberOutline(before=points){undoStack=[...undoStack.slice(-29),clonePts(before)];}
  function undoOutline(){if(!undoStack.length)return;points=undoStack.at(-1);undoStack=undoStack.slice(0,-1);selectedCorner=null;error='';}
  function acceptOutline(next){
    if(next.length>=3&&!validFootprint(next))return fail('The outline would cross itself or collapse.');
    if(next.some(p=>!p.every(Number.isFinite)||p.some(n=>Math.abs(n)>=4000)))return fail('Position is outside the allowed survey frame.');
    rememberOutline();points=next;error='';
  }
  function nudgeCentre(axis,value){if(!outlineCenter||!Number.isFinite(value))return;const d=value-outlineCenter[axis];acceptOutline(moveOutline(points,axis===0?d:0,axis===1?d:0));}
  function setRotation(value){if(!outlineMetrics||!Number.isFinite(value))return;acceptOutline(rotateOutline(points,outlineCenter,shortestAxisTurn(outlineMetrics.rotation,((value%180)+180)%180)));}
  function addCorner(){
    if(points.length<3||points.length>=200)return;
    const i=selectedCorner??0,j=(i+1)%points.length,p=points[i],q=points[j];
    rememberOutline();points=insertCorner(points,i,[(p[0]+q[0])/2,(p[1]+q[1])/2]);selectedCorner=i+1;
  }
  function removeCorner(){
    if(selectedCorner===null||points.length<=3)return;
    const next=points.filter((_,i)=>i!==selectedCorner);
    if(validFootprint(next)){rememberOutline();points=next;selectedCorner=null;}else fail('Removing that corner would make an invalid footprint.');
  }
  function closestLinzCorner(p){
    if(!snapLinz||!showLinz)return p;
    let best=p,d=cam.scale*11;
    for(const b of visibleRefs)for(const q of b.pts){const r=Math.hypot(p[0]-q[0],p[1]-q[1]);if(r<d){best=q;d=r;}}
    return best;
  }
  function pickModern(p){
    if(showAddresses){
      const a=visibleAddresses.map(a=>({...a,d:Math.hypot(a.point[0]-p[0],a.point[1]-p[1])})).filter(a=>a.d<cam.scale*12).sort((a,b)=>a.d-b.d)[0];
      if(a){activeAddress=a;activeReference=null;announce(a.label+' · modern LINZ address');return true;}
    }
    if(showLinz){
      const ref=visibleRefs.filter(r=>pointInPoly(...p,r.pts)&&!r.holes.some(h=>pointInPoly(...p,h))).sort((a,b)=>polygonArea(a.pts)-polygonArea(b.pts))[0];
      if(ref){activeReference=ref;activeAddress=null;announce(ref.name+' · current LINZ roof outline');return true;}
    }
    activeReference=null;activeAddress=null;return false;
  }

  // Screen-sized labels, rotated along the local road instead of across blocks.
  function labelsOnStreet(s,scale){
    const major=['jervois','customhouse','waterloo','cable','cable-east','wakefield','taranaki','oriental','featherston','lambton','whitmore'].includes(s.id);
    if(scale>1.6&&!major)return [];
    const lengths=s.pts.slice(1).map((p,i)=>Math.hypot(p[0]-s.pts[i][0],p[1]-s.pts[i][1]));
    const total=lengths.reduce((n,l)=>n+l,0);
    if(total/scale<s.name.length*5.5+12)return [];
    const count=Math.max(1,Math.floor(total/Math.max(135,scale*220)));
    return Array.from({length:count},(_,i)=>{
      let d=total*(i+.5)/count,j=0;
      while(j<lengths.length-1&&d>lengths[j]){d-=lengths[j];j++;}
      const a=s.pts[j],b=s.pts[j+1],t=d/(lengths[j]||1);
      let angle=Math.atan2(b[1]-a[1],b[0]-a[0])*180/Math.PI;
      if(angle>90)angle-=180;if(angle< -90)angle+=180;
      return {id:s.id+'-'+i,x:a[0]+(b[0]-a[0])*t,z:a[1]+(b[1]-a[1])*t,angle,name:s.name,year:s.year,approx:s.approx};
    });
  }
  function chooseBlock(b,move=true){
    if(!b)return;
    if(b.year===1988)earlier=true;
    showBlocks=true;activeBlock=b;selectedId=null;anchor=null;points=[];mode='select';editingId=null;
    activeCell=gridAt(...centroid(b.pts));scope='block';query='';
    if(move)fit(footprintBounds(b.pts),55);
    announce(b.id+' · '+b.name+' selected.');
  }
  function focusStreet(s){
    if(s.year===1988)earlier=true;
    showStreets=true;selectedId=null;activeBlock=null;activeCell=null;anchor=null;scope='all';query=s.name;
    fit(footprintBounds(s.pts),80);announce(s.name+' · '+(s.year===1988?'1988 reference':'1993 aerial')+(s.approx?' · approximate trace':''));
  }
  function findReference(){
    const q=query.trim().toLowerCase();
    const b=SURVEY_BLOCKS.find(b=>b.id.toLowerCase()===q||b.name.toLowerCase()===q);
    if(b)return chooseBlock(b);
    const street=SURVEY_STREETS.find(s=>s.name.toLowerCase()===q||s.id===q);
    if(street)return focusStreet(street);
    const namedBlocks=SURVEY_BLOCKS.filter(b=>b.name.toLowerCase().includes(q));
    const namedStreets=SURVEY_STREETS.filter(s=>s.name.toLowerCase().includes(q));
    if(q&&namedBlocks.length===1&&namedStreets.length===0)return chooseBlock(namedBlocks[0]);
    if(q&&namedStreets.length===1&&namedBlocks.length===0)return focusStreet(namedStreets[0]);
    if(parseGrid(query))gotoGrid();
    else if(list.length===1)select(list[0]);
    else if(!list.length)announce('No matching buildings. Use Jump to street / block to browse the mapped reference areas.');
  }
  function announce(text){status=text;error='';}
  function fail(text){error=text;status='';}
  function saveDrafts(next){
    drafts=next;
    try{localStorage.setItem(SURVEY_STORAGE,JSON.stringify(exportSurvey(next)));storageOkay=true;}
    catch{storageOkay=false;fail('Local storage unavailable. Download your survey before leaving.');}
  }
  function viewAt(x,z,scale){
    cam={x:Math.max(bounds.minX-100,Math.min(bounds.maxX+100,x)),z:Math.max(bounds.minZ-100,Math.min(bounds.maxZ+100,z)),scale:Math.max(.075,Math.min(5,scale))};
  }
  function fit(b=bounds,padding=45){
    viewAt((b.minX+b.maxX)/2,(b.minZ+b.maxZ)/2,Math.max((b.maxX-b.minX+padding*2)/width,(b.maxZ-b.minZ+padding*2)/height));
  }
  function fitRoutes(){
    const pts=[...currentRoutes.flatMap(r=>r.points),...(showGame?currentGame.flatMap(r=>r.points):[])];
    if(!pts.length)return fit();
    if(currentRoutes.some(r=>r.requires1988))earlier=true;
    fit(footprintBounds(pts),65);
  }
  function changeRouteYear(e){
    routeYear=e.currentTarget.value;
    if(visibleRouteGroups(routeYear).some(r=>r.requires1988))earlier=true;
  }
  function focusRegion(r){
    if(r.early)earlier=true;
    viewAt(r.x,r.z,r.span/Math.min(width,height));
    activeCell=gridAt(r.x,r.z);activeBlock=blockAt(r.x,r.z,earlier);scope='all';
  }
  function zoom(f,world=[cam.x,cam.z]){
    const next=Math.max(.075,Math.min(5,cam.scale*f));
    const ratio=next/cam.scale;
    viewAt(world[0]+(cam.x-world[0])*ratio,world[1]+(cam.z-world[1])*ratio,next);
  }
  function position(e){
    const rect=svg?.getBoundingClientRect();if(!rect?.width)return null;
    return [view.x+(e.clientX-rect.left)/rect.width*view.w,view.z+(e.clientY-rect.top)/rect.height*view.h];
  }
  function onWheel(e){e.preventDefault();if(gesture&&gesture.kind!=='pan')return;const p=position(e);if(p)zoom(Math.exp(Math.max(-160,Math.min(160,e.deltaY))*.0025),p);}
  function pointerDown(e){
    if(e.button!==0&&e.button!==1)return;
    const p=position(e);if(!p)return;
    if(e.button===0&&!referencePick&&editingOutline.length&&(mode==='select'||mode==='form')){
      const dist=q=>Math.hypot(q[0]-p[0],q[1]-p[1]),limit=cam.scale*10;
      let kind=null,index=null;
      if(outlineRotation&&dist(outlineRotation)<limit)kind='rotate';
      else if(outlineCenter&&dist(outlineCenter)<limit)kind='move';
      else if(editingOutline.length>1){const hits=editingOutline.map((q,i)=>({i,d:dist(q)})).sort((a,b)=>a.d-b.d);if(hits[0].d<limit){kind='corner';index=hits[0].i;}}
      if(kind){
        if(mode==='select'&&chosen)edit(chosen);
        selectedCorner=kind==='corner'?index:null;
        gesture={id:e.pointerId,kind,index,original:clonePts(points),origin:p,center:centroid(points),moved:false,x:e.clientX,y:e.clientY};
        svg.setPointerCapture?.(e.pointerId);e.preventDefault();return;
      }
    }
    gesture={id:e.pointerId,kind:'pan',x:e.clientX,y:e.clientY,start:{...cam},moved:false};
    svg.setPointerCapture?.(e.pointerId);
  }
  function pointerMove(e){
    hover=position(e);
    if(!gesture||e.pointerId!==gesture.id)return;
    const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y;
    if(Math.hypot(dx,dy)>4)gesture.moved=true;
    if(!gesture.moved)return;
    if(gesture.kind==='pan'){viewAt(gesture.start.x-dx*gesture.start.scale,gesture.start.z-dy*gesture.start.scale,gesture.start.scale);return;}
    const p=hover;if(!p)return;
    if(gesture.kind==='move')points=moveOutline(gesture.original,p[0]-gesture.origin[0],p[1]-gesture.origin[1]);
    else if(gesture.kind==='corner')points=moveCorner(gesture.original,gesture.index,closestLinzCorner(p));
    else if(gesture.kind==='rotate'){let a=angleDelta(gesture.origin,p,gesture.center);if(e.shiftKey)a=Math.round(a/15)*15;points=rotateOutline(gesture.original,gesture.center,a);dragRotatePoint=rotateOutline([rotationHandle(gesture.original,gesture.center,cam.scale)],gesture.center,a)[0];}
  }
  function pointerUp(e){
    if(!gesture||e.pointerId!==gesture.id)return;
    const g=gesture;gesture=null;dragRotatePoint=null;
    if(svg.hasPointerCapture?.(e.pointerId))svg.releasePointerCapture(e.pointerId);
    if(g.kind!=='pan'){
      if(g.moved){if((points.length>=3&&!validFootprint(points))||points.some(p=>p.some(n=>!Number.isFinite(n)||Math.abs(n)>=4000))){points=g.original;fail('Invalid outline; the previous corners were restored.');}else{rememberOutline(g.original);error='';}}
      return;
    }
    if(!g.moved&&e.button!==1){const p=position(e);if(p)mapClick(p);}
  }
  function cancelGesture(){if(gesture&&gesture.kind!=='pan')points=gesture.original;gesture=null;dragRotatePoint=null;}
  function mapClick(p){
    if(referencePick){pickModern(p);return;}
    if(!pointInPhoto(...p)&&!(earlier&&pointInPoly(...p,PHOTO_1988.coverage)))return fail('That point is outside the displayed historical photograph.');
    activeCell=gridAt(...p);activeBlock=blockAt(...p,earlier);hover=p;
    if(mode==='draw'){
      if(points.length>=200)return fail('A footprint is limited to 200 corners.');
      if(points.length>=3&&Math.hypot(points[0][0]-p[0],points[0][1]-p[1])<Math.max(.25,cam.scale*9))return finishOutline();
      points=[...points,p.map(v=>round(v))];return;
    }
    if(mode==='pin'){
      points=[p.map(v=>round(v))];geometry='pin';mode='form';anchor=p;
      source=sourceForPoint(p);
      announce('Pin placed. Name the building and save the reference.');return;
    }
    if(mode==='form')return;
    const hit=filteredMapRows.filter(r=>r.pts.length>=3&&pointInPoly(...p,r.pts)||Math.hypot(centroid(r.pts)[0]-p[0],centroid(r.pts)[1]-p[1])<cam.scale*9)
      .sort((a,b)=>(a.pts.length===1?0:polygonArea(a.pts))-(b.pts.length===1?0:polygonArea(b.pts)))[0];
    if(hit&&showBuildings)select(hit,false);
    else {
      selectedId=null;anchor=p;
      scope=showBlocks&&activeBlock?'block':showGrid?'cell':'all';
      announce(activeBlock&&showBlocks?activeBlock.id+' · '+activeBlock.name+' selected. Choose a building, or trace a new one.':'Position '+activeCell?.label+' selected. Choose a building, or trace a new one.');
    }
  }
  function select(r,move=true){
    if(!r)return;
    selectedId=r.id;editingId=null;mode='select';points=[];anchor=null;error='';selectedCorner=null;undoStack=[];referencePick=false;
    const c=centroid(r.pts);activeCell=gridAt(...c);activeBlock=blockAt(...c,true);
    if(move){
      if(!pointInPhoto(...c))earlier=true;
      const b=footprintBounds(r.pts);
      fit(b,65);scope='all';
    }
  }
  function gotoGrid(){
    const cell=parseGrid(query);if(!cell)return fail('Enter a grid reference such as K21.');
    if(cell.x>EXTENDED_BOUNDS.maxX||cell.z>EXTENDED_BOUNDS.maxZ)return fail('This grid square is outside the historical aerials.');
    if(cell.x>PHOTO_BOUNDS.maxX||cell.z>PHOTO_BOUNDS.maxZ)earlier=true;
    activeCell=cell;activeBlock=null;showGrid=true;selectedId=null;anchor=null;query='';scope='cell';fit(cellBounds(cell),75);announce('Grid '+cell.label+' selected.');
  }
  function startNew(kind){
    editingId=null;selectedId=null;points=[];mode=kind;name='';modelHeight='';notes='';address='';addressSource='unknown';reviewStatus='approximate';roof='unknown';storeys='';fromYear='';untilYear='';linzId=null;selectedCorner=null;undoStack=[];referencePick=false;geometry=kind==='pin'?'pin':'base';source=anchor?sourceForPoint(anchor):'1993';
    if(kind==='pin'&&anchor){points=[anchor.map(v=>round(v))];mode='form';}
    announce(kind==='draw'?'Click each building corner. Click the first corner or Finish outline to close.':mode==='form'?'Name the pin and save.':'Click the building on the aerial.');
  }
  function edit(r,redraw=false){
    editingId=r.id;selectedId=r.id;name=r.name;modelHeight=r.height??'';notes=r.notes??'';source=r.source==='linz-modern'?'linz-modern':r.source==='1988'||!pointInPhoto(...centroid(r.pts))?'1988':'1993';geometry=r.geometry??'base';address=r.address??'';addressSource=r.addressSource??'unknown';reviewStatus=r.reviewStatus??'approximate';roof=r.roof??'unknown';storeys=r.storeys??'';fromYear=r.from??'';untilYear=r.until??'';linzId=r.linzId??null;selectedCorner=null;undoStack=[];referencePick=false;
    if(redraw){mode='draw';points=[];if(!pointInPhoto(...centroid(r.pts)))earlier=true;announce('Trace the corrected footprint; no game data will be changed yet.');}
    else {mode='form';points=r.pts.map(p=>[...p]);announce('Drag corners, centre or rotation handle, then save your draft.');}
  }
  function finishOutline(){
    if(!validFootprint(points))return fail('Trace at least three distinct corners in order, without crossing edges.');
    if(geometry==='pin')geometry='base';
    const c=centroid(points);source=sourceForPoint(c);mode='form';announce('Outline finished. Confirm the name and footprint type.');
  }
  function undoPoint(){points=points.slice(0,-1);error='';}
  function cancel(){cancelGesture();mode='select';points=[];editingId=null;selectedCorner=null;undoStack=[];referencePick=false;error='';status='';}
  function save(){
    try{
      const prior=editingId?rows.find(r=>r.id===editingId):null;
      const id=prior?.id??'N'+Date.now().toString(36).toUpperCase()+'-'+Math.random().toString(36).slice(2,5).toUpperCase();
      const rec=normalizeRecord({id,sourceKey:prior?.sourceKey??null,name,height:modelHeight,geometry,notes,source,address,addressSource,reviewStatus,roof,storeys,from:fromYear,until:untilYear,linzId,style:prior?.style??'',pts:points});
      const others=drafts.filter(r=>r.id!==id&&(!rec.sourceKey||r.sourceKey!==rec.sourceKey));
      saveDrafts([...others,rec]);selectedId=rec.id;activeCell=gridAt(...rec.center);activeBlock=blockAt(...rec.center,earlier);mode='select';points=[];editingId=null;selectedCorner=null;undoStack=[];referencePick=false;scope='all';query='';
      if(storageOkay)announce('Saved '+rec.grid+' · '+rec.name+' to your survey.');
    }catch(e){fail(e.message);}
  }
  function deleteDraft(r){
    if(!r.edited)return;
    if(!confirm('Remove this draft correction? The existing game model is not changed.'))return;
    saveDrafts(drafts.filter(d=>d.id!==r.id));cancel();selectedId=r.sourceKey?catalogue.find(b=>b.sourceKey===r.sourceKey)?.id??null:null;
    announce('Draft removed.');
  }
  function download(){
    const blob=new Blob([JSON.stringify(exportSurvey(drafts),null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='wellington-1993-building-survey.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    announce('Survey JSON downloaded. Send it back in chat so we can build the models.');
  }
  async function copy(text,label){
    try {await navigator.clipboard.writeText(text);announce(label);}
    catch {fail('Clipboard not available. Download the survey JSON instead.');}
  }
  async function loadFile(e){
    try{
      const file=e.currentTarget.files?.[0];if(!file)return;
      const incoming=importSurvey(await file.text());const map=new Map(drafts.map(r=>[r.sourceKey??r.id,r]));
      for(const r of incoming)map.set(r.sourceKey??r.id,r);
      saveDrafts([...map.values()]);scope='drafts';query='';announce('Imported '+incoming.length+' building reference(s).');
    }catch(e){fail(e.message);}finally{if(fileInput)fileInput.value='';}
  }
  function keyboard(e){
    if(e.key==='Escape')cancel();
    if(mode==='form'&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'&&!['INPUT','TEXTAREA'].includes(e.target?.tagName)){e.preventDefault();undoOutline();}
    if(mode==='draw'&&e.key==='Enter')finishOutline();
    if(mode==='draw'&&e.key==='Backspace'&&!['INPUT','TEXTAREA'].includes(e.target?.tagName)){e.preventDefault();undoPoint();}
  }
  onMount(()=>{
    if(new URLSearchParams(window.location.search).get('review')==='1'){
      showCrossings=true;showBlocks=false;showLabels=false;showStreets=true;
      routeYear='1993';showGame=true;scope='crossings';modernOpen=true;
      if(mapboxToken.startsWith('pk.'))setMapbox(true);
    }
    try {const val=localStorage.getItem(SURVEY_STORAGE);if(val)drafts=importSurvey(val);}
    catch {storageOkay=false;error='A saved survey could not be loaded. You can import a backup.';}
    resizeObserver=new ResizeObserver(entries=>{const {width:w,height:h}=entries[0].contentRect;if(w>0&&h>0){width=w;height=h;if(!ready){ready=true;fit({minX:-265,minZ:-1080,maxX:640,maxZ:435},65);}}});
    resizeObserver.observe(viewport);
    svg.addEventListener('wheel',onWheel,{passive:false});window.addEventListener('keydown',keyboard);
    return()=>{refController?.abort();resizeObserver.disconnect();svg?.removeEventListener('wheel',onWheel);window.removeEventListener('keydown',keyboard);};
  });
</script>
{#snippet alignmentDetails()}
  {#if currentStreetAxis&&currentStreetAxis.distance<100&&outlineMetrics}
    <div class="alignment-detail">
      <b>Street alignment</b>
      <small>{currentStreetAxis.name} · local centreline angle {round(currentStreetAxis.angle,1)}° · {round(currentStreetAxis.distance,1)} m from building centre.</small>
      {#if currentCrossings.length}<span class="crossing-warning">{#each currentCrossings as hit}<span>{hit.name}: {round(hit.metres,1)} m inside outline{hit.approx||hit.year===1988?' (approx.)':''}</span>{/each}</span>{:else}<small>No traced street centreline crosses this outline.</small>{/if}
      <small>Angles are clockwise from game east. Confirm frontage and historical evidence; don't automatically rotate to match.</small>
    </div>
  {/if}
{/snippet}


<svelte:head>
  <title>1993 Building Survey · Wellington Street Races</title>
  <meta name="description" content="Trace the historical waterfront buildings on the original 1993 aerial, using street-aligned blocks, named streets and exact game coordinates." />
</svelte:head>
<div class="survey">
  <header>
    <div class="identity"><a href="/" class="back" title="Back to the race">‹ <span>Race</span></a><div><h1>1993 Building Survey</h1><p>Wellington waterfront · footprint editor</p></div></div>
    <div class="actions">
      <span class="save-status"><span class:bad={!storageOkay}></span>{storageOkay?'Saved on this device':'Export to keep your work'}</span>
      <button onclick={()=>fileInput?.click()}>Import</button>
      <input type="file" accept=".json,application/json" bind:this={fileInput} onchange={loadFile} hidden />
      <button onclick={()=>copy(JSON.stringify(exportSurvey(drafts),null,2),'Survey copied. Paste it into our chat.')}>Copy survey</button>
      <button class="primary" onclick={download}>Export JSON <span class="count">{drafts.length}</span></button>
    </div>
  </header>

  <main>
    <section class="map-pane" aria-label="Historical aerial map">
      <div class="map-toolbar">
        <div class="layers">
          <label><input type="checkbox" bind:checked={showBlocks}/> Street blocks</label>
          <label><input type="checkbox" bind:checked={showStreets}/> Historic street traces</label>
          <label><input type="checkbox" bind:checked={showRescanRoads}/> LINZ street map</label>
          <label><input type="checkbox" bind:checked={showScannedRoofs}/> Matched roofs</label>
          <label><input type="checkbox" bind:checked={showCrossings}/> Crossing flags</label>
          <label><input type="checkbox" bind:checked={showGrid}/> 50 m grid</label>
          <label><input type="checkbox" bind:checked={showBuildings}/> Buildings</label>
          <label><input type="checkbox" bind:checked={showLabels}/> Building IDs</label>
          <label><input type="checkbox" bind:checked={showCorners}/> Corners</label>
          <label class="early"><input type="checkbox" bind:checked={earlier} onchange={()=>{if(!earlier){prefer1988=false;if(activeBlock?.year===1988){activeBlock=null;scope='all';}}}}/> 1988 extension</label>
          <label class="early"><input type="checkbox" bind:checked={prefer1988} onchange={()=>{if(prefer1988)earlier=true;}}/> Prefer 1988 photo</label>
        </div>
        <select aria-label="Jump to street or block" onchange={e=>{const val=e.currentTarget.value;if(val.startsWith('a:'))focusRegion(regions[Number(val.slice(2))]);if(val.startsWith('b:'))chooseBlock(SURVEY_BLOCKS.find(b=>b.id===val.slice(2)));if(val.startsWith('s:'))focusStreet(SURVEY_STREETS.find(s=>s.id===val.slice(2)));e.currentTarget.value='';}}>
          <option value="" selected>Jump to street / block…</option>
          <optgroup label="Areas">{#each regions as region,i}<option value={'a:'+i}>{region.name}</option>{/each}</optgroup>
          <optgroup label="Street blocks / wharves">{#each SURVEY_BLOCKS as b}<option value={'b:'+b.id}>{b.id} · {b.name}{b.year===1988?' (1988)':''}</option>{/each}</optgroup>
          <optgroup label="Streets">{#each SURVEY_STREETS as s}<option value={'s:'+s.id}>{s.name}{s.year===1988?' (1988)':''}</option>{/each}</optgroup>
        </select>
      </div>
      <div class="reference-toolbar">
        <button class:active-reference={modernOpen} onclick={()=>modernOpen=!modernOpen}>Modern reference {modernOpen?'−':'+'}</button>
        <span class="ref-state">{documentedCount} documented sites · {correctedCount} fitted · {candidateCount} spatial candidates</span>
        {#if loadingRefs}<span class="ref-state">Loading LINZ…</span>{:else if referenceStatus}<span class="ref-state">{referenceStatus}</span>{/if}
        {#if modernOpen}
          <div class="reference-controls">
            <button onclick={loadReferences} disabled={loadingRefs}>{loadingRefs?'Loading…':'Load LINZ in view'}</button>
            <label><input type="checkbox" bind:checked={showLinz}/> Modern roofs</label>
            <label><input type="checkbox" bind:checked={showAddresses}/> Address numbers</label>
            <label><input type="checkbox" bind:checked={referencePick}/> Pick reference</label>
            <button onclick={()=>refFile?.click()}>Import GeoJSON</button><input hidden type="file" accept=".geojson,.json,application/json" bind:this={refFile} onchange={importReference}/>
            <label><input type="checkbox" checked={mapboxOn} onchange={e=>setMapbox(e.currentTarget.checked)}/> Mapbox streets</label>
            {#if mapboxOn}<label>Map opacity <input type="range" min=".1" max="1" step=".05" bind:value={mapboxOpacity}/></label>{/if}
            {#if !mapboxToken.startsWith('pk.')||mapboxError}<input type="password" aria-label="Public Mapbox token" placeholder="Mapbox public pk.… token" bind:value={mapboxToken}/><button onclick={()=>setMapbox(true)}>Connect</button>{/if}
          </div>
          <p class="ref-state">Modern LINZ data is for comparison, not evidence of a 1993 building or address.</p>
          {#if referenceError||mapboxError}<p class="reference-error">{referenceError||mapboxError}</p>{/if}
        {/if}
      </div>
      <div class="route-toolbar" aria-label="Circuit year comparison">
        <div class="route-controls">
          <label for="route-year">Circuit overlay</label>
          <select id="route-year" value={routeYear} onchange={changeRouteYear}>
            <option value="all">All race years</option>
            {#each YEARS as year}<option value={String(year)}>{year}</option>{/each}
            <option value="none">No route</option>
          </select>
          <button onclick={fitRoutes} disabled={routeYear==='none'}>Fit routes</button>
          <button disabled={!activeCell||routeYear==='none'} onclick={()=>copy('Route check · '+(routeYear==='all'?'all years':routeYear)+(activeBlock?' · block '+activeBlock.id+' '+activeBlock.name:'')+' · grid '+activeCell.label+(currentPoint?' · world X '+round(currentPoint[0],1)+', Z '+round(currentPoint[1],1)+' m':'')+'\nCorrection: ', 'Route position copied. Paste into chat and describe the correction.')}>Copy map reference</button>
          <label><input type="checkbox" bind:checked={showGame}/> Compare game lines</label>
        </div>
        <div class="route-keys">
          {#if showRescanRoads}
            <g pointer-events="none">
              {#each RESEARCHED_ROADS as r (r.id)}
                <polyline points={ptsString(r.pts)} fill="none" stroke="#7bedaa" stroke-opacity=".8" stroke-width="1.25" stroke-dasharray="2 3" vector-effect="non-scaling-stroke"/>
              {/each}
            </g>
          {/if}
          {#if showScannedRoofs}
            <g pointer-events="none">
              {#each filteredMapRows.filter(r=>r.research?.modern) as r (r.id)}
                <polygon points={ptsString(r.research.modern.pts)} fill="#b69aff" fill-opacity=".08" stroke="#d3adff" stroke-width="1.6" stroke-dasharray="4 3" vector-effect="non-scaling-stroke"/>
              {/each}
            </g>
          {/if}
          {#each currentRoutes as r (r.id)}
            <span class="route-key"><i style:background={r.color}></i>{r.label} <small>{(routeLength(r.points)/1000).toFixed(2)} km est.</small></span>
          {/each}
          {#if showGame&&currentGame.length}<span class="route-key"><i class="dashed"></i> Current game</span>{/if}
          {#if routeYear==='all'}<span class="route-hint">Shared stretches overlap; select a year to isolate it.</span>{/if}
        </div>
        {#if selectedRoute}<p class="route-hint">{selectedRoute.description}</p>{/if}
        {#if routeYear!=='none'}
          <details class="research">
            <summary>Historical route notes &amp; areas to verify</summary>
            <p>Coloured lines are <strong>provisional road-aligned reconstructions</strong>, not surveyed race-day courses. The 1993 aerial and 1988 extension do not establish every year's temporary chicanes or later demolition. Some documented changes (1991, 1994) have no verified geometry yet. No race was held in 1995. Select a year and toggle “Compare game lines” to see discrepancies.</p>
            <div class="review-areas">{#each ROUTE_REVIEW as area (area.id)}<button onclick={()=>{focusRegion(area);announce(area.note);}} title={area.note}>{area.name}</button>{/each}</div>
            <div class="source-links">{#each ROUTE_SOURCES as ref}<a href={ref.url} target="_blank" rel="noreferrer">{ref.name} ↗</a>{/each}</div>
          </details>
        {/if}
      </div>
      <div class="map-viewport" bind:this={viewport} class:drawing={mode==='draw'||mode==='pin'}>
        {#if mapboxOn}{#key mapboxConnection}<SurveyMapbox token={mapboxToken} {cam} {width} {height} onReady={()=>{mapboxReady=true;mapboxError='';}} onPending={()=>{mapboxReady=false;mapboxError='';}} onError={message=>{mapboxError=message;mapboxReady=false;}}/>{/key}{/if}
        <svg bind:this={svg} viewBox={viewBox} role="img" aria-label="1993 aerial, north up. Drag to pan; click to select or trace."
          onpointerdown={pointerDown} onpointermove={pointerMove} onpointerup={pointerUp} onpointercancel={cancelGesture} onpointerleave={()=>hover=null}>
          <defs>
            <clipPath id="early-aerial"><polygon points={ptsString(PHOTO_1988.coverage)}/></clipPath>
            <pattern id="hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="3" height="8" fill="#e7b052" opacity=".32"/></pattern>
          </defs>
          <g opacity={1-mapboxAlpha}>
          {#if earlier}
            <g clip-path="url(#early-aerial)">
              <image href={PHOTO_1988.url} width={PHOTO_1988.w} height={PHOTO_1988.h} transform={photoTransform(PHOTO_1988)} preserveAspectRatio="none"/>
            </g>
          {/if}
          <image href={PHOTO_1993.url} width={PHOTO_1993.w} height={PHOTO_1993.h} transform={photoTransform(PHOTO_1993)} preserveAspectRatio="none" onload={()=>photoReady=true} onerror={()=>photoError=true}/>
          {#if earlier&&prefer1988}<g clip-path="url(#early-aerial)"><image href={PHOTO_1988.url} width={PHOTO_1988.w} height={PHOTO_1988.h} transform={photoTransform(PHOTO_1988)} preserveAspectRatio="none"/></g>{/if}
          </g>
          {#if earlier}<polygon points={ptsString(PHOTO_1988.coverage)} fill="none" stroke="#f8ad42" stroke-dasharray="7 4" vector-effect="non-scaling-stroke" stroke-width="2"/>{/if}
          {#if showBlocks}
            <g pointer-events="none">
              {#each visibleBlocks as b (b.id)}
                {@const selected=activeBlock?.id===b.id}
                {@const colour=b.year===1988?'#efba75':'#b8d3ff'}
                <polygon points={ptsString(b.pts)} fill={selected?'#eeaf49':colour} fill-opacity={selected?.22:.065} stroke={selected?'#ffc15a':colour} stroke-opacity={selected?1:.85} stroke-dasharray={b.year===1988?'5 4':undefined} stroke-width={selected?2.3:1.2} vector-effect="non-scaling-stroke"/>
              {/each}
              {#each blockLabels as b (b.id)}
                {#if cam.scale>.65&&cam.scale<2.2||activeBlock?.id===b.id||!showBuildings}
                  <text x={b.labelPoint[0]} y={b.labelPoint[1]} text-anchor="middle" dominant-baseline="central" class="block-label" class:active-block-label={activeBlock?.id===b.id} font-size={cam.scale*(activeBlock?.id===b.id?13:11)}>{b.id}{#if activeBlock?.id===b.id&&!showBuildings}<tspan x={b.labelPoint[0]} dy={cam.scale*15}>{b.name}</tspan>{/if}</text>
                {/if}
              {/each}
            </g>
          {/if}
          {#if showGrid}
            <g class="grid-lines" pointer-events="none">
              {#each displayedCells as cell (cell.label)}
                <rect x={cell.x} y={cell.z} width={GRID_SIZE} height={GRID_SIZE} fill="none" stroke="#d5e5ee" stroke-opacity={cam.scale>1.35?.24:.45} vector-effect="non-scaling-stroke" stroke-width=".65"/>
                {#if cam.scale<1.35||cam.scale<3&&cell.col%2===0&&cell.row%2===0||activeCell?.label===cell.label}<text x={cell.x+cam.scale*4} y={cell.z+cam.scale*13} font-size={cam.scale*10} class="grid-label">{cell.label}</text>{/if}
              {/each}
            </g>
          {/if}
          {#if activeCell&&showGrid}<rect x={activeCell.x} y={activeCell.z} width={GRID_SIZE} height={GRID_SIZE} fill="#f7b347" fill-opacity=".12" stroke="#ffc15a" stroke-width="2" vector-effect="non-scaling-stroke" pointer-events="none"/>{/if}
          {#if showStreets}
            <g pointer-events="none">
              {#each visibleStreets as s (s.id)}
                <polyline points={ptsString(s.pts)} fill="none" stroke={s.approx||s.year===1988?'#ffc16b':'#8ce6ff'} stroke-opacity=".94" stroke-width="2" stroke-dasharray={s.approx||s.year===1988?'4 3':undefined} vector-effect="non-scaling-stroke"/>
              {/each}
            </g>
          {/if}
          {#each currentRoutes as r (r.id)}
            <path d={r.path} fill="none" stroke="#17212a" stroke-opacity=".65" stroke-width={routeYear==='all'?6.4:4.8} stroke-linejoin="round" vector-effect="non-scaling-stroke" pointer-events="none"/>
          {/each}
          {#if routeYear==='all'}
            {#each currentRoutes as r (r.id)}<path d={r.path} fill="none" stroke={r.color} stroke-opacity=".7" stroke-width="1.7" stroke-linejoin="round" vector-effect="non-scaling-stroke" pointer-events="none"/>{/each}
          {/if}
          {#each currentRoutes as r,i (r.id)}
            <path d={r.path} fill="none" stroke={r.color} stroke-opacity=".97" stroke-width={routeYear==='all'?4.7:3} stroke-linejoin="round" stroke-dasharray={routeYear==='all'?'10 30':undefined} stroke-dashoffset={routeYear==='all'?-i*10:0} vector-effect="non-scaling-stroke" pointer-events="none"/>
          {/each}
          {#if showGame}
            {#each currentGame as r (r.id)}
              <path d={r.path} fill="none" stroke="#18212a" stroke-opacity=".9" stroke-width="3.6" vector-effect="non-scaling-stroke" stroke-dasharray="6 7" pointer-events="none"/>
              <path d={r.path} fill="none" stroke="#f4f7fc" stroke-width="1.6" vector-effect="non-scaling-stroke" stroke-dasharray="6 7" pointer-events="none"/>
            {/each}
          {/if}
          {#if showLinz}
            <g pointer-events="none">
              {#each visibleRefs as r (r.id)}
                <path d={referencePath(r)} fill="#ae9aff" fill-rule="evenodd" fill-opacity={activeReference?.id===r.id ? .24 : .07} stroke={activeReference?.id===r.id?'#ecbcff':'#b29afc'} stroke-width={activeReference?.id===r.id?2.5:1.3} stroke-dasharray="5 3" vector-effect="non-scaling-stroke"/>
              {/each}
            </g>
          {/if}
          {#if showAddresses&&cam.scale<1.1}
            <g pointer-events="none">
              {#each visibleAddresses as a (a.id)}
                <circle cx={a.point[0]} cy={a.point[1]} r={cam.scale*(activeAddress?.id===a.id?5:2.4)} fill="#d0b5ff" opacity=".95"/>
                {#if cam.scale<.65||activeAddress?.id===a.id}<text x={a.point[0]+cam.scale*5} y={a.point[1]-cam.scale*4} font-size={cam.scale*10} class="address-label">{a.number||a.label}</text>{/if}
              {/each}
            </g>
          {/if}
          {#if showBuildings}
            <g pointer-events="none">
              {#each filteredMapRows as r (r.id)}
                {@const c=centroid(r.pts)}
                {@const selected=r.id===selectedId}
                {@const crossing=showCrossings&&crossingReview.has(r.id)}
                {#if r.pts.length===1}<circle cx={c[0]} cy={c[1]} r={cam.scale*(selected?8:5)} fill={selected?'#ffc163':'#f7d18a'} stroke="#14222d" stroke-width="1.5" vector-effect="non-scaling-stroke"/>
                {:else}<polygon points={ptsString(r.pts)} fill={selected?'#ffc163':r.edited?'#ffc163':crossing?'#f77870':'#46d6c8'} fill-opacity={selected&&mode==='form'?.06:selected?.4:r.edited?.27:crossing?.42:.12} stroke={selected?'#ffb83f':r.edited?'#ffbe58':crossing?'#ff887e':'#5ef0db'} stroke-width={selected?2.6:r.edited?1.7:1.1} vector-effect="non-scaling-stroke"/>{/if}
                {#if r.pts.length>=3&&cam.scale<1.3&&!selected}
                  <circle cx={c[0]} cy={c[1]} r={cam.scale*2.8} fill="#78eacb" stroke="#182833" stroke-width="1" vector-effect="non-scaling-stroke"/>
                  {#if showCorners&&cam.scale<.45}{#each r.pts as p}<circle cx={p[0]} cy={p[1]} r={cam.scale*2.4} fill="#9ceee4" stroke="#28444d" vector-effect="non-scaling-stroke" stroke-width=".8"/>{/each}{/if}
                {/if}
                {#if (showLabels&&cam.scale<.95)||selected}
                  <text x={c[0]} y={c[1]} text-anchor="middle" dominant-baseline="central" class:selected-label={selected} class="building-label" font-size={cam.scale*(selected?13:10)}>{r.id}{cam.scale<.32?' · '+r.name:''}</text>
                {/if}
              {/each}
            </g>
          {/if}
          {#if showStreets}
            <g pointer-events="none">
              {#each streetLabels as l (l.id)}
                <text x={l.x} y={l.z} text-anchor="middle" dominant-baseline="central" transform={'rotate('+l.angle+' '+l.x+' '+l.z+')'} class="street-label" class:early-label={l.year===1988} font-size={cam.scale*11.5}>{l.name}</text>
              {/each}
            </g>
          {/if}
          {#if points.length&&mode==='draw'}
            <g pointer-events="none">
              {#if points.length>=3}<polygon points={ptsString(points)} fill="#f5a838" fill-opacity=".2" stroke="#ffc063" stroke-width="2.4" vector-effect="non-scaling-stroke"/>
              {:else if points.length>=2}<polyline points={ptsString(points)} fill="none" stroke="#ffc063" stroke-width="2.4" vector-effect="non-scaling-stroke"/>{/if}
              {#each points as p,i}<circle cx={p[0]} cy={p[1]} r={cam.scale*(i===0?5.5:4)} stroke="#29313c" stroke-width="1.5" vector-effect="non-scaling-stroke" fill={i===0?'#fff3bc':'#ffb554'}/>{/each}
              {#if mode==='draw'&&hover}<polyline points={ptsString([points.at(-1),hover])} stroke="#ffdf9b" stroke-width="1.5" stroke-dasharray="4 3" vector-effect="non-scaling-stroke" fill="none"/>{/if}
            </g>
          {/if}
          {#if editingOutline.length&&outlineCenter}
            <g pointer-events="none">
              {#if editingOutline.length>=3}<polygon points={ptsString(editingOutline)} fill={outlineValid?'#f5b44a':'#f46b6b'} fill-opacity=".18" stroke={outlineValid?'#ffd080':'#ff7777'} stroke-width="2.2" vector-effect="non-scaling-stroke"/>
                {#each editingOutline as p,i}
                  <rect x={p[0]-cam.scale*4.5} y={p[1]-cam.scale*4.5} width={cam.scale*9} height={cam.scale*9} rx={cam.scale*1.3} fill={selectedCorner===i?'#ffe3a7':'#f0f9ff'} stroke="#b76c22" stroke-width="1.5" vector-effect="non-scaling-stroke"/>
                {/each}
                {#if outlineRotation}
                  <line x1={outlineCenter[0]} y1={outlineCenter[1]} x2={outlineRotation[0]} y2={outlineRotation[1]} stroke="#ffc05f" stroke-width="1.4" stroke-dasharray="4 3" vector-effect="non-scaling-stroke"/>
                  <circle cx={outlineRotation[0]} cy={outlineRotation[1]} r={cam.scale*9} fill="#182b38" stroke="#ffd080" stroke-width="2" vector-effect="non-scaling-stroke"/>
                  <text x={outlineRotation[0]} y={outlineRotation[1]} dominant-baseline="central" text-anchor="middle" font-size={cam.scale*15} fill="#ffd080">↻</text>
                {/if}
              {/if}
              <circle cx={outlineCenter[0]} cy={outlineCenter[1]} r={cam.scale*7} fill="#ffbe58" stroke="#2c3339" stroke-width="1.6" vector-effect="non-scaling-stroke"/>
              <path d={'M'+(outlineCenter[0]-cam.scale*4)+','+outlineCenter[1]+'h'+cam.scale*8+'M'+outlineCenter[0]+','+(outlineCenter[1]-cam.scale*4)+'v'+cam.scale*8} stroke="#172630" stroke-width="1.4" vector-effect="non-scaling-stroke"/>
            </g>
          {/if}
          {#if anchor&&mode==='select'}<circle cx={anchor[0]} cy={anchor[1]} r={cam.scale*5} fill="#ffbf54" stroke="#141c22" stroke-width="1.5" vector-effect="non-scaling-stroke" pointer-events="none"/>{/if}
        </svg>
        <div class="compass" aria-label="North up"><strong>N</strong><span>↑</span></div>
        <div class="zoom"><button aria-label="Zoom in" onclick={()=>zoom(.7)}>+</button><button aria-label="Zoom out" onclick={()=>zoom(1.4)}>−</button><button class="fit" onclick={()=>fit()}>Fit</button></div>
        <div class="map-mode">
          {#if photoError}<b>Could not load the 1993 aerial.</b>{:else if !photoReady}<b>Loading original aerial…</b>
          {:else if mode==='draw'}<b>Tracing footprint · {points.length} corners</b><button onclick={undoPoint} disabled={!points.length}>Undo</button><button class="primary" onclick={finishOutline} disabled={points.length<3}>Finish outline</button><button onclick={cancel}>Cancel</button>
          {:else if mode==='pin'}<b>Click a building to place its pin</b><button onclick={cancel}>Cancel</button>
          {:else if referencePick}<b>Click a purple modern roof or address</b><button onclick={()=>referencePick=false}>Done</button>
          {:else if chosen||mode==='form'}<span>Drag corner squares, centre + or rotation ↻ · Shift snaps 15°</span>
          {:else}<span>Drag to pan · scroll to zoom · click a building marker</span>{/if}
        </div>
        <div class="map-footer"><div class="scale"><i style:width={scaleMeters/cam.scale+'px'}></i>{scaleMeters} m</div><span>{hoverBlock?.id??activeBlock?.id??''} {hoverStreet?.name??hoverRef?.label??currentGrid?.label??'—'} {hover?' · X '+round(hover[0],1)+' · Z '+round(hover[1],1):''}</span><span>{prefer1988?'1988 priority · 1993 elsewhere':earlier?'1993 + 1988 companion':'Original 1993 aerial'}</span></div>
      </div>
      <div class="legend"><span><i class="block-key"></i> Approx. street blocks, not legal boundaries</span><span><i class="teal"></i> Existing footprints</span><span><i class="orange"></i> Your drafts</span>{#if showCrossings}<span><i class="crossing-key"></i> Centreline crossing (review)</span>{/if}<span>Amber dashed: 1988 reference</span>{#if showRescanRoads}<span style="color:#7bedaa">Green dotted: modern LINZ streets</span>{/if}{#if showScannedRoofs}<span style="color:#d3adff">Purple: matched modern roofs</span>{/if}{#if showLinz||showAddresses}<span class="linz-credit"><i class="linz-key"></i><a href="https://data.linz.govt.nz/" target="_blank" rel="noreferrer">LINZ · modern reference (CC BY 4.0)</a></span>{/if}{#if routeYear!=='none'}<span>Coloured: historical route drafts</span>{/if}</div>
    </section>

    <aside aria-label="Building survey details">
      <div class="sidebar-header">
        <h2>Buildings</h2><span>{catalogue.length} existing · {drafts.length} drafts</span>
      </div>
      <div class="review-banner"><b>{crossingReview.size} historical-trace flags · {modernCrossings.size} modern-road flags</b><p>Both are references, not proof of a misplaced building. The eastern 1988 image is offset. Modern roads may have changed since the race era.</p><button class:active={scope==='crossings'} onclick={()=>{scope=scope==='crossings'?'all':'crossings';query='';showCrossings=true;showStreets=true;showBuildings=true;}}> {scope==='crossings'?'Show all buildings':'Review crossings'}</button></div>
      <div class="tools"><button class="primary" onclick={()=>startNew('draw')}>+ Trace building</button><button onclick={()=>startNew('pin')}>+ Mark pin</button></div>
      {#if activeReference||activeAddress}
        <section class="detail modern-detail">
          <div class="detail-top"><span class="tag modern-tag">Current LINZ reference</span><button class="tiny" onclick={()=>{activeReference=null;activeAddress=null;}}>Close</button></div>
          {#if activeReference}<h3>{activeReference.name}</h3><p class="note">Roof outline · {round(polygonArea(activeReference.pts),1)} m² · {activeReference.pts.length} corners{activeReference.holes.length?' · contains courtyards':''}</p>
            <div class="tools"><button onclick={()=>useModernOutline(activeReference)}>New roof draft</button><button onclick={()=>useModernOutline(activeReference,true)} disabled={!chosen&&mode!=='form'}>Copy onto selected</button></div>
          {:else if activeAddress}<h3>{activeAddress.label}</h3><div class="tools"><button onclick={()=>useAddress(activeAddress)} disabled={!chosen&&mode!=='form'&&mode!=='draw'}>Attach address</button><button onclick={()=>viewAt(...activeAddress.point,.25)}>Zoom to point</button></div>{/if}
        </section>
      {/if}
      {#if mode==='form'||mode==='draw'}
        <section class="detail editing">
          <h3>{editingId?'Edit building outline':'New building reference'}</h3>
          {#if mode==='draw'}<p class="note">Zoom in and trace the ground footprint, or trace the roof if the base is obscured. Close the outline to save.</p>{/if}
          {#if mode==='form'&&outlineCenter}
            <div class="geometry-card">
              <div class="detail-top"><strong>Position & outline</strong><span class="ref">{points.length} {points.length===1?'point':'corners'}</span></div>
              <div class="field-row"><label>Centre X (m)<input type="number" step=".1" value={round(outlineCenter[0],2)} onchange={e=>nudgeCentre(0,e.currentTarget.valueAsNumber)}/></label><label>Centre Z (m)<input type="number" step=".1" value={round(outlineCenter[1],2)} onchange={e=>nudgeCentre(1,e.currentTarget.valueAsNumber)}/></label></div>
              {#if outlineMetrics}
                <div class="field-row"><label>Axis angle (°)<input type="number" min="0" max="180" step=".5" value={round(outlineMetrics.rotation,1)} onchange={e=>setRotation(e.currentTarget.valueAsNumber)}/></label><div class="metric"><small>Length × width</small><b>{round(outlineMetrics.length,1)} × {round(outlineMetrics.width,1)} m</b></div></div>
                <div class="tools"><button onclick={()=>addCorner()} disabled={points.length>=200}>+ Corner</button><button onclick={removeCorner} disabled={selectedCorner===null||points.length<=3}>Remove corner</button><button onclick={undoOutline} disabled={!undoStack.length}>Undo</button></div>
                <label class="check-inline"><input type="checkbox" bind:checked={snapLinz} disabled={!references.length}/> Snap corners to modern LINZ roofs</label>
                <p class="note">Angle clockwise from game east, modulo 180°. Drag square corners, the centre +, or the rotation handle.</p>
              {:else}<button onclick={undoOutline} disabled={!undoStack.length}>Undo position</button>{/if}
              {@render alignmentDetails()}
              {#if !outlineValid}<p class="reference-error">Outline crosses itself; correct before saving.</p>{/if}
            </div>
          {/if}
          <label>Building name <input bind:value={name} placeholder="e.g. Harbour Board offices"/></label>
          <label>Street address <input bind:value={address} oninput={()=>{addressSource='manual';}} placeholder="Street number and name"/></label>
          <label>Address evidence <select bind:value={addressSource}><option value="unknown">Unknown</option><option value="manual">Manual / unverified</option><option value="modern-linz">Modern LINZ address</option><option value="historical-verified">Verified historical address</option></select></label>
          {#if nearbyAddresses.length}<div class="nearby"><small>Nearby modern addresses — click to use</small>{#each nearbyAddresses as a (a.id)}<button onclick={()=>useAddress(a)}>{a.label} <small>{a.inside?'inside outline':Math.round(a.distance)+' m from centre'}</small></button>{/each}</div>{/if}
          <div class="field-row"><label>Height (m) <input type="number" min="1" max="500" step=".5" bind:value={modelHeight} placeholder="Unknown"/></label><label>Reference <select bind:value={geometry} disabled={mode==='form'&&points.length===1}><option value="base">Ground footprint</option><option value="roof">Visible roof</option><option value="pin" disabled={points.length>1||mode==='draw'}>Pin only</option></select></label></div>
          <div class="field-row"><label>Storeys <input type="number" min="1" max="150" step="1" bind:value={storeys} placeholder="Unknown"/></label><label>Roof <select bind:value={roof}><option value="unknown">Unknown</option><option value="flat">Flat</option><option value="gable">Gable</option><option value="hip">Hip</option><option value="barrel">Barrel</option><option value="sawtooth">Sawtooth</option><option value="other">Other</option></select></label></div>
          <div class="field-row"><label>First year <input type="number" min="1800" max="2100" bind:value={fromYear} placeholder="Unknown"/></label><label>Last year <input type="number" min="1800" max="2100" bind:value={untilYear} placeholder="Unknown"/></label></div>
          {#if source==='linz-modern'}<p class="note">Geometry source: current LINZ roof. Check the 1993 aerial before confirming.</p>{/if}
          <label>Historical review <select bind:value={reviewStatus}><option value="approximate">Approximate / unverified</option><option value="confirmed">Confirmed historical</option><option value="unidentified">Unidentified</option><option value="demolished">Later demolished</option><option value="modern-only">Modern only — exclude from historical rebuild</option></select></label>
          <label>Notes / features <textarea rows="3" bind:value={notes} placeholder="Year, facade, type of roof, reference photos…"></textarea></label>
          {#if currentPoint}<div class="coords"><b>{currentGrid?.label??'—'}</b><span>X {round(currentPoint[0])} · Z {round(currentPoint[1])} m</span><span>{points.length>=3?round(polygonArea(points),1)+' m² · '+points.length+' corners':'Point reference'}</span></div>{/if}
          {#if mode==='form'&&points.length>=3}<button onclick={()=>showPreview=!showPreview}>{showPreview?'Hide':'Show'} 3D preview</button>{#if showPreview}<SurveyBuildingPreview pts={points} height={modelHeight} {roof}/>{/if}{/if}
          <div class="tools"><button class="primary" onclick={mode==='draw'?finishOutline:save} disabled={mode==='draw'&&points.length<3||mode==='form'&&!outlineValid}>{mode==='draw'?'Finish outline':'Save reference'}</button><button onclick={cancel}>Cancel</button></div>
        </section>
      {:else if chosen}
        <section class="detail">
          <div class="detail-top"><span class="ref">{chosen.blockId??chosen.grid} · {chosen.id}</span><span class="tag" class:draft={chosen.edited}>{chosen.edited?'Draft':chosen.hasDetailedModel?'Detailed model':'Existing trace'}</span></div>
          <h3>{chosen.research?.name||chosen.name}</h3>
          {#if chosen.source==='linz-modern'}<p class="note">Geometry source: modern LINZ roof reference, not historic survey.</p>{/if}
          {#if chosen.address}<p class="note">{chosen.address} · {chosen.addressSource==='historical-verified'?'historical address':chosen.addressSource==='modern-linz'?'modern LINZ address':'unverified address'}</p>{/if}
          {#if chosen.blockName||chosen.nearStreet}<p class="note">{chosen.blockName??''}{chosen.blockName&&chosen.nearStreet?' · ':''}{chosen.nearStreet?'Near '+chosen.nearStreet:''}</p>{/if}
          {#if chosen.sourceKey&&chosen.name!==chosen.sourceKey}<p class="note">Previously: {chosen.sourceKey}</p>{/if}
          <div class="coords"><span>Legacy grid <b>{chosen.grid}</b></span><span>Centre X <b>{round(currentPoint[0])} m</b></span><span>Centre Z <b>{round(currentPoint[1])} m</b></span><span>Height <b>{chosen.height??'Unknown'}{chosen.height?' m':''}</b></span><span>Area <b>{chosen.pts.length===1?'Pin':Math.round(polygonArea(chosen.pts))+' m²'}</b></span><span>Original aerial px <b>{worldToPixel(...currentPoint).map(p=>round(p,1)).join(', ')}</b></span><span>Reference <b>{chosen.geometry==='roof'?'Roof':chosen.geometry==='pin'?'Pin':'Base'}</b></span></div>
          {#if outlineMetrics}<div class="coords"><span>Length × width <b>{round(outlineMetrics.length,1)} × {round(outlineMetrics.width,1)} m</b></span><span>Axis angle <b>{round(outlineMetrics.rotation,1)}°</b></span><span>Longitude <b>{round(coordinates[0],6)}</b></span><span>Latitude <b>{round(coordinates[1],6)}</b></span></div>{/if}
          {#if nearbyAddresses.length}<div class="nearby"><small>Nearby modern addresses</small>{#each nearbyAddresses as a (a.id)}<button onclick={()=>useAddress(a)}>{a.label} <small>{a.inside?'inside outline':Math.round(a.distance)+' m'}</small></button>{/each}</div>{/if}
          {@render alignmentDetails()}
          {#if chosen.research}
            <div class="geometry-card">
              <b>{chosen.research.status==='documented'?'Documented heritage site':chosen.research.status==='candidate'?'Modern spatial candidate':'No reliable modern roof match'}</b>
              {#if chosen.research.name}<span>{chosen.research.name} · {chosen.research.address}</span>{/if}
              <span class="note">{chosen.research.year?'Documented construction / opening: '+chosen.research.year:'Construction date not established in this rescan.'}</span>
              {#if chosen.research.modern}
                <div class="coords"><span>LINZ roof ID <b>{chosen.research.modern.id}</b></span><span>Reference axis <b>{chosen.research.modern.angle}°</b></span><span>Roof dimensions <b>{chosen.research.modern.length} × {chosen.research.modern.width} m</b></span><span>Original trace shift <b>{chosen.research.modern.shift} m</b></span></div>
                {#if chosen.research.modern.addresses.length}<p class="note">Current address points: {chosen.research.modern.addresses.join(' · ')}</p>{/if}
                <button onclick={()=>{showScannedRoofs=true;fit(footprintBounds([...chosen.pts,...chosen.research.modern.pts]),55);}}>Compare matched roof</button>
              {/if}
              <p class="note">{chosen.research.apply?'Applied to live scenery as approximate period massing. ': 'Reference only; original game footprint retained. '}{chosen.research.note}</p>
              {#if chosen.research.source}<a class="source-link" href={chosen.research.source} target="_blank" rel="noreferrer">Historical source ↗</a>{/if}
              {#if chosen.research.status!=='documented'&&chosen.research.nearbyHeritage.length}<p class="note">Nearby heritage leads (not identifications): {chosen.research.nearbyHeritage.map(h=>h.name+' · '+h.address).join('; ')}</p>{/if}
            </div>
          {/if}
          {#if chosen.notes}<p class="note">{chosen.notes}</p>{/if}
          {#if chosen.lean>0}<p class="note">Existing trace includes estimated roof lean correction of {chosen.lean} m.</p>{/if}
          <div class="tools"><button class="primary" onclick={()=>{edit(chosen);fit(footprintBounds(chosen.pts),38);}}>Edit footprint</button><button onclick={()=>edit(chosen,true)}>Redraw</button></div>
          <div class="tools"><button onclick={()=>fit(selectedBounds,55)}>Zoom to building</button><button onclick={()=>copy(referenceText(chosen),'Building reference copied.')}>Copy reference</button>{#if chosen.edited}<button class="danger" onclick={()=>deleteDraft(chosen)}>Remove draft</button>{/if}</div>
        </section>
      {:else if activeBlock&&showBlocks&&scope!=='cell'}
        <section class="detail">
          <div class="detail-top"><span class="ref">BLOCK {activeBlock.id}</span><span class="tag">{activeBlock.year===1988?'1988 reference':'1993 reference'}</span></div>
          <h3>{activeBlock.name}</h3>
          <p class="note">{activeBlock.streetIds.map(id=>SURVEY_STREETS.find(s=>s.id===id)?.name).filter(Boolean).join(' · ')}</p>
          <p class="note">{rows.filter(r=>r.blockId===activeBlock.id).length} existing or marked buildings. Boundaries follow visible streets or wharf edges approximately; each building retains its own footprint.</p>
          <div class="tools"><button onclick={()=>fit(footprintBounds(activeBlock.pts),55)}>Zoom to block</button><button onclick={()=>copy(activeBlock.id+' · '+activeBlock.name+(anchor?' · X '+round(anchor[0],1)+' Z '+round(anchor[1],1):'')+'\n','Block reference copied.')}>Copy block</button></div>
        </section>
      {:else if activeCell}
        <section class="detail"><span class="ref">GRID {activeCell.label}</span><h3>50 × 50 metre square</h3><p class="note">Select an existing outline or trace a new building inside this square. Its position is stored in exact game coordinates.</p><div class="coords"><span>X {round(activeCell.x,1)} to {round(activeCell.x+50,1)}</span><span>Z {round(activeCell.z,1)} to {round(activeCell.z+50,1)}</span></div><button onclick={()=>fit(cellBounds(activeCell),70)}>Zoom to square</button></section>
      {:else}
        <section class="detail"><p class="note">Click a building outline or named street block. Trace new footprints, name them, and export your survey so we can update the 3D models.</p></section>
      {/if}
      {#if error}<div class="error" role="alert">{error}</div>{:else if status}<div class="status" role="status">{status}</div>{/if}
      <section class="catalogue">
        <div class="search"><input bind:this={listSearch} bind:value={query} oninput={()=>{scope='all';}} placeholder="Find building, street or address" aria-label="Find building, street or address" onkeydown={e=>{if(e.key==='Enter')findReference();}}/><button onclick={findReference} disabled={!query.trim()}>Find</button></div>
        {#if addressResults.length}<div class="nearby"><small>Modern address matches</small>{#each addressResults as a (a.id)}<button onclick={()=>{activeAddress=a;activeReference=null;showAddresses=true;viewAt(...a.point,.3);}}>{a.label}</button>{/each}</div>{/if}
        <div class="filters"><button class:active={scope==='all'} onclick={()=>scope='all'}>All</button><button class:active={scope==='block'} onclick={()=>scope='block'} disabled={!activeBlock}>{activeBlock?.id??'Block'}</button><button class:active={scope==='cell'} onclick={()=>scope='cell'} disabled={!activeCell}>{activeCell?.label??'Grid'}</button><button class:active={scope==='drafts'} onclick={()=>scope='drafts'}>My drafts ({drafts.length})</button><button class:active={scope==='crossings'} onclick={()=>{scope='crossings';showCrossings=true;}}>Crossings ({crossingReview.size})</button></div>
        <div class="filters"><button class:active={scope==='documented'} onclick={()=>scope='documented'}>Documented ({documentedCount})</button><button class:active={scope==='candidates'} onclick={()=>scope='candidates'}>Needs identity review</button></div>
        <div class="result-count">{list.length} building{list.length===1?'':'s'}</div>
        <div class="building-list">
          {#each list as r (r.id)}
            <button class:selected={selectedId===r.id} class="building-item" onclick={()=>select(r)}>
              <span class="item-ref">{r.blockId??r.grid}<small>{r.id}</small></span><span class="item-name">{r.research?.name||r.name}<small>{r.address||r.research?.modern?.addresses?.[0]||r.nearStreet||r.blockName||r.grid} · {r.height?r.height+' m':'Height unknown'}{r.edited?' · Draft':''}{r.research?.apply?' · Fitted':r.research?.status==='candidate'?' · Candidate':''}{crossingReview.has(r.id)?' · Street review':''}</small></span><span class="chev">›</span>
            </button>
          {:else}<p class="note">No buildings in this view. Trace or pin a building to add it.</p>{/each}
        </div>
      </section>
      <details class="research street-research"><summary>Street names &amp; historical sources</summary><p>Rescan: {LANDMARK_RESEARCH.meta.buildings.toLocaleString()} modern LINZ roof records, {LANDMARK_RESEARCH.meta.addresses.toLocaleString()} deduplicated address points, {LANDMARK_RESEARCH.meta.roads} road features and {LANDMARK_RESEARCH.meta.heritage} WCC heritage records. Road names and block positions are reference traces, not a land survey. 1988 areas are explicitly marked. The historical council plans may help establish the true building/property boundaries in later passes.</p><div class="source-links">{#each STREET_SOURCES as ref}<a href={ref.url} target="_blank" rel="noreferrer">{ref.name} ↗</a>{/each}</div></details>
      <footer>Drafts stay on this device. Export JSON and send it in chat to have the buildings built. Aerial alignment is approximate; roof outlines may lean. The 1988 extension is an earlier reference, not proof of the 1993 layout.</footer>
    </aside>
  </main>
</div>

<style>
  .review-banner{margin:4px 0 10px;padding:10px;border:1px solid #e7796d66;border-radius:7px;background:#78352c20;display:grid;gap:6px}
  .review-banner b,.crossing-warning{color:#ff9c8e}.review-banner p{font-size:12px;line-height:1.4;margin:0;color:#c2ccd7}
  .alignment-detail{margin:8px 0;padding:8px;border:1px solid #6d8da64a;border-radius:6px;display:grid;gap:5px;color:#d1e0ec}
  .alignment-detail small{font-size:12px;line-height:1.4}.crossing-warning{display:grid;gap:4px;font-size:12px}
  .legend .crossing-key{background:#ff887e}

  :global(html),:global(body){margin:0;min-height:100%;background:#0f1820;color:#e9eef2;font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
  *{box-sizing:border-box}
  .survey{display:flex;flex-direction:column;height:100dvh;min-height:580px;background:#101a23;color:#e6edf4;font-size:13px}
  header{height:72px;flex-shrink:0;display:flex;align-items:center;justify-content:space-between;gap:18px;padding:10px 20px;border-bottom:1px solid #293846;background:#16222c}
  .identity{display:flex;gap:16px;align-items:center;min-width:0}.identity h1{font-size:21px;letter-spacing:-.025em;margin:0;font-weight:700;white-space:nowrap}.identity p{margin:3px 0 0;color:#9aafba;font-size:12px}
  .back{border:1px solid #344754;border-radius:6px;color:#dbe5ed;text-decoration:none;padding:8px 11px;white-space:nowrap;font-weight:650}
  .actions,.tools{display:flex;gap:7px;align-items:center;flex-wrap:wrap}.save-status{color:#a4b7c3;font-size:11px;display:flex;align-items:center;gap:6px}.save-status span{width:7px;height:7px;border-radius:50%;background:#5fceaa}.save-status span.bad{background:#ef9f58}
  button,select,input,textarea{font:inherit;color:inherit}button,select{border:1px solid #3b4b58;background:#23333e;color:#dde8f0;border-radius:6px;padding:8px 10px;cursor:pointer;font-weight:600;white-space:nowrap}button:hover,select:hover{background:#304655}button:disabled{opacity:.4;cursor:not-allowed}
  .primary{background:#f0a746;border-color:#f0a746;color:#1e221f;font-weight:750}.primary:hover{background:#ffbf67}.count{display:inline-flex;background:#1e221f22;border-radius:4px;padding:1px 4px;margin-left:4px;font-size:11px}.danger{color:#f4a9a7}
  main{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1fr) 350px}.map-pane{min-width:0;display:flex;flex-direction:column;min-height:0}
  .map-toolbar{min-height:44px;flex-shrink:0;display:flex;align-items:center;justify-content:space-between;gap:10px;background:#1b2933;padding:6px 12px;border-bottom:1px solid #32424e}.layers{display:flex;gap:12px;align-items:center;flex-wrap:wrap}.layers label{color:#cbd7df;white-space:nowrap;display:flex;align-items:center;gap:5px;font-size:12px}.layers input{accent-color:#f1ac4d;margin:0}.early{color:#e4b77a!important}.map-toolbar select{font-size:12px;padding:5px 8px;max-width:155px}
  .route-toolbar{background:#192831;border-bottom:1px solid #344754;flex-shrink:0;padding:8px 12px;display:flex;flex-direction:column;gap:7px}.route-controls{display:flex;gap:9px;align-items:center;flex-wrap:wrap}.route-controls label{font-size:12px;color:#e2edf3;display:flex;gap:5px;align-items:center;font-weight:650}.route-controls input{accent-color:#f1ac4d}.route-controls select,.route-controls button{font-size:12px;padding:5px 9px}.route-keys{display:flex;align-items:center;gap:8px 13px;flex-wrap:wrap}.route-key{display:flex;align-items:center;gap:5px;font-weight:650;font-size:12px;white-space:nowrap}.route-key i{width:17px;height:4px;border-radius:2px}.route-key small{font-size:10px;color:#a6bac7;font-weight:400}.route-key .dashed{height:0;border-top:2px dashed white;border-radius:0}.route-hint{font-size:11px;color:#a5b9c6;line-height:1.35;margin:0}.research{font-size:11px;color:#b6c8d2;max-height:150px;overflow:auto}.research summary{cursor:pointer;color:#e9be82;font-weight:650}.research p{margin:8px 0}.review-areas,.source-links{display:flex;gap:5px 10px;align-items:center;flex-wrap:wrap;margin:6px 0}.review-areas button{font-size:11px;padding:4px 6px}.source-links a{color:#9ad7f6}
  .map-viewport{position:relative;flex:1;min-height:0;overflow:hidden;background:#1b333c;cursor:grab;touch-action:none}.map-viewport:active{cursor:grabbing}.map-viewport.drawing{cursor:crosshair}.map-viewport svg{position:relative;z-index:1;display:block;width:100%;height:100%;user-select:none;touch-action:none}.map-viewport text{pointer-events:none;paint-order:stroke;stroke:#142026;stroke-width:2.1px;stroke-linejoin:round;vector-effect:non-scaling-stroke}
  .reference-toolbar{background:#182a36;border-bottom:1px solid #344754;padding:6px 12px;display:flex;align-items:center;gap:7px;flex-wrap:wrap;flex-shrink:0}.reference-toolbar button{padding:5px 8px;font-size:11px}.reference-controls{display:flex;gap:7px 10px;align-items:center;flex-wrap:wrap;width:100%}.reference-controls label{font-size:11px;display:flex;align-items:center;gap:4px}.reference-controls input[type=checkbox]{accent-color:#b9a0ff}.reference-controls input[type=password]{background:#13222c;border:1px solid #455865;border-radius:5px;padding:5px;width:160px}.reference-controls input[type=range]{width:70px;accent-color:#b9a0ff}.ref-state{font-size:11px;color:#b7c5cf;margin:0}.reference-error{font-size:11px;color:#ffc1b6;margin:0}.active-reference{color:#d7c1ff;border-color:#ad91fa}.modern-detail{border-color:#806ab6!important}.modern-tag{background:#413a69!important;color:#dccaff!important}.tiny{font-size:10px;padding:4px 7px}.address-label{fill:#e9cfff;font-weight:700;stroke-width:3px!important}.legend i.linz-key{border-color:#b69cff;background:#b69cff35}.linz-credit a{color:#d5c3ff}.geometry-card{display:grid;gap:8px;border:1px solid #a58c60;background:#26313b;border-radius:7px;padding:9px}.metric{display:flex;flex-direction:column;justify-content:center;gap:4px;font-size:11px}.metric small{color:#b7c8d2;font-size:10px}.editing .check-inline{display:flex;gap:6px;align-items:center}.editing .check-inline input{width:auto;accent-color:#f6c06a}.nearby{display:grid;gap:4px}.nearby>small{font-size:10px;color:#c7b7eb}.nearby button{font-size:11px;white-space:normal;text-align:left;padding:6px;background:#2a3447;border-color:#554d71}.nearby button small{display:block;color:#b3a9ca;font-size:10px}
  .street-label{fill:#fff;font-weight:750;stroke:#121e2a!important;stroke-width:3.5px!important}.street-label.early-label{fill:#ffdc9d}.block-label{fill:#c6e2ff;font-family:ui-monospace,monospace;font-weight:750;stroke-width:3.2px!important}.block-label.active-block-label{fill:#ffc56a}.legend i.block-key{border-color:#b8d3ff;background:#b8d3ff28}.street-research{flex-shrink:0;max-height:220px}.grid-label{fill:#e4edf4;font-family:ui-monospace,monospace;font-weight:600;opacity:.94}.building-label{fill:#b9f9ed;font-family:ui-monospace,monospace;font-weight:700}.building-label.selected-label{fill:#ffcb6e;stroke-width:3px}
  .compass,.zoom,.map-mode,.map-footer{position:absolute;z-index:7;background:#13232eea;box-shadow:0 2px 12px #0003;border:1px solid #61737e6b;border-radius:7px;color:#fff}.compass{top:12px;right:12px;width:40px;padding:5px 0;text-align:center;display:grid;justify-items:center;gap:0}.compass span{font-size:26px;line-height:1;color:#f4b24e}.compass strong{font-size:11px}
  .zoom{right:12px;top:77px;display:grid;overflow:hidden}.zoom button{background:none;border:none;border-radius:0;padding:8px 12px;font-size:20px;line-height:1.1}.zoom button+button{border-top:1px solid #63747d55}.zoom button.fit{font-size:12px;padding:11px}.zoom button:hover{background:#405864}
  .map-mode{left:12px;top:12px;padding:7px 9px;display:flex;align-items:center;gap:7px;max-width:calc(100% - 73px);font-size:11px;flex-wrap:wrap}.map-mode button{font-size:11px;padding:5px 7px}.map-mode b{font-size:12px}.map-footer{left:12px;right:12px;bottom:12px;padding:7px 10px;display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:11px;color:#dae4eb}.scale{display:flex;align-items:center;gap:6px;white-space:nowrap}.scale i{display:block;height:6px;border:1px solid #e9edf1;border-top:0}
  .legend{background:#1b2933;display:flex;flex-wrap:wrap;gap:13px;padding:10px 12px;color:#afbec7;font-size:11px;flex-shrink:0}.legend span{display:flex;align-items:center;gap:5px}.legend i{display:block;height:10px;width:14px;border:1px solid #5ef0db;background:#46d6c850}.legend i.orange{border-color:#ffbe58;background:#ffc16366}
  aside{min-width:0;overflow:auto;background:#16232d;border-left:1px solid #344550;padding:14px;display:flex;flex-direction:column;gap:11px}.sidebar-header{display:flex;align-items:center;justify-content:space-between;gap:5px}.sidebar-header h2{font-size:17px;margin:0}.sidebar-header span{font-size:11px;color:#849daa}
  .tools button{flex:1;font-size:12px;padding:8px 7px}.detail{border:1px solid #344654;background:#1d2c37;border-radius:8px;padding:12px;display:flex;flex-direction:column;gap:10px}.detail h3{font-size:17px;line-height:1.3;margin:0;overflow-wrap:anywhere}.detail p{margin:0}.detail-top{display:flex;align-items:center;justify-content:space-between;gap:6px}.ref{font-size:11px;font-weight:750;color:#ffc573;letter-spacing:.05em;font-family:ui-monospace,monospace}.tag{font-size:10px;border-radius:4px;padding:3px 5px;background:#33544e;color:#b5e8d7;white-space:nowrap}.tag.draft{background:#5c452a;color:#ffd59b}
  .coords{display:grid;grid-template-columns:1fr 1fr;gap:8px;color:#b2c0c9;font-size:11px}.coords span{display:block;overflow-wrap:anywhere}.coords b{display:block;color:#e7eff3;font-size:12px;font-variant-numeric:tabular-nums}.note{font-size:12px;color:#aebec9;line-height:1.5;margin:5px 0}.editing label{display:grid;gap:5px;color:#b7c8d2;font-size:11px;font-weight:600}.editing input,.editing textarea,.search input{width:100%;min-width:0;border:1px solid #455865;background:#14222c;color:#eff5f6;border-radius:5px;padding:8px;font-size:12px}.editing select{width:100%;min-width:0;font-size:11px;white-space:normal}.field-row{display:grid;grid-template-columns:1fr 1.25fr;gap:8px}.editing textarea{resize:vertical}
  .error,.status{padding:8px 10px;border-radius:5px;font-size:12px;line-height:1.4}.error{background:#3e2729;color:#ffb2af;border:1px solid #704044}.status{background:#233b37;color:#b6ebd7;border:1px solid #426a5f}
  .catalogue{display:flex;flex-direction:column;gap:8px;flex:1;min-height:190px}.catalogue>*:not(.building-list){flex-shrink:0}.search{display:flex;gap:5px}.search input{flex:1}.search button{font-size:11px;padding:5px 9px}.filters{display:flex;gap:5px}.filters button{flex:1;font-size:11px;padding:6px}.filters button.active{border-color:#e6b064;color:#ffc76e;background:#3f3529}.result-count{font-size:11px;color:#91a9b8}.building-list{display:grid;gap:4px;min-height:0;overflow:auto;align-content:start;flex:1;padding-right:3px}.building-item{width:100%;white-space:normal;display:flex;align-items:center;gap:10px;text-align:left;padding:8px;background:#20313c;border:1px solid #30434f}.building-item.selected{border-color:#f1b653;background:#40382c}.item-ref{min-width:44px;font-family:ui-monospace,monospace;color:#f0b563;text-align:left;font-size:12px;line-height:1.2}.item-ref small{display:block;color:#90a6b3;font-size:10px;margin-top:2px}.item-name{font-weight:650;font-size:12px;flex:1;overflow-wrap:anywhere;line-height:1.3}.item-name small{display:block;color:#9caeba;font-size:10px;font-weight:400;margin-top:3px}.chev{color:#8195a0;font-size:18px}.catalogue .note{padding:6px}footer{font-size:10px;color:#8fa5b2;line-height:1.5;margin-top:auto;padding-top:7px;flex-shrink:0}aside>.detail,aside>.tools,aside>.sidebar-header,aside>.error,aside>.status{flex-shrink:0}
  @media(max-width:950px){main{grid-template-columns:minmax(0,1fr) 310px}.save-status{display:none}.layers{gap:8px}.identity h1{font-size:18px}.identity{gap:9px}.back span{display:none}}
  @media(max-width:700px){.survey{height:auto;min-height:100dvh}header{height:auto;flex-wrap:wrap;padding:10px 12px;gap:8px}.identity h1{font-size:18px}.actions{width:100%;justify-content:flex-end}.actions button{flex:1;padding:7px;font-size:11px}main{display:flex;flex-direction:column}.map-pane{height:72dvh;min-height:520px}.route-toolbar{padding:7px 9px}.route-key small{display:none}.route-controls{gap:5px}.route-controls label{font-size:11px}.route-controls select,.route-controls button{padding:5px 6px}.research{max-height:105px}.map-toolbar{height:auto;min-height:44px;flex-wrap:wrap;padding:6px 9px}.layers{gap:8px}.layers label{font-size:11px}.map-toolbar select{max-width:none}.map-mode{left:7px;top:7px}.compass{right:7px;top:7px}.zoom{right:7px;top:71px}.map-footer{left:7px;right:7px;bottom:7px;font-size:10px}.map-footer span:last-child{display:none}.legend{padding:7px;gap:6px;font-size:10px}aside{border-top:1px solid #344550;border-left:0;padding:12px}.catalogue{flex:0 0 auto}.building-list{max-height:375px;overflow:auto;flex:0 0 auto}}
</style>
