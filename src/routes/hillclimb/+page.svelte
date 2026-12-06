<script>
  import * as THREE from 'three';
  import { loadCarModels, makeCar } from '$lib/game/carmodels.js';
  import { LIVERIES } from '$lib/game/car.js';
  import { onMount } from 'svelte';
  import { createHillclimb } from '$lib/game/hillclimb.js';
  let canvas;
  let mapHost, map, mapScript;
  let vectorMode=$state(false),mapError=$state('');
  let activeMapToken='';
  let driving=$state(false), modernSpeed=$state(0), driveFrame=0;
  let spawn=[174.79015,-41.30540];
  let picking=$state(false), spawnMarker;
  let driveZoom=20;
  let debugMarker, roadReference;
  let showReference=$state(true);
  async function loadRoadReference(){
    const query='[out:json][timeout:25];way["highway"]["name"~"^(Alexandra Road|Lookout Road|Crawford Road)$"](-41.32,174.77,-41.28,174.82);out geom;';
    const response=await fetch('https://overpass-api.de/api/interpreter?data='+encodeURIComponent(query));
    if(!response.ok)throw Error('Road reference HTTP '+response.status);
    const data=await response.json();
    roadReference={type:'FeatureCollection',features:data.elements.filter(w=>w.geometry?.length>1).map(w=>({type:'Feature',properties:{name:w.tags.name},geometry:{type:'LineString',coordinates:w.geometry.map(p=>[p.lon,p.lat])}}))};
    if(!roadReference.features.length)throw Error('No matching road geometry returned');
    if(cancelled||!map)return;
    if(!map.getSource('road-reference')){map.addSource('road-reference',{type:'geojson',data:roadReference});map.addLayer({id:'road-reference',type:'line',source:'road-reference',slot:'top',paint:{'line-color':'#00e5ff','line-width':3},layout:{visibility:showReference?'visible':'none'}});}
  }
  function toggleReference(){showReference=!showReference;if(map?.getLayer('road-reference'))map.setLayoutProperty('road-reference','visibility',showReference?'visible':'none');}
  function snapRoad(p){let best=null,dist=Infinity;for(const f of roadReference?.features||[]){if(f.properties.name!=='Alexandra Road')continue;const cs=f.geometry.coordinates;for(let i=1;i<cs.length;i++){const a=cs[i-1],b=cs[i],k=Math.cos(p[1]*Math.PI/180),dx=(b[0]-a[0])*k,dy=b[1]-a[1];const t=Math.max(0,Math.min(1,((p[0]-a[0])*k*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy||1)));const q=[a[0]+(b[0]-a[0])*t,a[1]+dy*t];const d=Math.hypot((q[0]-p[0])*k,q[1]-p[1]);if(d<dist){dist=d;best=q;}}}return best;}
  function snapSpawn(){const p=snapRoad(spawn);if(!p){mapError='Alexandra Road reference not loaded yet';return;}spawn=p;map.jumpTo({center:p});if(!spawnMarker)spawnMarker=new window.mapboxgl.Marker({color:'#eac366'}).setLngLat(p).addTo(map);else spawnMarker.setLngLat(p);mapError='';}
  function wheelDrive(e){if(!driving||!vectorMode)return;e.preventDefault();e.stopImmediatePropagation();const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?400:1);driveZoom=Math.max(12,Math.min(22,driveZoom-Math.sign(delta)*Math.min(1.2,Math.abs(delta)*.008)));}
  function chooseSpawn(){if(!map)return;if(driving)stopDrive();picking=true;map.getCanvas().style.cursor='crosshair';}
  function pickSpawn(e){if(!picking)return;spawn=e.lngLat.toArray();picking=false;map.getCanvas().style.cursor='';if(!spawnMarker)spawnMarker=new window.mapboxgl.Marker({color:'#eac366'}).setLngLat(spawn).addTo(map);else spawnMarker.setLngLat(spawn);mapError='';}
  let position=[...spawn], heading=0, velocity=0, lastFrame=0;
  const keys=new Set();
  const driveKeys=['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'];
  function keyDown(e){if(vectorMode&&driveKeys.includes(e.code)&&!['INPUT','TEXTAREA'].includes(e.target?.tagName)){e.preventDefault();e.stopImmediatePropagation();if(driving)keys.add(e.code);}}
  function keyUp(e){keys.delete(e.code);}
  function stopDrive(){driving=false;debugMarker?.remove();debugMarker=null;keys.clear();velocity=0;modernSpeed=0;cancelAnimationFrame(driveFrame);map?.dragPan.enable();map?.dragRotate.enable();map?.scrollZoom.enable();}
  function tickDrive(t){
    if(!driving||!vectorMode)return;
    const dt=Math.min(.05,(t-lastFrame)/1000||0);lastFrame=t;
    const up=keys.has('KeyW')||keys.has('ArrowUp'),down=keys.has('KeyS')||keys.has('ArrowDown');
    velocity+=((up?7:0)-(down?12:0))*dt;
    if(!up&&!down)velocity*=Math.exp(-1.1*dt);
    if(keys.has('Space'))velocity*=Math.exp(-8*dt);
    velocity=Math.max(-5,Math.min(35,velocity));
    const steer=Number(keys.has('KeyD')||keys.has('ArrowRight'))-Number(keys.has('KeyA')||keys.has('ArrowLeft'));
    heading+=steer*Math.min(1,Math.abs(velocity)/4)*Math.sign(velocity)*65*dt;
    const a=heading*Math.PI/180;
    position=[position[0]+Math.sin(a)*velocity*dt/(111320*Math.cos(position[1]*Math.PI/180)),position[1]+Math.cos(a)*velocity*dt/111320];
    modernSpeed=Math.round(Math.abs(velocity)*3.6);debugMarker?.setLngLat(position);
    map.jumpTo({center:position,bearing:heading,pitch:map.getPitch(),zoom:driveZoom,padding:{top:0,bottom:Math.round(map.getCanvas().clientHeight*.32),left:0,right:0}});
    map.triggerRepaint();driveFrame=requestAnimationFrame(tickDrive);
  }
  function turnAround(){heading=(heading+180)%360;velocity=0;keys.clear();}
  function startDrive(){if(!map?.getLayer('drive-car'))return;position=[...spawn];heading=map.getBearing();driveZoom=Math.max(18,map.getZoom());spawnMarker?.remove();spawnMarker=null;map.jumpTo({center:position,zoom:driveZoom,pitch:65,bearing:heading});velocity=0;driving=true;debugMarker=new window.mapboxgl.Marker({color:'#ff3355',scale:.55}).setLngLat(position).addTo(map);map.dragPan.disable();map.dragRotate.disable();map.scrollZoom.disable();lastFrame=performance.now();driveFrame=requestAnimationFrame(tickDrive);}
  async function addDriveCar(){
    if(map.getLayer('drive-car'))return;
    const target=map;
    await loadCarModels();
    if(cancelled||target!==map||map.getLayer('drive-car'))return;
    const car=makeCar(LIVERIES[0]);
    car.updateMatrixWorld(true);
    const bounds=new THREE.Box3().setFromObject(car), size=bounds.getSize(new THREE.Vector3());
    if(size.z>0)car.scale.multiplyScalar(4.345/size.z);
    const world=new THREE.Scene(), camera=new THREE.Camera();
    world.add(car,new THREE.HemisphereLight(0xffffff,0x777777,2));
    const sun=new THREE.DirectionalLight(0xffffff,2);sun.position.set(5,10,5);world.add(sun);
    let renderer;
    map.addLayer({id:'drive-car',type:'custom',renderingMode:'3d',
      onAdd(m,gl){renderer=new THREE.WebGLRenderer({canvas:m.getCanvas(),context:gl,antialias:true});renderer.autoClear=false;},
      render(gl,matrix){
        if(!driving)return;
        const altitude=map.queryTerrainElevation(position,{exaggerated:true})??0;
        const coord=window.mapboxgl.MercatorCoordinate.fromLngLat(position,altitude+.15);
        const s=coord.meterInMercatorCoordinateUnits();
        const transform=new THREE.Matrix4().makeTranslation(coord.x,coord.y,coord.z).multiply(new THREE.Matrix4().makeScale(s,-s,s)).multiply(new THREE.Matrix4().makeRotationZ(heading*Math.PI/180)).multiply(new THREE.Matrix4().makeRotationX(Math.PI/2));
        camera.projectionMatrix.fromArray(matrix).multiply(transform);
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
        renderer.resetState();renderer.render(world,camera);
      },onRemove(){renderer?.dispose();}
    });
  }
  async function toggleVector(){
    vectorMode=!vectorMode;
    if(!vectorMode){if(driving)stopDrive();map?.stop();return;}
    if(map){requestAnimationFrame(()=>map.resize());return;}
    if(!activeMapToken){mapError='Restart with a public Mapbox token to use 3D streets.';return;}
    try{
      if(!window.mapboxgl){
        if(!mapScript){mapScript=new Promise((resolve,reject)=>{const css=document.createElement('link');css.rel='stylesheet';css.href='https://api.mapbox.com/mapbox-gl-js/v3.15.0/mapbox-gl.css';document.head.append(css);const s=document.createElement('script');s.src='https://api.mapbox.com/mapbox-gl-js/v3.15.0/mapbox-gl.js';s.onload=resolve;s.onerror=reject;document.head.append(s);});}
        await mapScript;
      }
      if(cancelled)return;
      map=new window.mapboxgl.Map({container:mapHost,accessToken:activeMapToken,style:'mapbox://styles/mapbox/standard',projection:'mercator',center:spawn,zoom:17,pitch:58,bearing:0,config:{basemap:{theme:'default',lightPreset:'day',show3dObjects:true}}});
      map.addControl(new window.mapboxgl.NavigationControl());map.on('click',pickSpawn);map.getCanvas().addEventListener('wheel',wheelDrive,{passive:false,capture:true});
      map.on('style.load',()=>{if(!map.getSource('hill-dem'))map.addSource('hill-dem',{type:'raster-dem',url:'mapbox://mapbox.mapbox-terrain-dem-v1',tileSize:512,maxzoom:14});map.setProjection('mercator');map.setTerrain({source:'hill-dem',exaggeration:1});addDriveCar().catch(e=>mapError=e.message);loadRoadReference().catch(e=>mapError=e.message);});
      map.on('error',e=>{mapError=e.error?.message||'Mapbox map error';});
      requestAnimationFrame(()=>map.resize());
    }catch(e){mapError=e?.message||'Unable to load Mapbox GL';mapScript=null;}
  }
  let scene;
  let status=$state('Loading elevation tiles and cars…');
  let hud=$state({speed:0,elapsed:0,progress:0,finished:false,length:0,trees:0,source:'loading'});
  let landscape=$state(true),satellite=$state(true),historical=$state(true),road=$state(true), trees=$state(true),wire=$state(false),markers=$state(true);
  let error=$state('');
  let token=$state(''), remember=$state(true), started=$state(false), cancelled=false;
  onMount(()=>{window.addEventListener('keydown',keyDown,true);window.addEventListener('keyup',keyUp,true);const blur=()=>keys.clear();window.addEventListener('blur',blur);const envToken=(import.meta.env.VITE_MAPBOX_TOKEN||import.meta.env.VITE_MAPBOX_ACCESS_TOKEN||'').trim();token=envToken; if(!token){try{token=(localStorage.getItem('hillclimb-mapbox-token')||'').trim();}catch{}}if(token.startsWith('pk.'))launch(true);return ()=>{cancelled=true;if(driving)stopDrive();window.removeEventListener('keydown',keyDown,true);window.removeEventListener('keyup',keyUp,true);window.removeEventListener('blur',blur);map?.remove();scene?.dispose();};});
  function launch(useToken=true){
    if(started)return;
    const key=useToken?token.trim():'';
    if(key&&!key.startsWith('pk.')){error='Enter a public Mapbox token beginning with pk.';return;}
    try{if(remember&&key)localStorage.setItem('hillclimb-mapbox-token',key);else localStorage.removeItem('hillclimb-mapbox-token');}catch{}
    activeMapToken=key;started=true;error='';
    createHillclimb(canvas,(h)=>hud=h,{trees,mapboxToken:key,historicalUrl:import.meta.env.VITE_HILLCLIMB_MOSAIC_URL||'/history/alexandra-mosaic.jpg'}).then(result=>{
      if(cancelled){result.dispose();return;}
      scene=result;scene.setLandscape(landscape);scene.setSatellite(satellite);scene.setHistoricalVisible(historical);status='Experimental road and 3D terrain ready';
    }).catch(e=>{error=e?.message||String(e);status='Unable to load hillclimb';started=false;});
  }
  function imageryMode(mode){satellite=mode==='modern'||mode==='both';historical=mode==='historic'||mode==='both';scene?.setSatellite(satellite);scene?.setHistoricalVisible(historical);}
  const clock=(n)=>{const m=Math.floor(n/60);return m+':'+(n%60).toFixed(2).padStart(5,'0');};
</script>
<svelte:head>
  <title>Alexandra Road Hillclimb | Waterfront Racer – development preview</title>
  <meta name="robots" content="noindex, nofollow"/>
</svelte:head>
<div class="hill">
  <canvas bind:this={canvas}></canvas>
  <div class="vector-map" class:active={vectorMode} bind:this={mapHost}></div>
  {#if !started}<div class="token-overlay"><section><h2>Alexandra Road Hillclimb</h2><p>Enter your public Mapbox access token to load satellite imagery and terrain.</p><input type="password" placeholder="pk.…" bind:value={token}/><label><input type="checkbox" bind:checked={remember}/> Remember on this browser</label>{#if error}<p class="error">{error}</p>{/if}<button onclick={()=>launch(true)}>Start game</button> <button onclick={()=>launch(false)}>Continue without entering a token</button></section></div>{/if}
  <header>
    <a href="/">← Waterfront Racer</a>
    <div><strong>ALEXANDRA ROAD</strong><small>HILLCLIMB · DEVELOPMENT PREVIEW</small></div>
    <button onclick={()=>scene?.reset()}>Restart</button>
  </header>
  <aside class="hud">
    <div class="speed">{vectorMode?modernSpeed:hud.speed}<small>km/h</small></div>
    <p>Time <b>{clock(hud.elapsed)}</b></p>
    <p>Course <b>{hud.progress.toFixed(0)}%</b></p>
    {#if hud.finished}<h3>FINISH · {clock(hud.elapsed)}</h3>{/if}
  </aside>
  <section class="panel">
    <strong>Hillclimb development tools</strong>
    <button onclick={toggleVector}>{vectorMode?'Return to driving view':'Mapbox 3D streets'}</button>
    {#if vectorMode}<button onclick={toggleReference}>{showReference?'Hide':'Show'} OSM roads</button><button onclick={snapSpawn}>Snap spawn to Alexandra Road</button><p>Cyan: OpenStreetMap road reference. Red pin: actual car GPS position.</p><button onclick={chooseSpawn} disabled={!activeMapToken}>{picking?'Click a road on the map':'Set spawn on map'}</button><button onclick={()=>driving?stopDrive():startDrive()}>{driving?'Stop driving':'Drive Alexandra Road'}</button>{#if driving}<button onclick={turnAround}>Turn around 180°</button>{/if}<p>{driving?'WASD / arrows to drive · Space brake · Mouse wheel zoom':'Set spawn on map, click the road, rotate map to face uphill, then drive.'}</p>{#if mapError}<p class="error">{mapError}</p>{/if}{/if}
    <p class="status">{status}</p>
    {#if error}<p class="error">{error}</p>{/if}
    <label><input type="checkbox" bind:checked={landscape} onchange={()=>scene?.setLandscape(landscape)}/> Surrounding city landscape</label>
    <div class="layers"><button onclick={()=>imageryMode('modern')}>Modern</button><button onclick={()=>imageryMode('historic')}>1988</button><button onclick={()=>imageryMode('both')}>Both</button><button onclick={()=>imageryMode('none')}>Neither</button></div>
    <label><input type="checkbox" bind:checked={satellite} onchange={()=>scene?.setSatellite(satellite)}/> Mapbox satellite imagery</label>
    <label><input type="checkbox" bind:checked={historical} onchange={()=>scene?.setHistoricalVisible(historical)}/> Historical aerial images (Retrolens)</label>
    <label>Historical mosaic (approved JPG)<input type="file" accept="image/*" onchange={(e)=>scene?.setHistorical(e.currentTarget.files?.[0])}/></label>
    <label><input type="checkbox" bind:checked={road} onchange={()=>scene?.setRoad(road)}/> Reconstructed asphalt</label>
    <label><input type="checkbox" bind:checked={trees} onchange={()=>scene?.setTrees(trees)}/> Preview trees</label>
    <label><input type="checkbox" bind:checked={wire} onchange={()=>scene?.setWireframe(wire)}/> Terrain wireframe</label>
    <label><input type="checkbox" bind:checked={markers} onchange={()=>scene?.setMarkers(markers)}/> Provisional timing markers</label>
    <p>Elevation: {hud.source||'loading'} · Satellite: {hud.satellite||'loading'} · {hud.trees||0} preview trees</p>
    <p>W / ↑ accelerate · S / ↓ brake · A,D steer · C overhead · R reset · Mouse drag orbit · Wheel zoom (C for city-scale view)</p>
    <p class="warning"><b>Not yet surveyed:</b> this is a provisional guide route, NOT the verified Alexandra Road centreline. Start/finish are placeholders. Load the approved Retrolens mosaic above for approximate projection. Photo-derived trees are pending.</p>
    <p class="credits">Historical images: Retrolens / LINZ, CC BY 3.0 (approximate alignment). Existing terrain source reused from Waterfront Racer.</p>
  </section>
</div>
<style>
:global(body){margin:0;background:#101718;color:#fff;font-family:system-ui,Arial,sans-serif}
.hill{position:fixed;inset:0;overflow:hidden;background:#121c22}
 .vector-map{position:absolute;inset:0;visibility:hidden;pointer-events:none}.vector-map.active{visibility:visible;pointer-events:auto}
canvas{display:block;width:100%;height:100%}
header{position:absolute;top:0;left:0;right:0;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:13px 20px;background:linear-gradient(#091015e8,#09101500)}
header a{color:#fff;text-decoration:none;font-size:13px}header strong{font-weight:900;letter-spacing:2px}header small{display:block;text-align:center;font-size:9px;letter-spacing:2px;color:#eac366}
button{border:1px solid #eac366;background:#252a28;color:#fff;border-radius:6px;padding:9px 14px;cursor:pointer}
.hud{position:absolute;top:80px;left:20px;background:#101920cf;border:1px solid #6a7b7d;padding:14px 20px;border-radius:10px}
.speed{font-weight:900;font-size:56px;line-height:1}.speed small{font-size:14px;margin-left:6px;color:#eac366}.hud p{margin:7px 0 0;font-size:13px}.hud b{float:right;margin-left:25px}.hud h3{color:#eac366}
.panel{position:absolute;right:16px;bottom:20px;width:285px;max-width:calc(100vw - 40px);padding:17px;border:1px solid #6a7b7d;background:#101920ec;border-radius:12px;font-size:12px;line-height:1.5}
.layers{display:flex;flex-wrap:wrap;gap:5px}.layers button{padding:5px 8px;font-size:11px}.panel strong{font-size:15px}.panel label{display:block;margin:9px 0}.panel input{accent-color:#eac366}.status{color:#a5e7b0}.warning{color:#f5d38d}.error{color:#ffa3a3}.credits{opacity:.65}
@media(max-width:650px){header{padding:10px}header a{font-size:10px}header strong{font-size:12px}header button{padding:7px}.hud{left:10px;top:65px;padding:8px 12px}.speed{font-size:32px}.panel{right:10px;bottom:10px;width:220px;padding:11px;font-size:10px}}
.token-overlay{position:absolute;inset:0;z-index:20;background:#101718ef;display:grid;place-items:center}.token-overlay section{max-width:420px;padding:24px;background:#222c32;border-radius:12px}.token-overlay input[type=password]{width:100%;box-sizing:border-box;padding:12px;margin:8px 0}.token-overlay label{display:block;margin:12px 0}
</style>