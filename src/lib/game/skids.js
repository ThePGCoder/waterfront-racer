// src/lib/game/skids.js  [codebase: waterfront-racer]
// Tyre marks: dark rubber strips laid behind the rear wheels whenever a car slides, locks up
// or spins its wheels. Kept in one instanced mesh as a ring buffer, so the oldest marks are
// replaced once it fills. Marks build up through the race and stay until the next restart.
import * as THREE from 'three';

const MAX = 10000;
const TYRE = 0.26; // mark width (m)

export class SkidMarks {
  constructor(scene) {
    const g = new THREE.PlaneGeometry(1, 1);
    g.rotateX(-Math.PI / 2);
    this.mat = new THREE.MeshBasicMaterial({
      color: '#141414',
      transparent: true,
      opacity: 0.64,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4
    });
    this.mesh = new THREE.InstancedMesh(g, this.mat, MAX);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.name = 'tyre marks';
    scene.add(this.mesh);
    this.next = 0;
    this.last = new Map(); // per car+wheel: last mark end
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3();
    this._up = new THREE.Vector3(0, 1, 0);
  }

  /**
   * Call every frame for each car. key: unique per car. sliding: whether it leaves rubber now.
   * x, z, h: car position and heading.
   */
  track(key, x, z, h, sliding, y = 0.035, stationary = false) {
    const fx = Math.sin(h);
    const fz = Math.cos(h);
    const rx = Math.cos(h);
    const rz = -Math.sin(h);
    for (const side of [-1, 1]) {
      const wx = x - fx * 1.3 + rx * side * 0.74;
      const wz = z - fz * 1.3 + rz * side * 0.74;
      const id = key + side;
      const prev = this.last.get(id);
      if (!sliding) {
        this.last.delete(id);
        continue;
      }
      if (prev) {
        const dx = wx - prev[0];
        const dz = wz - prev[1];
        const L = Math.hypot(dx, dz);
        if (L < 0.22) continue; // wait for a long enough strip
        if (L < 6) this._lay((wx + prev[0]) / 2, (wz + prev[1]) / 2, Math.atan2(dx, dz), L + 0.05, y);
      }
      // A stationary burnout leaves a short patch under each spinning tyre.
      // Only lay it once, rather than stacking thousands of identical strips.
      if (!prev && stationary) this._lay(wx, wz, h, 0.7, y);
      this.last.set(id, [wx, wz]);
    }
  }

  _lay(x, z, ang, len, y) {
    this._q.setFromAxisAngle(this._up, ang);
    this._m.compose(this._p.set(x, y, z), this._q, this._s.set(TYRE, 1, len));
    this.mesh.setMatrixAt(this.next, this._m);
    this.next = (this.next + 1) % MAX;
    this.mesh.count = Math.min(MAX, this.mesh.count + 1);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  clear() {
    this.mesh.count = 0;
    this.next = 0;
    this.last.clear();
  }
}
