// NEON VELOCITY — Neon Harbor Circuit: one closed loop defined by control
// points, sampled into a dense centreline. The track builder turns this into
// road mesh, barriers, checkpoints and item spots; the race uses it for
// progress, laps and the AI racing line.
import * as THREE from 'three';

// Control points of the harbour loop, laid out clockwise from the start
// straight. Sector A (speed) runs the bottom, sector B (technical) the
// left hairpin, sector C (skyway) the elevated right sweep.
const CONTROL_POINTS = [
  [0, 0], [60, 0], [120, -6], [170, -30],          // start straight, kink right
  [196, -78], [190, -130],                          // right sweeper up
  [150, -168], [100, -178],                         // top right bend
  [40, -190], [-20, -186],                          // top straight
  [-80, -196], [-130, -170],                        // top left approach
  [-160, -120], [-150, -70],                        // hairpin left side
  [-110, -40], [-120, 10],                          // technical S-bends
  [-80, 40], [-30, 30],                             // S exit onto home straight
  [-60, 8],                                         // tightener before start
];

export class HarborTrack {
  constructor() {
    const pts = CONTROL_POINTS.map(([x, z]) => new THREE.Vector3(x, 0, z));
    this.curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.5);
    this.length = this.curve.getLength();
    this.sampleCount = 720;
    this.points = this.curve.getSpacedPoints(this.sampleCount); // sampleCount+1 pts, last == first
    this.tangents = [];
    this.normals = [];
    for (let i = 0; i < this.sampleCount; i++) {
      const t = this.curve.getTangentAt(i / this.sampleCount);
      this.tangents.push(t);
      // left normal in the XZ plane
      this.normals.push(new THREE.Vector3(-t.z, 0, t.x).normalize());
    }
    this.checkpointSpacing = this.length / 24;
  }

  // Position on the centreline at arc-length s (wrapped).
  pointAt(s, out = new THREE.Vector3()) {
    const u = ((s % this.length) + this.length) % this.length / this.length;
    return this.curve.getPointAt(u, out);
  }

  tangentAt(s, out = new THREE.Vector3()) {
    const u = ((s % this.length) + this.length) % this.length / this.length;
    return this.curve.getTangentAt(u, out);
  }

  // Signed lateral offset of a world position from the centreline near s.
  lateralOffset(s, pos) {
    const p = this.pointAt(s, TMP);
    const n = this.normalAt(s, TMP2);
    return (pos.x - p.x) * n.x + (pos.z - p.z) * n.z;
  }

  normalAt(s, out = new THREE.Vector3()) {
    const u = ((s % this.length) + this.length) % this.length / this.length;
    const i = Math.floor(u * this.sampleCount) % this.sampleCount;
    return out.copy(this.normals[i]);
  }

  // Nearest centreline sample index to a world position, searched around a
  // previous index so queries stay O(window) per frame.
  nearestIndex(pos, hintIndex, window = 40) {
    let best = hintIndex, bestD = Infinity;
    for (let d = -window; d <= window; d++) {
      const i = ((hintIndex + d) % this.sampleCount + this.sampleCount) % this.sampleCount;
      const p = this.points[i];
      const dx = p.x - pos.x, dz = p.z - pos.z;
      const dist = dx * dx + dz * dz;
      if (dist < bestD) { bestD = dist; best = i; }
    }
    return best;
  }
}

const TMP = new THREE.Vector3();
const TMP2 = new THREE.Vector3();