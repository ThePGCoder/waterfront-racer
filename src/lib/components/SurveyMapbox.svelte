<script>
  import {onMount} from 'svelte';
  import {referenceCamera} from '$lib/game/surveyReference.js';
  let {token,cam,width,height,onReady=()=>{},onError=()=>{}}=$props();
  let host=$state(),map=$state.raw(null);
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
  onMount(()=>{
    let cancelled=false,instance;
    loadMapbox().then(gl=>{
      if(cancelled)return;
      instance=new gl.Map({container:host,accessToken:token,style:'mapbox://styles/mapbox/streets-v12',projection:'mercator',interactive:false,attributionControl:true,...referenceCamera(cam)});
      map=instance;
      instance.on('load',()=>{if(!cancelled)onReady();});
      instance.on('error',()=>{if(!cancelled)onError('Mapbox reference could not load. Check the public token or connection.');});
    }).catch(e=>{if(!cancelled)onError(e.message);});
    return ()=>{cancelled=true;instance?.remove();map=null;};
  });
  $effect(()=>{
    const instance=map,c=referenceCamera(cam),size=width+'x'+height,key=JSON.stringify(c);
    if(!instance)return;
    if(size!==lastSize){instance.resize();lastSize=size;}
    if(key!==lastCamera){instance.jumpTo(c);lastCamera=key;}
  });
</script>
<div class="mapbox-reference" bind:this={host} aria-label="Modern Mapbox reference"></div>
<style>
  .mapbox-reference{position:absolute;inset:0;pointer-events:none;overflow:hidden}
  .mapbox-reference :global(.mapboxgl-control-container){position:absolute;inset:0;z-index:5;pointer-events:none}
  .mapbox-reference :global(.mapboxgl-ctrl){pointer-events:auto}
  .mapbox-reference :global(.mapboxgl-ctrl-bottom-left),.mapbox-reference :global(.mapboxgl-ctrl-bottom-right){bottom:48px}
</style>
