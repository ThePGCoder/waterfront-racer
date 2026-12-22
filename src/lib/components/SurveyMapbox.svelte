<script>
  import {onMount} from 'svelte';
  import {referenceCamera,staticStreetMapUrl} from '$lib/game/surveyReference.js';
  let {token,cam,width,height,onReady=()=>{},onError=()=>{},onPending=()=>{}}=$props();
  let host=$state(),map=$state.raw(null),staticMode=$state(false),staticUrl=$state(''),staticReady=$state(false);
  let lastSize='',lastCamera='';
  function loadMapbox(){
    if(window.mapboxgl)return Promise.resolve(window.mapboxgl);
    if(window.__surveyMapboxLoading)return window.__surveyMapboxLoading;
    window.__surveyMapboxLoading=new Promise((resolve,reject)=>{
      if(!document.querySelector('link[data-survey-mapbox]')){
        const css=document.createElement('link');css.rel='stylesheet';
        css.href='https://api.mapbox.com/mapbox-gl-js/v3.15.0/mapbox-gl.css';css.dataset.surveyMapbox='1';document.head.append(css);
      }
      const script=document.createElement('script');script.src='https://api.mapbox.com/mapbox-gl-js/v3.15.0/mapbox-gl.js';
      script.onload=()=>resolve(window.mapboxgl);script.onerror=()=>{delete window.__surveyMapboxLoading;script.remove();reject(new Error('Mapbox could not be loaded.'));};document.head.append(script);
    });
    return window.__surveyMapboxLoading;
  }
  function activateStatic(){
    staticMode=true;map=null;onPending();
  }
  onMount(()=>{
    let cancelled=false,instance,loaded=false;
    loadMapbox().then(gl=>{
      if(cancelled)return;
      if(typeof gl.supported==='function'&&!gl.supported()){activateStatic();return;}
      instance=new gl.Map({container:host,accessToken:token,style:'mapbox://styles/mapbox/streets-v12',projection:'mercator',interactive:false,attributionControl:true,...referenceCamera(cam)});
      map=instance;
      instance.on('load',()=>{if(!cancelled){loaded=true;onReady();}});
      instance.on('error',()=>{if(!cancelled&&!loaded&&!staticMode){activateStatic();instance?.remove();instance=null;}});
    }).catch(()=>{if(!cancelled)activateStatic();});
    return ()=>{cancelled=true;instance?.remove();map=null;};
  });
  $effect(()=>{
    if(!staticMode)return;
    const target=staticStreetMapUrl(cam,width,height,token);
    // Request a new map only after zoom/pan settles. Never display the old
    // map under a new world-coordinate view because that would misalign it.
    staticReady=false;staticUrl='';onPending();
    const timer=setTimeout(()=>{staticUrl=target;},250);
    return ()=>clearTimeout(timer);
  });
  $effect(()=>{
    const instance=map,c=referenceCamera(cam),size=width+'x'+height,key=JSON.stringify(c);
    if(!instance)return;
    if(size!==lastSize){instance.resize();lastSize=size;}
    if(key!==lastCamera){instance.jumpTo(c);lastCamera=key;}
  });
</script>
<div class="mapbox-reference" aria-label="Modern Mapbox reference">
  <div class="mapbox-gl-host" bind:this={host}></div>
  {#if staticMode&&staticUrl}
    {#key staticUrl}<img class:staticReady src={staticUrl} alt="Mapbox Streets, modern geographic reference" onload={()=>{staticReady=true;onReady();}} onerror={()=>{staticReady=false;onError('Mapbox streets could not load. Check the public token or connection.');}}/>{/key}
    {#if staticReady}<div class="static-credit">Static Mapbox streets</div>{/if}
  {/if}
</div>
<style>
  .mapbox-reference{position:absolute;inset:0;pointer-events:none;overflow:hidden}
  .mapbox-gl-host{position:absolute;inset:0}
  img{position:absolute;inset:0;width:100%;height:100%;object-fit:fill;opacity:0}
  img.staticReady{opacity:1}
  .static-credit{position:absolute;right:8px;top:8px;background:#0c192adc;color:#fff;padding:3px 5px;border-radius:3px;font-size:10px}
  .mapbox-reference :global(.mapboxgl-control-container){position:absolute;inset:0;z-index:5;pointer-events:none}
  .mapbox-reference :global(.mapboxgl-ctrl){pointer-events:auto}
  .mapbox-reference :global(.mapboxgl-ctrl-bottom-left),.mapbox-reference :global(.mapboxgl-ctrl-bottom-right){bottom:48px}
</style>
