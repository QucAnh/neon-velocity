// NEON VELOCITY — Infinite Drive: a seeded, endless coast road assembled
// from reusable segments (straight, curve, S-bend, hill) with fuel cans,
// boost crystals and traffic. Segments ahead of the player are generated,
// segments behind are removed; nothing accumulates.
import * as THREE from 'three';
import { makeRng, rngRange } from '../core/Rng.js';
import { DRIVE, FUEL } from '../config.js';

const SEG_LEN = DRIVE.segmentLength;

export class InfiniteRoad {
  constructor(scene, seed = 20261223) {
    this.scene = scene;
    this.seed = seed;
    this.rng = makeRng(seed);
    this.group = new THREE.Group();
    this.group.name = 'infinite-road';
    scene.add(this.group);
    this.segments = [];      // { mesh, items[], z0, z1, curve }
    this.playerZ = 0;
    this.generatedUntil = 0; // world z covered
    this.distance = 0;
    this.fuelNext = 140;
    this.crystalNext = 300;
    this.traffic = [];
    this._difficulty = 0;
    this.reset();
  }

  reset() {
    for (const seg of this.segments) this.group.remove(seg.mesh);
    this.segments.length = 0;
    this.traffic.length = 0;
    this.playerZ = 0;
    this.distance = 0;
    this.generatedUntil = -SEG_LEN * 2;
    this.fuelNext = rngRange(this.rng, ...DRIVE.fuelCanSpacing) * 0.6;
    this.crystalNext = rngRange(this.rng, ...DRIVE.boostCrystalSpacing);
    this._difficulty = 0;
    this.ensureAhead(0);
  }

  // Generate segments until the road covers playerZ + lookahead.
  ensureAhead(playerZ) {
    this.playerZ = playerZ;
    while (this.generatedUntil < playerZ + SEG_LEN * DRIVE.activeSegments) {
      this.addSegment(this.generatedUntil);
    }
    // drop segments far behind
    const cutoff = playerZ - SEG_LEN * 2;
    while (this.segments.length && this.segments[0].z1 < cutoff) {
      const seg = this.segments.shift();
      this.group.remove(seg.mesh);
      disposeGroup(seg.mesh);
    }
  }

  addSegment(z0) {
    const d = this.difficulty;
    const r = this.rng;
    // segment character ramps with distance: early straights, later curves
    const curveChance = Math.min(0.75, 0.25 + d * 0.5);
    const type = r() < curveChance ? (r() < 0.5 ? 'curve' : 's-bend') : 'straight';
    const amp = type === 'straight' ? 0 : rngRange(r, 6, 14 + d * 10);
    const dir = r() < 0.5 ? 1 : -1;
    const seg = buildSegmentMesh(this, z0, type, amp * dir);
    this.group.add(seg.mesh);
    this.segments.push(seg);
    this.generatedUntil = z0 + SEG_LEN;

    // pickups along the segment
    this.maybeSpawnPickups(seg, z0);
    this.maybeSpawnTraffic(seg, z0);
    this.difficulty += DRIVE.difficultyPerKm * (SEG_LEN / 1000);
  }

  // Difficulty readout for tests.
  get difficulty() { return this._difficulty; }
  set difficulty(v) { this._difficulty = v; }
  maybeSpawnPickups(seg, z0) {
    const r = this.rng;
    if (this.distance + (z0 - this.playerZ) > this.fuelNext) {
      spawnPickup(seg, 'fuel', z0 + SEG_LEN * 0.5, rngRange(r, -4, 4));
      this.fuelNext = this.distance + (z0 - this.playerZ) + rngRange(r, ...DRIVE.fuelCanSpacing) * (1 - Math.min(0.4, this.difficulty * 0.05));
    }
    if (this.distance + (z0 - this.playerZ) > this.crystalNext) {
      spawnPickup(seg, 'crystal', z0 + SEG_LEN * 0.4, rngRange(r, -4, 4));
      this.crystalNext = this.distance + (z0 - this.playerZ) + rngRange(r, ...DRIVE.boostCrystalSpacing);
    }
  }

  maybeSpawnTraffic(seg, z0) {
    const r = this.rng;
    const chance = Math.min(0.8, 0.3 + this.difficulty * 0.08);
    if (r() < chance && this.traffic.length < DRIVE.trafficMax) {
      const lane = rngRange(r, -4.5, 4.5);
      const speed = rngRange(r, 12, 20);
      const mesh = buildTrafficCar(r);
      mesh.position.set(lane, 0, z0 + SEG_LEN * r());
      this.group.add(mesh);
      this.traffic.push({ mesh, lane, speed, z: mesh.position.z });
    }
  }

  // Road centre x at a given z (segments are joined end to end along +Z).
  centerX(z) {
    for (const seg of this.segments) {
      if (z >= seg.z0 && z < seg.z1) {
        const t = (z - seg.z0) / SEG_LEN;
        return seg.xAt(t);
      }
    }
    return 0;
  }

  update(dt, playerX, playerZ, onFuelPickup, onCrystalPickup, onTrafficHit) {
    this.ensureAhead(playerZ);
    this.distance = Math.max(this.distance, playerZ);

    // move traffic
    for (const t of this.traffic) {
      t.z += t.speed * dt;
      t.mesh.position.z = t.z;
      t.mesh.position.x = this.centerX(t.z) + t.lane;
      t.mesh.rotation.y = 0; // facing away from player (same direction, +Z)
    }
    // recycle traffic far behind/ahead
    this.traffic = this.traffic.filter((t) => {
      if (t.z < playerZ - 40 || t.z > playerZ + SEG_LEN * DRIVE.activeSegments) {
        this.group.remove(t.mesh);
        disposeGroup(t.mesh);
        return false;
      }
      return true;
    });

    // pickup collision + animation
    for (const seg of this.segments) {
      for (const p of seg.pickups) {
        if (p.taken) continue;
        p.spin += dt * 2.4;
        p.mesh.rotation.y = p.spin;
        p.mesh.position.y = 1.0 + Math.sin(p.spin * 1.6) * 0.15;
        const px = this.centerX(p.mesh.position.z) + p.lane;
        p.mesh.position.x = px;
        const dx = px - playerX;
        const dz = p.mesh.position.z - playerZ;
        if (dx * dx + dz * dz < 6.5) {
          p.taken = true;
          p.mesh.visible = false;
          if (p.kind === 'fuel') onFuelPickup(FUEL.canister);
          else onCrystalPickup();
        }
      }
    }

    // traffic collision
    for (const t of this.traffic) {
      const tx = this.centerX(t.z) + t.lane;
      const dx = tx - playerX;
      const dz = t.z - playerZ;
      if (dx * dx + dz * dz < 12) onTrafficHit(t);
    }
  }
}

function spawnPickup(seg, kind, z, lane) {
  const geo = kind === 'fuel'
    ? new THREE.CylinderGeometry(0.5, 0.5, 1.2, 8)
    : new THREE.OctahedronGeometry(0.75);
  const mat = kind === 'fuel'
    ? new THREE.MeshLambertMaterial({ color: 0xff8c1a })
    : new THREE.MeshBasicMaterial({ color: 0x22e6ff });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, 1.0, z);
  mesh.name = `road-pickup:${kind}`;
  seg.mesh.add(mesh);
  seg.pickups.push({ kind, mesh, lane, taken: false, spin: Math.random() * 6 });
}

function buildSegmentMesh(road, z0, type, amp) {
  // A segment is a ribbon of quads following a centreline x(z) with a
  // smooth curve; straight segments are flat ribbons. Vertices are placed
  // in world space: x = centreline, z = along the road.
  const STEPS = 8;
  const positions = [];
  const indices = [];
  const halfW = 7;
  const xAt = (t) => {
    // both shapes start and end on the centreline so segments join cleanly
    if (type === 'curve') return amp * Math.sin(t * Math.PI);
    if (type === 's-bend') return amp * Math.sin(t * Math.PI * 2);
    return 0;
  };
  for (let i = 0; i <= STEPS; i++) {
    const t = i / STEPS;
    const z = z0 + t * SEG_LEN;
    const x = xAt(t);
    positions.push(x - halfW, 0, z, x + halfW, 0, z);
    if (i < STEPS) {
      const a = i * 2;
      // counter-clockwise from above: the top is a front face, lit by the +Y
      // normals below
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  const normals = new Float32Array(positions.length);
  for (let i = 1; i < normals.length; i += 3) normals[i] = 1;
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  const mat = new THREE.MeshLambertMaterial({ color: 0x5a6688 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = `road-seg:${type}`;

  // edge lines
  for (const side of [-1, 1]) {
    const lineGeo = new THREE.BufferGeometry();
    const lp = [];
    const li = [];
    for (let i = 0; i <= STEPS; i++) {
      const t = i / STEPS;
      const z = z0 + t * SEG_LEN;
      const x = xAt(t) + side * (halfW - 0.4);
      lp.push(x, 0.05, z);
      if (i < STEPS) {
        const a = i;
        li.push(a, a + 1);
      }
    }
    lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
    lineGeo.setIndex(li);
    const line = new THREE.LineSegments(lineGeo, new THREE.LineBasicMaterial({
      color: side < 0 ? 0x22e6ff : 0xff2fd6,
    }));
    mesh.add(line);
  }

  // dashed centre line: short bright strips along the centreline
  const dashMat = new THREE.MeshBasicMaterial({ color: 0xdfe8ff });
  const DASHES = 4;
  const dashLen = SEG_LEN / (DASHES * 2);
  for (let i = 0; i < DASHES; i++) {
    const t0 = (i * 2) / (DASHES * 2);
    const t1 = t0 + dashLen / SEG_LEN;
    const p = [];
    for (const [t, side] of [[t0, -0.28], [t0, 0.28], [t1, -0.28], [t1, 0.28]]) {
      p.push(xAt(t) + side, 0.03, z0 + t * SEG_LEN);
    }
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    dg.setIndex([0, 2, 1, 1, 2, 3]);
    const nm = new Float32Array(12);
    for (let k = 1; k < 12; k += 3) nm[k] = 1;
    dg.setAttribute('normal', new THREE.BufferAttribute(nm, 3));
    mesh.add(new THREE.Mesh(dg, dashMat));
  }

  return { mesh, z0, z1: z0 + SEG_LEN, xAt, pickups: [] };
}

const trafficGeoCache = { body: null, roof: null };
function buildTrafficCar(rng) {
  const g = new THREE.Group();
  const colors = [0x8899bb, 0x667799, 0x99aacc, 0x556688];
  const bodyMat = new THREE.MeshLambertMaterial({ color: colors[Math.floor(rng() * colors.length)] });
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.8, 3.6), bodyMat);
  body.position.y = 0.6;
  g.add(body);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.6, 1.6), new THREE.MeshLambertMaterial({ color: 0x223055 }));
  roof.position.set(0, 1.2, -0.2);
  g.add(roof);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.16, 0.1), new THREE.MeshBasicMaterial({ color: 0xff3355 }));
  tail.position.set(0, 0.8, -1.82);
  g.add(tail);
  g.name = 'traffic';
  return g;
}

function disposeGroup(root) {
  root.traverse((o) => {
    if (o.isMesh || o.isLine) {
      o.geometry?.dispose();
      if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
      else o.material?.dispose();
    }
  });
}