<script>
  import { onMount } from 'svelte';
  import * as THREE from 'three';
  import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
  import { pilotBuildings, pilotSource } from '$lib/game/historicalPilot.js';
  let host;
  let selected = $state(pilotBuildings[0].id);
  let height = $state(pilotBuildings[0].height);
  let meshes = new Map();
  function choose(id) {
    selected = id;
    height = meshes.get(id)?.userData.height ?? pilotBuildings.find(b=>b.id===id).height;
  }
  function adjust(v) {
    height = Number(v);
    const m = meshes.get(selected);
    if(m){m.scale.y = height / m.userData.originalHeight; m.userData.height = height;}
  }
  onMount(() => {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#b8c8d4');
    const renderer = new THREE.WebGLRenderer({antialias:true});
    renderer.setPixelRatio(Math.min(devicePixelRatio,2));
    host.appendChild(renderer.domElement);
    const camera = new THREE.PerspectiveCamera(45,1,0.5,2000);
    camera.position.set(180,220,230);
    const controls = new OrbitControls(camera,renderer.domElement);
    controls.target.set(0,0,0); controls.update();
    scene.add(new THREE.HemisphereLight(0xffffff,0x777777,2));
    const sun = new THREE.DirectionalLight(0xffffff,2);sun.position.set(100,200,100);scene.add(sun);
    scene.add(new THREE.GridHelper(500,50,0x777777,0xaaaaaa));
    for(const b of pilotBuildings){
      const shape = new THREE.Shape(b.roofPixels.map(([u,v])=>new THREE.Vector2((v-pilotSource.origin[1])*pilotSource.metresPerPixel,(u-pilotSource.origin[0])*pilotSource.metresPerPixel)));
      const geo = new THREE.ExtrudeGeometry(shape,{depth:b.height,bevelEnabled:false});
      geo.rotateX(-Math.PI/2);
      const mesh = new THREE.Mesh(geo,[new THREE.MeshStandardMaterial({color:0xbab9ae}),new THREE.MeshStandardMaterial({color:0x99968d})]);
      mesh.userData={id:b.id,height:b.height,originalHeight:b.height}; meshes.set(b.id,mesh);scene.add(mesh);
    }
    const resize=()=>{const w=host.clientWidth,h=host.clientHeight;renderer.setSize(w,h);camera.aspect=w/Math.max(h,1);camera.updateProjectionMatrix();};
    const ro=new ResizeObserver(resize);ro.observe(host);resize();
    renderer.setAnimationLoop(()=>{for(const [id,m] of meshes){m.material[1].color.set(id===selected?0xe8a34b:0x99968d);}controls.update();renderer.render(scene,camera);});
    return ()=>{renderer.setAnimationLoop(null);ro.disconnect();controls.dispose();scene.traverse(o=>{o.geometry?.dispose();if(o.material){for(const m of [].concat(o.material))m.dispose();}});renderer.dispose();renderer.domElement.remove();meshes.clear();};
  });
</script>
<svelte:head><title>Historical CBD pilot | Waterfront Racer</title></svelte:head>
<div class="page">
  <header><a href="/">← Waterfront Racer</a><h1>Historical CBD pilot</h1><p>15 traced roof outlines · provisional local scale and heights · not aligned to the race yet.</p></header>
  <div class="layout"><div class="viewport" bind:this={host}></div><aside><label for="building">Building</label><select id="building" value={selected} onchange={e=>choose(e.currentTarget.value)}>{#each pilotBuildings as b}<option value={b.id}>{b.id}</option>{/each}</select><label for="height">Estimated height: {height} m</label><input id="height" type="range" min="3" max="100" value={height} oninput={e=>adjust(e.currentTarget.value)} /><p>Drag to orbit, scroll to zoom. Height changes are temporary.</p><small>Source: RetroLens SN C9271 Q/1, LINZ CC BY 3.0.</small></aside></div>
</div>
<style>
.page{padding:20px;background:#17202b;color:#eee;min-height:100vh;font-family:system-ui}a{color:#ffb35c}.layout{display:grid;grid-template-columns:minmax(0,1fr) 240px;gap:16px}.viewport{height:70vh;min-height:350px;overflow:hidden}aside{display:flex;flex-direction:column;gap:12px;padding:16px;background:#25303d}select,input{width:100%}@media(max-width:700px){.layout{grid-template-columns:1fr}.viewport{height:55vh}}
</style>