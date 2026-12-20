// Pure editing geometry. x east, z south. A positive rotation is clockwise
// on the historical north-up survey. Draft points remain the source of truth.
export function moveOutline(pts,dx,dz){return pts.map(([x,z])=>[x+dx,z+dz]);}
export function rotateOutline(pts,center,degrees){
  const r=degrees*Math.PI/180,c=Math.cos(r),s=Math.sin(r);
  return pts.map(([x,z])=>{const dx=x-center[0],dz=z-center[1];return [center[0]+c*dx-s*dz,center[1]+s*dx+c*dz];});
}
export function moveCorner(pts,index,p){return pts.map((q,i)=>i===index?[...p]:[...q]);}
export function insertCorner(pts,index,p){return [...pts.slice(0,index+1),[...p],...pts.slice(index+1)];}
export function angleDelta(start,p,center){
  const a=Math.atan2(start[1]-center[1],start[0]-center[0]),b=Math.atan2(p[1]-center[1],p[0]-center[0]);
  let d=(b-a)*180/Math.PI;return ((d+540)%360)-180;
}
export function rotationHandle(pts,c,scale){
  // North-facing handle beyond the current footprint's bounding radius;
  // a separate fixed centre marker remains easy to hit on small buildings.
  const far=Math.max(0,...pts.map(p=>Math.hypot(p[0]-c[0],p[1]-c[1])));
  return [c[0],c[1]-far-24*scale];
}
export function footprintMetrics(pts){
  if(pts.length<3)return null;
  // Minimum-area enclosing rectangle over exterior edge directions. The
  // longest rectangle axis is reported modulo 180°, not a facade heading.
  let best=null;
  for(let i=0;i<pts.length;i++){
    const p=pts[i],q=pts[(i+1)%pts.length],a=Math.atan2(q[1]-p[1],q[0]-p[0]);
    if(Math.hypot(q[0]-p[0],q[1]-p[1])<.01)continue;
    const cos=Math.cos(a),sin=Math.sin(a);
    let u0=Infinity,v0=Infinity,u1=-Infinity,v1=-Infinity;
    for(const [x,z] of pts){const u=x*cos+z*sin,v=-x*sin+z*cos;u0=Math.min(u0,u);u1=Math.max(u1,u);v0=Math.min(v0,v);v1=Math.max(v1,v);}
    const u=u1-u0,v=v1-v0;let deg=(a+(v>u?Math.PI/2:0))*180/Math.PI;
    deg=((deg%180)+180)%180;
    const candidate={length:Math.max(u,v),width:Math.min(u,v),rotation:deg,area:u*v};
    if(!best||candidate.area<best.area-1e-5||Math.abs(candidate.area-best.area)<1e-5&&candidate.rotation<best.rotation)best=candidate;
  }
  return best;
}
export function shortestAxisTurn(current,target){return ((target-current+270)%180)-90;}
