<script>
  import { Track } from '$lib/game/track.js';
  import { SURVEY_STREETS } from '$lib/game/streetSurvey.js';
  import { buildingCatalogue, PHOTO_1993, PHOTO_1988 } from '$lib/game/survey.js';
  import { streetReview } from '$lib/game/streetReview.js';
  import SurveyMapbox from './SurveyMapbox.svelte';

  let { year, layoutKey }=$props();
  const areas=[
    {id:'all',label:'Full circuit',x:145,z:-300,w:1120,h:1690},
    {id:'quays',label:'City quays',x:-105,z:-580,w:425,h:930},
    {id:'cable',label:'Cable Street',x:125,z:170,w:550,h:485},
    {id:'chaffers',label:'Chaffers',x:640,z:340,w:850,h:600}
  ];
  let area=$state('all'),width=$state(500),height=$state(510),showStreets=$state(true),showBuildings=$state(true);
  const token=(import.meta.env.VITE_MAPBOX_TOKEN||import.meta.env.VITE_MAPBOX_ACCESS_TOKEN||'').trim();
  let base=$state('aerial'),mapboxReady=$state(false),mapboxError=$state('');
  const region=$derived(areas.find(a=>a.id===area));
  const cam=$derived({x:region.x,z:region.z,scale:Math.max(region.w/Math.max(1,width),region.h/Math.max(1,height))});
  const view=$derived([cam.x-width*cam.scale/2,cam.z-height*cam.scale/2,width*cam.scale,height*cam.scale].join(' '));
  const track=$derived(new Track(layoutKey));
  const trackPath=$derived('M'+track.samples.filter((_,i)=>i%4===0).map(p=>p.x.toFixed(2)+','+p.z.toFixed(2)).join('L')+'Z');
  const buildings=$derived(buildingCatalogue(year));
  const review=$derived(streetReview(buildings));
  const string=pts=>pts.map(p=>p.join(',')).join(' ');
  const transform=p=>'translate('+p.x+' '+p.z+') rotate(-90)';
  function changeBase(next){base=next;mapboxReady=false;mapboxError='';}
  function location(s){
    // Longest segment supplies an uncluttered street label along its direction.
    let a=s.pts[0],b=s.pts[1],len=0;
    for(let i=1;i<s.pts.length;i++){
      const p=s.pts[i-1],q=s.pts[i],l=Math.hypot(q[0]-p[0],q[1]-p[1]);if(l>len){a=p;b=q;len=l;}
    }
    const x=(a[0]+b[0])/2,z=(a[1]+b[1])/2;
    let angle=Math.atan2(b[1]-a[1],b[0]-a[0])*180/Math.PI;if(angle>90)angle-=180;if(angle< -90)angle+=180;
    return {x,z,angle};
  }
  const major=new Set(['jervois','customhouse','waterloo','cable','cable-east','wakefield','oriental','herd','taranaki','whitmore']);
</script>

<div class="street-plan">
  <div class="planbar">
    <div><strong>Street &amp; building alignment</strong><small>North up · historical reference</small></div>
    <select aria-label="Map area" bind:value={area}>{#each areas as a}<option value={a.id}>{a.label}</option>{/each}</select>
  </div>
  <div class="plan-controls">
    <button class:active={base==='aerial'} onclick={()=>changeBase('aerial')}>Historic aerial</button>
    <button class:active={base==='diagram'} onclick={()=>changeBase('diagram')}>Diagram</button>
    <button class:active={base==='mapbox'} onclick={()=>changeBase('mapbox')} disabled={!token.startsWith('pk.')} title={token.startsWith('pk.')?'Modern reference streets':'Set a public Mapbox token in the survey'}>Mapbox streets</button>
    <label><input type="checkbox" bind:checked={showStreets}/> Streets</label>
    <label><input type="checkbox" bind:checked={showBuildings}/> Buildings</label>
  </div>
  <div class="viewport" bind:clientWidth={width} bind:clientHeight={height}>
    {#if base==='mapbox'&&token.startsWith('pk.')}
      <SurveyMapbox {token} {cam} {width} {height} onReady={()=>{mapboxReady=true;mapboxError='';}} onPending={()=>{mapboxReady=false;mapboxError='';}} onError={message=>{mapboxReady=false;mapboxError=message;}}/>
    {/if}
    <svg viewBox={view} role="img" aria-label="Historical streets, selected year's building outlines and playable circuit">
      <defs><clipPath id="race-earlier-aerial"><polygon points={string(PHOTO_1988.coverage)}/></clipPath></defs>
      {#if base==='aerial'||base==='mapbox'&&!mapboxReady}
        <g opacity=".68"><g clip-path="url(#race-earlier-aerial)"><image href={PHOTO_1988.url} width={PHOTO_1988.w} height={PHOTO_1988.h} transform={transform(PHOTO_1988)}/></g><image href={PHOTO_1993.url} width={PHOTO_1993.w} height={PHOTO_1993.h} transform={transform(PHOTO_1993)}/></g>
      {/if}
      {#if showStreets}
        {#each SURVEY_STREETS as s (s.id)}
          <polyline points={string(s.pts)} fill="none" stroke="#10222e" stroke-width="5" opacity=".65" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>
          <polyline points={string(s.pts)} fill="none" stroke={s.approx||s.year===1988?'#ffc16b':'#83eaff'} stroke-width="2" stroke-dasharray={s.approx||s.year===1988?'4 3':undefined} vector-effect="non-scaling-stroke" stroke-linejoin="round"/>
        {/each}
      {/if}
      {#if showBuildings}
        {#each buildings as b (b.id)}
          <polygon points={string(b.pts)} fill={review.has(b.id)?'#f77870':'#53dcb6'} fill-opacity={review.has(b.id)?.45:.25} stroke={review.has(b.id)?'#ff8a82':'#63e1c6'} stroke-width="1" vector-effect="non-scaling-stroke"><title>{b.name}{review.has(b.id)?' · possible street crossing':''}</title></polygon>
        {/each}
      {/if}
      <path d={trackPath} fill="none" stroke="#152024" stroke-width="6" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
      <path d={trackPath} fill="none" stroke="#ff852e" stroke-width="3" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
      {#if showStreets}
        {#each SURVEY_STREETS.filter(s=>area!=='all'||major.has(s.id)) as s (s.id)}
          {@const l=location(s)}
          <text x={l.x} y={l.z} transform={'rotate('+l.angle+' '+l.x+' '+l.z+')'} font-size={cam.scale*10} text-anchor="middle" dominant-baseline="central" class="street-name">{s.name}</text>
        {/each}
      {/if}
    </svg>
    <div class="north">N ↑</div>
    {#if base==='mapbox'&&!mapboxReady}<div class="mapstatus">{mapboxError||'Loading modern street map…'}</div>{/if}
  </div>
  <div class="legend"><span class="route">Playable race line</span><span class="streets">Reference street lines</span><span class="buildings">Building outlines</span><span class="conflicts">Possible crossings</span></div>
  <p>{review.size} of {buildings.length} catalogued footprints intersect a reference centreline. The 1988/1993 traces are approximate; this is a review flag, not a verified placement error.</p>
  <a href="/survey?review=1">Open detailed 1993 placement review →</a>
  {#if !token.startsWith('pk.')}<small class="muted">Mapbox can be connected using a public token in the detailed survey.</small>{/if}
</div>
<style>
  .street-plan{border:1px solid #ffffff24;border-radius:12px;background:#101d30;overflow:hidden;min-width:0;padding:12px;display:flex;flex-direction:column;gap:10px}
  .planbar{display:flex;justify-content:space-between;align-items:center;gap:8px}
  .planbar strong{font-size:16px;display:block}.planbar small,.muted{display:block;color:#a6b4c4;font-size:12px}
  select,button{font:inherit;font-size:12px;border:1px solid #ffffff30;border-radius:5px;background:#19283a;color:#e8eff7;padding:7px 9px;cursor:pointer}
  select{max-width:45%}button.active{border-color:#ff852e;color:#ffb675;background:#3e291f}button:disabled{opacity:.45;cursor:not-allowed}
  .plan-controls{display:flex;flex-wrap:wrap;align-items:center;gap:6px}.plan-controls label{font-size:12px;display:flex;align-items:center;gap:4px;color:#dbe6f0}
  .viewport{height:clamp(375px,54vh,620px);position:relative;overflow:hidden;border-radius:7px;background:#10242c;border:1px solid #ffffff20}
  svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
  .street-name{fill:#fff;stroke:#12212c;stroke-width:2.4px;vector-effect:non-scaling-stroke;paint-order:stroke;font-weight:700}
  .north,.mapstatus{position:absolute;top:8px;left:8px;padding:4px 7px;background:#0c192add;border-radius:4px;color:#fff;font-weight:700;font-size:12px}.mapstatus{top:auto;bottom:8px;font-weight:400}
  .legend{display:flex;flex-wrap:wrap;gap:7px 13px;color:#c3d0de;font-size:12px}.legend span::before{content:'';display:inline-block;width:9px;height:9px;border-radius:2px;background:var(--key);margin-right:5px}.route{--key:#ff852e}.streets{--key:#83eaff}.buildings{--key:#63e1c6}.conflicts{--key:#ff8a82}
  p{font-size:12px;line-height:1.45;color:#b4c1cf;margin:0}a{font-size:13px;color:#ffb675;font-weight:700;text-decoration:none}a:hover{text-decoration:underline}
</style>
