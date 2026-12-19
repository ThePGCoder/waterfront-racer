// src/lib/game/race.js  [codebase: waterfront-racer]
// Race-day systems: the weather on the day, fuel, tyre wear and pit stops.
//  • Conditions are picked at random for each race (or chosen on the menu). They change the light,
//    the haze, grip for every car and how fast tyres wear; rain adds falling drops.
//  • Fuel: the car is fuelled for the race distance plus a margin, up to a full tank (about six laps
//    of the Grand Prix circuit), so long races need a stop. Empty = the engine cuts out.
//  • Tyres: each corner wears with speed and sliding; worn tyres lose up to 20% grip.
//  • Pit-lane placement and staged crew service live in pitlane.js.
import * as THREE from 'three';

export const CONDITIONS = {
  fine: { label: 'Fine and sunny', temp: '21°C', grip: 1, wear: 1, sky: '#a9c4d6', fog: '#c3d4de', fogFar: 26000, sun: 2.4, hemi: 1.25, exposure: 1.05, rain: 0, weight: 0.4 },
  overcast: { label: 'Overcast', temp: '16°C', grip: 0.97, wear: 0.85, sky: '#9ea7ae', fog: '#aab2b8', fogFar: 14000, sun: 0.8, hemi: 1.55, exposure: 0.98, rain: 0, weight: 0.25 },
  southerly: { label: 'Cold southerly, showers', temp: '11°C', grip: 0.92, wear: 0.75, sky: '#8e99a4', fog: '#98a2ab', fogFar: 8000, sun: 0.6, hemi: 1.45, exposure: 0.95, rain: 0.35, weight: 0.15 },
  wet: { label: 'Rain', temp: '13°C', grip: 0.78, wear: 0.55, sky: '#7c858e', fog: '#8a929a', fogFar: 4500, sun: 0.3, hemi: 1.4, exposure: 0.9, rain: 1, weight: 0.2 },
  // harbour fog rolling in off the water: you see a few hundred metres, the road is damp
  fog: { label: 'Harbour fog', temp: '12°C', grip: 0.9, wear: 0.7, sky: '#b4bbbf', fog: '#bcc3c7', fogFar: 520, fogDensity: 0.008, sun: 0.35, hemi: 1.7, exposure: 1.0, rain: 0, weight: 0.12 }
};

/** 'random' or a key of CONDITIONS → that key */
export function pickConditions(choice = 'random', rand = Math.random) {
  if (CONDITIONS[choice]) return choice;
  const total = Object.values(CONDITIONS).reduce((t, c) => t + c.weight, 0);
  let r = rand() * total;
  for (const [k, c] of Object.entries(CONDITIONS)) if ((r -= c.weight) <= 0) return k;
  return 'fine';
}

export const TANK = 100; // %
export const FUEL_PER_LAP_GP = 16.5; // % per lap of the Grand Prix circuit at race pace
const GP_LENGTH = 3180;

/** fuel to start with: the race distance plus 15%, at most a full tank */
export const startFuel = (laps, trackLength) => Math.min(TANK, ((FUEL_PER_LAP_GP * trackLength) / GP_LENGTH) * laps * 1.15 + 4);

/** falling rain streaks around the camera */
export class Rain {
  constructor(scene, amount) {
    this.n = Math.round(5000 * amount);
    const pos = new Float32Array(this.n * 6);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.mesh = new THREE.LineSegments(this.geo, new THREE.LineBasicMaterial({ color: '#c9d4dd', transparent: true, opacity: 0.45, fog: false }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    scene.add(this.mesh);
    this.drops = new Float32Array(this.n * 3);
    for (let i = 0; i < this.n; i++) this.drops.set([(Math.random() - 0.5) * 70, Math.random() * 30, (Math.random() - 0.5) * 70], i * 3);
  }
  update(dt, cam) {
    const p = this.geo.attributes.position.array;
    const d = this.drops;
    for (let i = 0; i < this.n; i++) {
      let y = d[i * 3 + 1] - dt * 22;
      if (y < -2) y += 32;
      d[i * 3 + 1] = y;
      const x = cam.position.x + d[i * 3];
      const z = cam.position.z + d[i * 3 + 2];
      const yy = cam.position.y + y - 12;
      p.set([x, yy, z, x + 0.12, yy + 0.7, z + 0.05], i * 6);
    }
    this.geo.attributes.position.needsUpdate = true;
  }
}
