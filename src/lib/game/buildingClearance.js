import { TRACK_WIDTH as W } from './track.js';

/** Shared road-clearance logic for traced and detailed scenery. */
export function makeBuildingClearance(T) {
  // push footprints back so they sit behind the barriers and footpath
  const keepClear = (pts, radius = 0) => {
    const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length;
    const cz = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    return pts.map(([x, z]) => {
      for (let it = 0; it < 4; it++) {
        const i = T.nearestGlobal(x, z);
        const need = W / 2 + 3 + radius;
        const lat = T.lateral(x, z, i);
        if (Math.abs(lat) >= need) break;
        const side = Math.sign(T.lateral(cx, cz, i)) || 1; // stay on the building's own side
        const n = T.normals[i];
        const mv = side * need - lat;
        x += n.x * mv;
        z += n.z * mv;
      }
      return [x, z];
    });
  };
  // after nudging, a footprint the circuit still runs through is dropped (returns null)
  // Buildings stay on their photo footprint. Where a footprint overlaps the circuit, the
  // overlapping part is cut off (clipped along the road edge) rather than the building being
  // slid somewhere it never stood; if most of it would go, it is left out.
  const need = W / 2 + 2.5;
  const polyArea = (p) => Math.abs(p.reduce((a, [x, z], i) => a + x * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * z, 0) / 2);
  const clipHalf = (poly, px, pz, nx, nz, keepSide) => {
    // keep points with keepSide * ((p - P)·n) >= need
    const f = ([x, z]) => keepSide * ((x - px) * nx + (z - pz) * nz) - need;
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const fa = f(a);
      const fb = f(b);
      if (fa >= 0) out.push(a);
      if (fa >= 0 !== fb >= 0) {
        const t = fa / (fa - fb);
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
    return out;
  };
  const clearOrNull = (pts, radius = 0) => {
    if (radius) {
      // round/octagonal buildings stay centred on their footprint; the radius shrinks to
      // the road edge if needed (the traced outline includes forecourts and roof overhang)
      const [[x, z]] = pts;
      const r = Math.min(radius, T.distTo(x, z) - need);
      return r >= radius * 0.7 ? [[x, z, r]] : null;
    }
    const a0 = polyArea(pts);
    let poly = pts;
    for (let it = 0; it < 8; it++) {
      // the worst point of the outline (edges sampled every metre)
      let worst = null;
      for (let k = 0; k < poly.length; k++) {
        const [ax, az] = poly[k];
        const [bx, bz] = poly[(k + 1) % poly.length];
        const L = Math.hypot(bx - ax, bz - az) || 1;
        for (let d = 0; d <= L; d += 1) {
          const x = ax + ((bx - ax) * d) / L;
          const z = az + ((bz - az) * d) / L;
          const dd = T.distTo(x, z);
          if (dd < need - 0.05 && (!worst || dd < worst.d)) worst = { d: dd, x, z };
        }
      }
      if (!worst) break;
      const i = T.nearestGlobal(worst.x, worst.z);
      const p = T.samples[i];
      const n = T.normals[i];
      const cx = poly.reduce((a, q) => a + q[0], 0) / poly.length;
      const cz = poly.reduce((a, q) => a + q[1], 0) / poly.length;
      const side = Math.sign((cx - p.x) * n.x + (cz - p.z) * n.z) || 1;
      poly = clipHalf(poly, p.x, p.z, n.x, n.z, side);
      if (poly.length < 3) return null;
    }
    return polyArea(poly) >= 0.35 * a0 ? poly : null;
  };
  clearOrNull.nudge = keepClear;
  return clearOrNull;
}
