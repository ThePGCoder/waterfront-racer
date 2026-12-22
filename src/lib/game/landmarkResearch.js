// Cross-reference of period imagery, modern LINZ roof polygons/address points,
// and the WCC heritage register. A modern roof is NOT a historical floor plan.
import {LANDMARK_RESEARCH} from './landmarkResearchData.js';
export {LANDMARK_RESEARCH};
export const RESEARCHED_ROADS=LANDMARK_RESEARCH.roads;
export const researchFor=name=>LANDMARK_RESEARCH.buildings[name]??null;

export function applyResearchFit(b){
  const r=researchFor(b.name);
  if(!r?.apply)return r?.year?{...b,from:r.year}:b;
  // Use the surveyed exterior as approximate ground massing for surviving
  // buildings. Keep the model key unchanged for era logic and facade models.
  // The axis is measured clockwise from game east, modulo 180 degrees.
  return {...b,pts:r.modern.pts.map(p=>[...p]),oct:undefined,lean:0,
    frontAngle:r.modern.angle*Math.PI/180,from:r.year??b.from,
    fitNote:'LINZ / WCC rescan: '+r.name+' — '+r.address+
      '. Measured modern surviving roof used as approximate historical massing; height and facade remain approximate.'};
}
