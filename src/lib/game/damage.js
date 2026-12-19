// src/lib/game/damage.js  [codebase: waterfront-racer]
// Crash damage: impacts dent the body panels (vertices pushed in around the contact,
// paint scuffed dark), throw sparks, and add to a 0..1 damage level. Past ~0.45 the
// engine bay smokes; past ~0.8 it catches fire. Damage also costs power (see car.js).
import * as THREE from 'three';

const MAX_DENT = 0.22; // metres a panel can be pushed in, in total

/** Make a car's paint panels deformable (per-car copy of the geometry + scuff colours). */
export function makeDeformable(car) {
  car.userData.damage = 0;
  car.userData.panels = [];
  car.traverse((m) => {
    if (!m.isMesh || !m.userData.paint) return;
    m.geometry = m.geometry.clone(); // per-car copy (the template is shared)
    const P = m.geometry.attributes.position;
    car.userData.panels.push({ mesh: m, rest: Float32Array.from(P.array) });
  });
  const b = new THREE.Box3().setFromObject(car);
  car.userData.halfL = (b.max.z - b.min.z) / 2;
}

/** Restore a car to showroom condition. */
export function repair(car) {
  car.userData.damage = 0;
  for (const { mesh, rest } of car.userData.panels ?? []) {
    mesh.geometry.attributes.position.array.set(rest);
    mesh.geometry.attributes.position.needsUpdate = true;
    mesh.geometry.attributes.color.array.fill(1);
    mesh.geometry.attributes.color.needsUpdate = true;
  }
}

const _p = new THREE.Vector3();
const _d = new THREE.Vector3();
const _q = new THREE.Quaternion();

export class DamageFX {
  constructor(scene) {
    this.scene = scene;
    this.smoke = new ParticlePool(scene, 700, THREE.NormalBlending);
    this.fire = new ParticlePool(scene, 700, THREE.AdditiveBlending);
    this.tyreSmoke = new ParticlePool(scene, 400, THREE.NormalBlending);
    this.tyreCarry = 0;
    this.cool = new Map(); // car → seconds until it can be dented again
  }

  /**
   * Sparks at `point`: a burst thrown back along -`inward` (unit, world), scaled by `speed` m/s.
   * `slide` (m/s) adds sparks streaming along `along` (unit) for metal scraping on metal.
   */
  sparks(point, inward, speed, slide = 0, along = null) {
    const n = Math.min(90, Math.floor(speed * 2.5 + slide * 1.6));
    const _v = new THREE.Vector3();
    for (let k = 0; k < n; k++) {
      const s = 3 + Math.random() * (speed * 0.35 + slide * 0.3);
      _v.set(-inward.x + (Math.random() - 0.5) * 1.6, 0.3 + Math.random() * 1.3, -inward.z + (Math.random() - 0.5) * 1.6);
      if (along && slide > 0) _v.addScaledVector(along, (Math.random() * 0.8 + 0.4) * Math.min(2, slide / 8));
      _v.normalize().multiplyScalar(s);
      const hot = Math.random() < 0.45;
      this.fire.emit(
        point.x + (Math.random() - 0.5) * 0.3,
        0.25 + Math.random() * 0.55,
        point.z + (Math.random() - 0.5) * 0.3,
        _v.clone(),
        hot ? 0.15 : 0.22,
        0.18 + Math.random() * 0.4,
        hot ? 0xfff4d6 : Math.random() < 0.5 ? 0xffc04a : 0xff8a2a,
        0.95,
        9.8
      );
    }
  }

  /**
   * An impact on `car` at world point `point`, pushing the body in along `inward` (world, unit),
   * closing speed `speed` m/s.
   */
  hit(car, point, inward, speed) {
    if (speed < 2.5 || !car.userData.panels) return;
    const ud = car.userData;
    this.sparks(point, inward, speed);
    // scraping along a wall throws sparks every frame but only counts as one impact
    if ((this.cool.get(car) ?? 0) > 0) return;
    this.cool.set(car, 0.4);
    if (speed < 4) return;
    // the dents below are as deep as before; the damage that costs power builds slower:
    // a 10 m/s knock adds ~1%, 20 m/s ~6%, a 30 m/s hit ~17%, a 40 m/s smash ~33%
    if (speed >= 6) ud.damage = Math.min(1, ud.damage + (speed - 5) ** 2 * 0.00028);
    // dent: work in the car's local frame
    car.updateMatrixWorld();
    const inv = new THREE.Matrix4().copy(car.matrixWorld).invert();
    const lp = _p.copy(point).applyMatrix4(inv);
    car.getWorldQuaternion(_q);
    const ld = _d.copy(inward).applyQuaternion(_q.invert()).normalize();
    const R = 0.55 + Math.min(0.6, speed * 0.025);
    const depth = Math.min(0.12, speed * 0.006);
    for (const { mesh, rest } of ud.panels) {
      const P = mesh.geometry.attributes.position;
      const C = mesh.geometry.attributes.color;
      const a = P.array;
      let touched = false;
      for (let i = 0; i < P.count; i++) {
        const dx = a[i * 3] - lp.x;
        const dy = a[i * 3 + 1] - lp.y;
        const dz = a[i * 3 + 2] - lp.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > R * R) continue;
        const f = 1 - Math.sqrt(d2) / R;
        const k = depth * f * f * (0.7 + 0.6 * Math.sin(i * 12.9898) ** 2); // crumpled, not smooth
        let nx = a[i * 3] + ld.x * k;
        let ny = a[i * 3 + 1] + ld.y * k * 0.3;
        let nz = a[i * 3 + 2] + ld.z * k;
        // limit total deformation from the original shape
        const ox = nx - rest[i * 3];
        const oy = ny - rest[i * 3 + 1];
        const oz = nz - rest[i * 3 + 2];
        const o = Math.hypot(ox, oy, oz);
        if (o > MAX_DENT) {
          nx = rest[i * 3] + (ox / o) * MAX_DENT;
          ny = rest[i * 3 + 1] + (oy / o) * MAX_DENT;
          nz = rest[i * 3 + 2] + (oz / o) * MAX_DENT;
        }
        a[i * 3] = nx;
        a[i * 3 + 1] = ny;
        a[i * 3 + 2] = nz;
        // scuffs: paint scraped back to grey primer / black
        const s = Math.max(0.35, C.array[i * 3] - f * Math.min(0.5, speed * 0.03));
        C.array[i * 3] = C.array[i * 3 + 1] = C.array[i * 3 + 2] = s;
        touched = true;
      }
      if (touched) {
        P.needsUpdate = true;
        C.needsUpdate = true;
      }
    }
  }

  /** Pale rubber smoke from the contact patches, independent of engine damage. */
  tyreDust(dt, car, rain = 0) {
    const strength = THREE.MathUtils.clamp(Math.max((car.slip - 1.7) / 7, car.wheelspin / 18), 0, 1);
    const amount = strength * (1 - rain * 0.8);
    this.tyreCarry += amount * 68 * dt;
    const fx = Math.sin(car.h), fz = Math.cos(car.h);
    while (this.tyreCarry >= 1) {
      this.tyreCarry--;
      const side = Math.random() < 0.5 ? -1 : 1;
      const x = car.x - 1.28 * fx + side * 0.74 * fz;
      const z = car.z - 1.28 * fz - side * 0.74 * fx;
      _d.set(car.vx * 0.13 - fx * 0.9 + (Math.random() - 0.5) * 1.3,
        0.5 + Math.random() * 0.7, car.vz * 0.13 - fz * 0.9 + (Math.random() - 0.5) * 1.3);
      this.tyreSmoke.emit(x, 0.16 + Math.random() * 0.12, z, _d, 0.48 + Math.random() * 0.18,
        1.6 + Math.random() * 1.3, 0xd3d2cf, 0.3 + amount * 0.16, -0.12, 3.5);
    }
  }

  clearTyreSmoke() {
    this.tyreCarry = 0;
    this.tyreSmoke.alpha.fill(0);
    this.tyreSmoke.geo.attributes.alpha.needsUpdate = true;
  }

  /** Smoke and fire from damaged cars; advance particles. */
  update(dt, cars) {
    for (const [car, t] of this.cool) this.cool.set(car, t - dt);
    for (const car of cars) {
      const dmg = car.userData.damage ?? 0;
      if (dmg < 0.35) continue;
      // engine bay: front of the car, just above the bonnet
      const hl = car.userData.halfL ?? 2.2;
      _p.set((Math.random() - 0.5) * 0.8, 0.95, hl - 0.9 + (Math.random() - 0.5) * 0.6).applyMatrix4(car.matrixWorld);
      const smokeRate = (dmg - 0.4) * 60;
      if (Math.random() < smokeRate * dt) {
        const g = dmg > 0.8 ? 0x2b2b2b : 0x9a9a96;
        this.smoke.emit(_p.x, _p.y, _p.z, new THREE.Vector3((Math.random() - 0.5) * 0.8, 1.6 + Math.random(), (Math.random() - 0.5) * 0.8), 0.6, 1.8 + Math.random() * 1.6, g, 0.55, -0.4, 2.2);
      }
      if (dmg > 0.8) {
        const fireRate = 90 * (dmg - 0.7);
        for (let k = 0; k < 3; k++)
          if (Math.random() < fireRate * dt) {
            const c = Math.random() < 0.5 ? 0xff7a1a : 0xffc23a;
            this.fire.emit(_p.x + (Math.random() - 0.5) * 0.5, _p.y - 0.1, _p.z + (Math.random() - 0.5) * 0.5, new THREE.Vector3((Math.random() - 0.5) * 0.6, 2 + Math.random() * 1.5, (Math.random() - 0.5) * 0.6), 0.38, 0.3 + Math.random() * 0.35, c, 0.85, -1.5, -0.5);
          }
      }
    }
    this.smoke.update(dt);
    this.tyreSmoke.update(dt);
    this.fire.update(dt);
  }

  setViewport(height, fov) {
    const s = height / (2 * Math.tan(THREE.MathUtils.degToRad(fov) / 2));
    this.smoke.mat.uniforms.uScale.value = s;
    this.tyreSmoke.mat.uniforms.uScale.value = s;
    this.fire.mat.uniforms.uScale.value = s;
  }

  dispose() {
    this.smoke.dispose();
    this.tyreSmoke.dispose();
    this.fire.dispose();
  }
}

/** Soft round point sprites with per-particle size, colour and fade. */
class ParticlePool {
  constructor(scene, n, blending) {
    this.scene = scene;
    this.n = n;
    this.next = 0;
    this.pos = new Float32Array(n * 3);
    this.col = new Float32Array(n * 3);
    this.size = new Float32Array(n);
    this.alpha = new Float32Array(n);
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.age = new Float32Array(n);
    this.a0 = new Float32Array(n);
    this.grav = new Float32Array(n);
    this.grow = new Float32Array(n);
    this.s0 = new Float32Array(n);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo = g;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 600 } },
      vertexShader: `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        attribute float size; attribute float alpha; attribute vec3 color;
        varying float vA; varying vec3 vC;
        uniform float uScale;
        void main() {
          vA = alpha; vC = color;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = size * uScale / max(0.5, -mv.z);
          gl_Position = projectionMatrix * mv;
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: `
        #include <logdepthbuf_pars_fragment>
        varying float vA; varying vec3 vC;
        void main() {
          #include <logdepthbuf_fragment>
          vec2 d = gl_PointCoord - 0.5;
          float r = length(d) * 2.0;
          float a = vA * (1.0 - smoothstep(0.2, 1.0, r));
          if (a < 0.01) discard;
          gl_FragColor = vec4(vC, a);
        }`,
      transparent: true,
      depthWrite: false,
      blending
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);
  }

  emit(x, y, z, v, size, life, color, alpha, gravity, grow = 0) {
    const i = this.next;
    this.next = (this.next + 1) % this.n;
    this.pos.set([x, y, z], i * 3);
    this.vel.set([v.x, v.y, v.z], i * 3);
    const c = new THREE.Color(color);
    this.col.set([c.r, c.g, c.b], i * 3);
    this.s0[i] = size;
    this.size[i] = size;
    this.life[i] = life;
    this.age[i] = 0;
    this.a0[i] = alpha;
    this.alpha[i] = alpha;
    this.grav[i] = gravity;
    this.grow[i] = grow;
  }

  update(dt) {
    for (let i = 0; i < this.n; i++) {
      if (this.alpha[i] <= 0) continue;
      this.age[i] += dt;
      const t = this.age[i] / this.life[i];
      if (t >= 1) {
        this.alpha[i] = 0;
        continue;
      }
      this.vel[i * 3 + 1] -= this.grav[i] * dt;
      const drag = Math.exp(-dt * 1.2);
      this.vel[i * 3] *= drag;
      this.vel[i * 3 + 2] *= drag;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] = Math.max(0.05, this.pos[i * 3 + 1] + this.vel[i * 3 + 1] * dt);
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.size[i] = this.s0[i] * (1 + this.grow[i] * t);
      this.alpha[i] = this.a0[i] * (1 - t) * Math.min(1, t * 8 + 0.3);
    }
    for (const k of ['position', 'size', 'alpha', 'color']) this.geo.attributes[k].needsUpdate = true;
  }

  dispose() {
    this.scene?.remove(this.points);
    this.geo.dispose();
    this.mat.dispose();
  }
}
