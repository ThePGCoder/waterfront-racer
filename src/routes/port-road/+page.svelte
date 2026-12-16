<script>
 import {onMount} from 'svelte';
 import * as T from 'three';
 import {MODELS,DIMS,LIVERIES,makeCarMesh,animateWheels} from '$lib/game/car.js';
 const length=201.168;
 let canvas,model='skyline',phase='Stage',signal='Ready',speed=0,distance=0,slip='',best='',green,launch,resetView;
 function reset(){
   phase='Stage';signal='Ready';speed=distance=0;slip='';launch=null;
   try{best=localStorage.getItem('port-road-'+model)||''}catch{}
   resetView?.();
 }
 function press(){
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
   box(0,-.16,-150,65,.3,380,0x65676a);
   box(0,-.05,-150,11,.1,380,0x383c43);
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
         const c=makeCarMesh(l);c.rotation.y=Math.PI;const shadow=box(0,.025,0,1.9,.012,4.45,0x191c23);c.add(shadow);scene.add(c);cars.set(l.id,c);
       }
       const c=cars.get(l.id);c.visible=true;c.position.set(i?2.35:-2.35,0,DIMS[model].L/2);return c;
     });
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
   reset();
   let last=performance.now();
   function frame(now){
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
     renderer.setSize(w,h,false);cam.aspect=w/h;cam.updateProjectionMatrix();
     const z=pair[0].position.z;
     cam.position.set(-.4,2.9,z+Math.max(8.5,6*h/w));cam.lookAt(0,.35,z-5);
     renderer.render(scene,cam);
   }
   function key(e){if(e.code==='Space'&&!e.repeat&&e.target.tagName!=='SELECT'){e.preventDefault();press()}}
   window.addEventListener('keydown',key);renderer.setAnimationLoop(frame);
   return ()=>{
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
 <div class="lights" class:go={signal==='Green'||signal==='Go'} class:red={signal==='Red light'}>{signal}</div>
 <footer>
  <div>{speed} km/h　 {distance.toFixed(1)} / 201.2 m　 Best total {best?best+' s':'—'}</div>
  <progress max={length} value={distance}></progress>
  <p>{slip||'Left lane · Stage, then launch on green · Space or tap · Auto gears'}</p>
  <select aria-label="Car" disabled={phase==='Launch'||phase==='Racing'} value={model} onchange={e=>{model=e.currentTarget.value;reset();e.currentTarget.blur()}}>
   {#each Object.entries(MODELS) as [id,m]}<option value={id}>{m.name}</option>{/each}
  </select>
  <button disabled={phase==='Racing'} onclick={press}>{phase}</button>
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
</style>
