<script>
 import {onMount} from 'svelte';
 import * as T from 'three';
 import {MODELS,DIMS,LIVERIES,animateWheels} from '$lib/game/car.js';
 import {makeCar,loadCarModels} from '$lib/game/carmodels.js';
 let ready=false, carStatus='Loading 3D cars…', token='', mapStatus='', aerial=false, satellite=false, settings=false, applyMap, toggle;
 const length=201.168;
 let canvas,model='skyline',phase='Stage',signal='Ready',speed=0,distance=0,slip='',best='',green,launch,resetView;
 function reset(){
   phase='Stage';signal='Ready';speed=distance=0;slip='';launch=null;
   try{best=localStorage.getItem('port-road-'+model)||''}catch{}
   resetView?.();
 }
 function press(){
   if(!ready||settings)return;
   const now=performance.now();
   if(phase==='Stage'){
     green=now+2200+Math.random()*900;phase='Launch';signal='Staged';
   }else if(phase==='Launch'){
     if(now>green+3000){signal='Timed out';phase='Retry';return}
     if(now<green){signal='Red light';phase='Retry';slip='False start · Wait for green';return}
     launch=now;phase='Racing';signal='Go';
   }else if(phase==='Retry') reset();
 }
 onMount(()=>{
   model=Object.keys(MODELS).find(k=>k===new URLSearchParams(location.search).get('car'))||model;
   const renderer=new T.WebGLRenderer({canvas,antialias:true});
   renderer.setPixelRatio(Math.min(devicePixelRatio,1.6));
   const scene=new T.Scene(),cam=new T.PerspectiveCamera(56,1,.1,850);
   scene.background=new T.Color(0x97ceeb);scene.fog=new T.FogExp2(0xc2dee9,.004);
   scene.add(new T.HemisphereLight(0xfffaff,0x8899ad,2));
   const sun=new T.DirectionalLight(0xffedd0,2.3);sun.position.set(-40,60,20);scene.add(sun);
   const cube=new T.BoxGeometry(),materials=new Map();
   function box(x,y,z,w,h,d,c,geometry=cube){
     if(!materials.has(c))materials.set(c,new T.MeshStandardMaterial({color:c}));
     const mesh=new T.Mesh(geometry,materials.get(c));
     mesh.position.set(x,y,z);mesh.scale.set(w,h,d);scene.add(mesh);return mesh;
   }
   const backdrop=new T.Group();
   scene.add(backdrop);
   box(0,-.16,-150,65,.3,380,0x65676a);
   const road=box(0,-.05,-150,11,.1,380,0x383c43);
   box(-95,-1,-150,165,.2,650,0x377e99);
   const hill=new T.IcosahedronGeometry(1,1);
   for(let i=0;i<26;i++)box(-240+i*20,0,-370+45*Math.cos(i),85,40+26*Math.sin(i*3.6),75,0x395e56,hill);
   for(let i=0;i<16;i++){
     const z=-i*21;
     box(23,4,z,17,8,20,0xbec7cb);
     box(14.5,2.6,z,0.2,5.2,7,0x465562);
     box(14.4,6,z,.25,.6,20,i%2?0xdb5326:0x174475);
     box(-9,5,z,.09,10,.09,0x344051);
     box(-8,10,z,2.2,.12,.24,0x344051);
     box(-21,4,z,.07,10,.07,0xfafafa);
     box(-21,0,z,2,1.6,7,0xeceae1);
   }
   const tank=new T.CylinderGeometry(.5,.5,1,32);
   for(let i=0;i<7;i++)box(38,9,-40*i,23,18,23,0xf1ece1,tank);
   for(const child of [...scene.children])if(child.isMesh&&child!==road)backdrop.add(child);
   let disposed=false, plane, request;
   toggle=()=>{
     satellite=!!plane&&!satellite;
     if(plane)plane.visible=satellite;
     backdrop.visible=!satellite;
     road.visible=!satellite;
     scene.fog.density=satellite ? .001 : .004;
   };
   applyMap=async()=>{
     const key=token.trim();
     if(!key.startsWith('pk.')){mapStatus='Enter a public pk. token';settings=true;return}
     request?.abort();
     const controller=new AbortController();
     request=controller;
     const signal=controller.signal;
     mapStatus='Loading satellite…';settings=false;
     // Northbound Seaview straight. Snap both estimates onto Port Road when possible.
     let start=[174.9008,-41.2432],end=[174.90114,-41.24141],snapped=false;
     const metres=lat=>111319.49*Math.cos(lat*Math.PI/180);
     const auth='access_token='+encodeURIComponent(key);
     try{
       const resp=await fetch('https://api.mapbox.com/directions/v5/mapbox/driving/'+start.join(',')+';'+end.join(',')+'?overview=false&'+auth,{signal:AbortSignal.any([signal,AbortSignal.timeout(4500)])});
       const {waypoints:w}=await resp.json();
       if(w?.length===2&&w.every(p=>/port (road|rd)/i.test(p.name)&&p.distance<140)){
         const [a,b]=w.map(p=>p.location);
         const d=Math.hypot((b[0]-a[0])*metres(a[1]),(b[1]-a[1])*111319.49);
         if(d>150&&d<260){start=a;end=b;snapped=true}
       }
     }catch{}
     if(signal.aborted)return;
     const bearing=Math.atan2((end[0]-start[0])*metres(start[1]),(end[1]-start[1])*111319.49);
     const lat=start[1]+Math.cos(bearing)*length/2/111319.49;
     const lon=start[0]+Math.sin(bearing)*length/2/metres(lat);
     const size=1024*40075016.686*Math.cos(lat*Math.PI/180)/(512*2**17);
     const view=[lon.toFixed(6),lat.toFixed(6),17,(bearing*180/Math.PI+360)%360,0].join(',');
     try{
       const res=await fetch('https://api.mapbox.com/styles/v1/mapbox/satellite-v9/static/'+view+'/1024x1024@2x?'+auth,{signal});
       if(!res.ok)throw Error();
       const url=URL.createObjectURL(await res.blob());
       let texture;
       try{texture=await new T.TextureLoader().loadAsync(url)}finally{URL.revokeObjectURL(url)}
       if(disposed||signal.aborted){texture.dispose();return}
       texture.colorSpace=T.SRGBColorSpace;
       texture.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
       if(plane){scene.remove(plane);plane.geometry.dispose();plane.material.map.dispose();plane.material.dispose()}
       plane=new T.Mesh(new T.PlaneGeometry(size,size),new T.MeshBasicMaterial({map:texture}));
       plane.rotation.x=-Math.PI/2;plane.position.z=-length/2;scene.add(plane);
       satellite=false;toggle();
       mapStatus=snapped?'Approx. start':'Approx. alignment';
       try{localStorage.setItem('hillclimb-mapbox-token',key)}catch{}
     }catch{if(!signal.aborted){mapStatus='Satellite unavailable · check token or preview URL permissions';settings=true}}
   };
   token=(import.meta.env.VITE_MAPBOX_TOKEN||import.meta.env.VITE_MAPBOX_ACCESS_TOKEN||'').trim();
   try{token=localStorage.getItem('hillclimb-mapbox-token')||token}catch{}
   if(token)applyMap();else settings=true;
   for(let i=-3;i<75;i++){
     box(0,.01,-4*i,.11,.02,2,0xffeda4);
     for(const side of [-1,1])box(side*5.4,.4,-4*i,.42,.8,4,i%4?0xe0ded5:0xe9531b);
   }
   box(0,.01,0,10,.02,.2,0xffffff);
   for(let i=0;i<20;i++)for(let j=0;j<2;j++)box(i*.5-4.75,.015,-length-j*.5,.5,.03,.5,(i+j)%2?0xffffff:0x111111);
   for(const x of [-5,5])box(x,3,-length,.35,6,.35,0x172742);
   box(0,6,-length,10,.9,.4,0xff5917);
   const cars=new Map();
   let pair,elapsed,rivalTime;
   resetView=()=>{
     for(const c of cars.values())c.visible=false;
     pair=LIVERIES.filter(l=>l.model===model).slice(0,2).map((l,i)=>{
       if(!cars.has(l.id)){
         const c=makeCar(l);c.rotation.y=Math.PI;const shadow=box(0,.025,0,1.9,.012,4.45,0x191c23);c.add(shadow);scene.add(c);cars.set(l.id,c);
       }
       const c=cars.get(l.id);c.visible=true;c.position.set(i?2.35:-2.35,0,DIMS[model].L/2);return c;
     });
     carStatus=pair.every(c=>c.userData.glb)?'3D · GLB':'Fallback body';
     elapsed=0;
     while(run(elapsed).x<length)elapsed+=.001;
     rivalTime=elapsed+.26;
   };
   // Integrate acceleration a(1-v/vmax) analytically so frame rate cannot affect timing.
   function run(t){
     const {accel,vmax}=MODELS[model],k=.62*accel/vmax;
     t=Math.max(0,t);
     const v=vmax*(1-Math.exp(-k*t));
     return {v,x:vmax*t-v/k};
   }
   loadCarModels().then(()=>{
     if(disposed)return;
     reset();ready=true;
   });
   let last=performance.now();
   function frame(now){
     if(!ready)return;
     const dt=Math.min(.1,(now-last)/1000);last=now;
     if(phase==='Launch'||phase==='Racing'){
       const t=(now-green)/1000;
       if(!launch)signal=t>=0?'Green':t< -1.5?'Staged':t< -1?'•':t< -.5?'• •':'• • •';
       const rt=launch?(launch-green)/1000:Infinity;
       const p=run(t-rt),r=run(t-.26);
       distance=Math.min(length,p.x);speed=Math.round(p.v*3.6);
       pair[0].position.z=DIMS[model].L/2-p.x;
       pair[1].position.z=DIMS[model].L/2-r.x;
       animateWheels(pair[0],p.v,0,dt);animateWheels(pair[1],r.v,0,dt);
       if(t>=elapsed+rt){
         const total=elapsed+rt;
         signal=total<rivalTime?'You win':total===rivalTime?'Draw':'Rival wins';
         speed=Math.round(run(elapsed).v*3.6);
         slip='Reaction '+rt.toFixed(3)+' s · ET '+elapsed.toFixed(3)+' s · Total '+total.toFixed(3)+' s · Rival '+rivalTime.toFixed(3)+' s';
         if(!best||total<Number(best)){best=total.toFixed(3);try{localStorage.setItem('port-road-'+model,best)}catch{}}
         phase='Retry';
       }else if(!launch&&t>3){phase='Retry';signal='Timed out'}
     }
     const w=canvas.clientWidth,h=canvas.clientHeight;
     if(canvas.width!==Math.floor(w*renderer.getPixelRatio())||canvas.height!==Math.floor(h*renderer.getPixelRatio()))renderer.setSize(w,h,false);
     cam.aspect=w/h;cam.updateProjectionMatrix();
     const z=pair[0].position.z;
     cam.position.set(-.4,2.9,z+Math.max(8.5,6*h/w));cam.lookAt(0,.35,z-5);
     if(aerial){
       cam.position.set(0,Math.max(38,22*h/w),z+.01);cam.lookAt(0,0,z-6);
     }
     renderer.render(scene,cam);
   }
   function key(e){if(e.code==='Space'&&!e.repeat&&!['SELECT','INPUT','BUTTON'].includes(e.target.tagName)){e.preventDefault();press()}}
   window.addEventListener('keydown',key);renderer.setAnimationLoop(frame);
   return ()=>{
     disposed=true;request?.abort();
     window.removeEventListener('keydown',key);renderer.setAnimationLoop(null);
     scene.traverse(o=>{o.geometry?.dispose();for(const m of [o.material].flat()) {m?.map?.dispose();m?.dispose()}});
     renderer.dispose();
   };
 });
</script>
<svelte:head><meta name="robots" content="noindex,nofollow" /><title>Port Road Drags | Wellington Street Races</title></svelte:head>
<main>
 <canvas bind:this={canvas}></canvas>
 <header><a href="/">← Circuit</a><strong>PORT ROAD <em>DRAGS</em></strong><span>PREVIEW · SEAVIEW · ⅛ MILE</span></header>
 <aside>
   <button onclick={()=>settings=!settings}>Mapbox</button>
   {#if satellite||mapStatus.startsWith('Approx.')}<button onclick={e=>{toggle();e.currentTarget.blur()}}>{satellite?'Hide imagery':'Satellite'}</button>{/if}
   <button onclick={e=>{aerial=!aerial;e.currentTarget.blur()}}>{aerial?'Chase':'Overhead'}</button>
   <small>{carStatus} {satellite||mapStatus.startsWith('Loading')?mapStatus:''}</small>
   {#if satellite}<small><a href="https://www.mapbox.com/about/maps/" target="_blank" rel="noreferrer">© Mapbox</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a> · <a href="https://apps.mapbox.com/feedback/" target="_blank" rel="noreferrer">Improve map</a></small>{/if}
 </aside>
 {#if settings}
  <section>
   <h2>Port Road satellite overlay</h2>
   <p>Use the same public Mapbox token as Hill Climb. Saved in this browser for this preview.</p>
   <input aria-label="Public Mapbox token" type="password" placeholder="pk.…" bind:value={token}/>
   <p>{mapStatus}</p>
   <button onclick={()=>applyMap()}>Load imagery</button>
   <button onclick={()=>settings=false}>{satellite?'Close':'Use 3D scenery'}</button>
  </section>
 {/if}
 <div class="lights" class:go={signal==='Green'||signal==='Go'} class:red={signal==='Red light'}>{ready?signal:'Loading cars…'}</div>
 <footer>
  <div>{speed} km/h　 {distance.toFixed(1)} / 201.2 m　 Best total {best?best+' s':'—'}</div>
  <progress max={length} value={distance}></progress>
  <p>{slip||'Left lane · Stage, then launch on green · Space or tap · Auto gears'}</p>
  <select aria-label="Car" disabled={!ready||phase==='Launch'||phase==='Racing'} value={model} onchange={e=>{model=e.currentTarget.value;reset();e.currentTarget.blur()}}>
   {#each Object.entries(MODELS) as [id,m]}<option value={id}>{m.name}</option>{/each}
  </select>
  <button disabled={!ready||phase==='Racing'} onclick={e=>{e.currentTarget.blur();press()}}>{phase}</button>
 </footer>
</main>
<style>
 main,canvas{position:fixed;inset:0;width:100%;height:100%;background:#09162a}
 main{color:white;font:700 clamp(12px,2vw,17px) Arial;text-align:center}
 header,footer,.lights{position:absolute;background:#07142bef;left:0;right:0;padding:14px}
 header{display:flex;align-items:center;justify-content:space-between;gap:8px}
 strong{font:italic 1000 clamp(16px,3vw,34px) Arial}em{color:#ff722a}a{color:white}
 .lights{top:16%;margin:auto;width:fit-content;color:#ffb52a;font-size:26px;text-transform:uppercase}
 .go{color:#6fff96}.red{color:#ff5349}
 footer{bottom:0;padding-bottom:max(12px,env(safe-area-inset-bottom))}
 progress{width:90%;accent-color:#ff6822;height:7px}
 p{margin:8px auto;line-height:1.4}
 button,select{font:inherit;border:0;padding:12px;border-radius:4px}
 select{max-width:52%;background:#27395a;color:white}
 button{background:#ff712c;color:#101528;width:38%;max-width:240px;text-transform:uppercase;cursor:pointer}
 @media(max-height:500px){footer,header{padding:5px}p{margin:2px}.lights{padding:5px;font-size:18px}button,select{padding:7px}}
 aside,section{position:absolute;background:#07142bf5;padding:9px;border-radius:8px}
 aside{top:70px;left:10px;font-size:12px;text-align:left}
 aside button,section button{width:auto;padding:8px;font-size:12px}
 small{display:block;margin-top:5px}
 section{top:50%;left:50%;transform:translate(-50%,-50%);width:min(85%,380px);padding:20px;z-index:4}
 input{padding:10px;width:85%}
 @media(max-width:820px),(max-height:520px){aside{top:55px;left:3px;padding:4px}.lights{top:32%;font-size:16px;padding:6px}}
 @media(max-height:520px){aside{top:42px}.lights{top:22%}section{padding:8px}}
</style>
