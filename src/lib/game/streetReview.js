// Compare catalogued footprints against the *reference* street centreline.
// These are candidate discrepancies, not evidence that a building (or road)
// is at the wrong location; the historical traces are approximate.
import { SURVEY_STREETS } from './streetSurvey.js';
import { pointInPoly } from './track.js';

const cross=(ax,az,bx,bz)=>ax*bz-az*bx;
function lengthInside(a,b,ring){
  const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
  if(!len)return 0;
  const cuts=[0,1];
  for(let i=0;i<ring.length;i++){
    const p=ring[i],q=ring[(i+1)%ring.length],ex=q[0]-p[0],ez=q[1]-p[1];
    const denom=cross(dx,dz,ex,ez);
    if(Math.abs(denom)<1e-9)continue;
    const px=p[0]-a[0],pz=p[1]-a[1];
    const t=cross(px,pz,ex,ez)/denom,u=cross(px,pz,dx,dz)/denom;
    if(t>0&&t<1&&u>=0&&u<=1)cuts.push(t);
  }
  cuts.sort((x,y)=>x-y);
  let inside=0;
  for(let i=1;i<cuts.length;i++){
    const t=(cuts[i]+cuts[i-1])/2;
    const x=a[0]+dx*t,z=a[1]+dz*t;
    // A line merely touching or following a footprint edge is not a crossing.
    const boundary=ring.some((p,j)=>{
      const q=ring[(j+1)%ring.length];
      return Math.abs(cross(q[0]-p[0],q[1]-p[1],x-p[0],z-p[1]))<1e-7&&
        x>=Math.min(p[0],q[0])-1e-7&&x<=Math.max(p[0],q[0])+1e-7&&
        z>=Math.min(p[1],q[1])-1e-7&&z<=Math.max(p[1],q[1])+1e-7;
    });
    if(!boundary&&pointInPoly(x,z,ring))inside+=(cuts[i]-cuts[i-1])*len;
  }
  return inside;
}

export function streetCrossings(pts,streets=SURVEY_STREETS){
  if(!pts||pts.length<3)return [];
  const minX=Math.min(...pts.map(p=>p[0])),maxX=Math.max(...pts.map(p=>p[0]));
  const minZ=Math.min(...pts.map(p=>p[1])),maxZ=Math.max(...pts.map(p=>p[1]));
  const hits=[];
  for(const s of streets){
    let metres=0;
    for(let i=1;i<s.pts.length;i++){
      const a=s.pts[i-1],b=s.pts[i];
      if(Math.max(a[0],b[0])<minX||Math.min(a[0],b[0])>maxX||
        Math.max(a[1],b[1])<minZ||Math.min(a[1],b[1])>maxZ)continue;
      metres+=lengthInside(a,b,pts);
    }
    if(metres>1)hits.push({id:s.id,name:s.name,metres,approx:!!s.approx,year:s.year});
  }
  return hits.sort((a,b)=>b.metres-a.metres);
}
export function streetReview(rows,streets=SURVEY_STREETS){
  return new Map(rows.map(r=>[r.id,streetCrossings(r.pts,streets)]).filter(([,hits])=>hits.length));
}

// Local bearing of the nearest segment, modulo 180° from east, for checking
// a building's long axis. This is not an automatic rotation suggestion.
export function nearestStreetAxis(point,streets=SURVEY_STREETS){
  if(!point)return null;
  let best=null;
  for(const s of streets)for(let i=1;i<s.pts.length;i++){
    const a=s.pts[i-1],b=s.pts[i],dx=b[0]-a[0],dz=b[1]-a[1],l=dx*dx+dz*dz;
    if(!l)continue;
    const t=Math.max(0,Math.min(1,((point[0]-a[0])*dx+(point[1]-a[1])*dz)/l));
    const distance=Math.hypot(point[0]-a[0]-dx*t,point[1]-a[1]-dz*t);
    if(!best||distance<best.distance)best={id:s.id,name:s.name,distance,angle:((Math.atan2(dz,dx)*180/Math.PI)%180+180)%180,approx:!!s.approx,year:s.year};
  }
  return best;
}
