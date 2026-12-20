<script>
  import {onMount} from 'svelte';
  import * as THREE from 'three';
  import {centroid,validFootprint} from '$lib/game/survey.js';
  let {pts=[],height=null,roof='unknown'}=$props();
  let canvas=$state(),available=$state(true),orbit=$state(35);
  let renderer,scene,camera,model,grid,observer,frame,resize;
  let generation=$state(0);
  onMount(()=>{
    try{
      renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false});
      renderer.setPixelRatio(Math.min(window.devicePixelRatio,2));
      renderer.setClearColor(0x182733);
      scene=new THREE.Scene();camera=new THREE.OrthographicCamera(-1,1,1,-1,.01,2000);
      scene.add(new THREE.HemisphereLight(0xdceeff,0x647187,2.5));
      const sun=new THREE.DirectionalLight(0xffffff,2.4);sun.position.set(-60,100,40);scene.add(sun);
      resize=()=>{if(renderer&&canvas.clientWidth&&canvas.clientHeight){renderer.setSize(canvas.clientWidth,canvas.clientHeight,false);frame?.();}};
      observer=new ResizeObserver(resize);observer.observe(canvas);generation++;
    }catch{available=false;}
    return ()=>{observer?.disconnect();disposeModel();renderer?.dispose();};
  });
  function disposeModel(){
    if(model){scene?.remove(model);model.traverse(o=>{o.geometry?.dispose();if(Array.isArray(o.material))o.material.forEach(m=>m.dispose());else o.material?.dispose();});model=null;}
    if(grid){scene?.remove(grid);grid.geometry.dispose();grid.material.dispose();grid=null;}
  }
  $effect(()=>{
    const current=pts.map(p=>[...p]),h=Number(height),angle=orbit;generation;
    if(!renderer||!scene||!camera)return;
    disposeModel();
    if(!validFootprint(current)){renderer.clear();frame=null;return;}
    const c=centroid(current),depth=h>0?Math.min(h,500):10;
    const span=Math.max(5,...current.map(p=>Math.hypot(p[0]-c[0],p[1]-c[1]))),size=Math.max(span*2,depth)*1.15;
    const shape=new THREE.Shape();current.forEach((p,i)=>i?shape.lineTo(p[0]-c[0],-(p[1]-c[1])):shape.moveTo(p[0]-c[0],-(p[1]-c[1])));shape.closePath();
    const g=new THREE.ExtrudeGeometry(shape,{depth,bevelEnabled:false,steps:1});g.rotateX(-Math.PI/2);
    const mesh=new THREE.Mesh(g,[new THREE.MeshStandardMaterial({color:0xe8ba78,roughness:.9}),new THREE.MeshStandardMaterial({color:0x92b4c8,roughness:.9})]);model=new THREE.Group();model.add(mesh);
    const edges=new THREE.LineSegments(new THREE.EdgesGeometry(g),new THREE.LineBasicMaterial({color:0x28424e}));model.add(edges);scene.add(model);
    grid=new THREE.GridHelper(Math.ceil(size*2/10)*10,Math.min(40,Math.ceil(size*2/5)),0x64808b,0x344d5a);grid.position.y=-.06;scene.add(grid);
    frame=()=>{if(!renderer||!canvas.clientHeight)return;const aspect=canvas.clientWidth/canvas.clientHeight,range=size*0.77*Math.max(1,1/aspect);camera.left=-range*aspect;camera.right=range*aspect;camera.top=range;camera.bottom=-range;camera.far=Math.max(2000,size*15);const r=angle*Math.PI/180;camera.position.set(Math.sin(r)*size*2,depth/2+size*1.5,Math.cos(r)*size*2);camera.lookAt(0,depth*.45,0);camera.updateProjectionMatrix();renderer.render(scene,camera);};
    resize?.();frame();
  });
</script>
<div class="mass-preview">
  <div class="preview-header"><strong>3D footprint preview</strong><span> {height>0?'Height '+height+' m':'10 m placeholder'}</span></div>
  {#if available}<canvas bind:this={canvas} aria-label="Three-dimensional building massing preview"></canvas>{:else}<div class="fallback">WebGL unavailable on this device. The plan outline is still editable.</div>{/if}
  <label>View angle <input type="range" min="0" max="360" step="5" bind:value={orbit}/></label>
  <small>Outline massing only; {roof==='unknown'?'roof shape not established':roof+' roof recorded for later modelling'}.</small>
</div>
<style>
  .mass-preview{border:1px solid #425967;border-radius:7px;overflow:hidden;background:#182733;padding:8px;display:grid;gap:6px}
  .preview-header{display:flex;justify-content:space-between;gap:8px;align-items:center;font-size:11px}.preview-header span,small{color:#aebfc9;font-size:10px}
  canvas{display:block;width:100%;height:144px;border-radius:5px;max-width:100%}.mass-preview label{display:flex;align-items:center;gap:8px;font-size:11px;color:#c1d0d9}.mass-preview input{flex:1;min-width:0;accent-color:#f1ac4d}.fallback{padding:15px;font-size:11px}
</style>
