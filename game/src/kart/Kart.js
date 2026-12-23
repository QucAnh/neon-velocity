// NEON VELOCITY — the racer entity: physics state + mesh + race progress
// (lap, checkpoint, total distance) + items + fuel. One class drives both
// the player kart and the AI karts; only the control source differs.
import * as THREE from 'three';
import { KartPhysics } from './KartPhysics.js';
import { buildKart } from './KartFactory.js';
import { PHYSICS, TRACK, ITEMS, FUEL } from '../config.js';

// scratch vectors for the barrier collision math (no per-frame allocation)
const TMP_N = new THREE.Vector3();
const TMP_P = new THREE.Vector3();

export class Kart {
  constructor(config, track, scene) {
    this.config = config;
    this.track = track;
    this.physics = new KartPhysics();
    this.mesh = buildKart(config);
    scene.add(this.mesh.root);

    this.lap = 0;
    this.checkpoint = 0;       // next checkpoint index to cross
    this.progressS = 0;        // arc-length position on the track
    this.totalProgress = 0;    // laps * length + s (ranking key)
    this.trackIndex = 0;
    this.finished = false;
    this.finishTime = 0;

    this.item = null;          // 'boost' | null
    this.itemCooldown = 0;
    this.fuel = FUEL.startFill;

    this.steer = 0; this.throttle = 0; this.drift = false;
    this.boostQueued = false;
    this.speedFactor = config.speed ?? 1;
    this.gripFactor = config.grip ?? 1;
    this.respawnTimer = 0;
    this.lastHitBy = null;
  }

  placeAt(s, lateralOffset) {
    if (!this.track) {
      // Infinite Drive placement: raw world position, heading +Z
      this.physics.pos.x = s;
      this.physics.pos.z = lateralOffset;
      this.physics.heading = Math.PI / 2;
      this.lap = 0; this.checkpoint = 0;
      this.progressS = 0; this.totalProgress = 0;
      this.finished = false;
      this.syncMesh(0);
      return;
    }
    const p = this.track.pointAt(s, new THREE.Vector3());
    const n = this.track.normalAt(s, new THREE.Vector3());
    const t = this.track.tangentAt(s, new THREE.Vector3());
    this.physics.pos.x = p.x + n.x * lateralOffset;
    this.physics.pos.z = p.z + n.z * lateralOffset;
    this.physics.heading = Math.atan2(t.z, t.x);
    this.trackIndex = this.track.nearestIndex(this.physics.pos, 0, this.track.sampleCount);
    this.progressS = ((s % this.track.length) + this.track.length) % this.track.length;
    this.totalProgress = this.progressS; // signed, continuous race distance
    // next checkpoint boundary ahead of s; boundary 0 is the finish line
    const cpLen = this.track.length / TRACK.checkpoints;
    this.checkpoint = Math.ceil(this.progressS / cpLen) % TRACK.checkpoints;
    this.lap = 0;
    this.finished = false;
    this.syncMesh(0);
  }

  // Advance race progress from the physics position. Returns true when the
  // kart crossed the finish line this step (completed a lap).
  updateProgress(dt) {
    const P = this.physics;
    const idx = this.track.nearestIndex(P.pos, this.trackIndex, 24);
    const spacing = this.track.length / this.track.sampleCount;
    let ds = (idx - this.trackIndex) * spacing;
    // wrap handling
    if (ds > this.track.length / 2) ds -= this.track.length;
    if (ds < -this.track.length / 2) ds += this.track.length;
    this.trackIndex = idx;
    this.progressS = (this.progressS + ds + this.track.length) % this.track.length;

    // checkpoint validation prevents shortcuts: must cross them in order.
    // checkpoint = next checkpoint boundary index (0 = finish line at s=0).
    const cpCount = TRACK.checkpoints;
    const cpLen = this.track.length / cpCount;
    const target = (this.checkpoint * cpLen) % this.track.length;
    const prev = (((this.checkpoint - 1 + cpCount) % cpCount) * cpLen) % this.track.length;
    if (ds > 0 && this.crossedBetween(prev, target)) {
      if (this.checkpoint === 0) {
        this.lap++;
        if (this.lap >= TRACK.laps && !this.finished) this.finished = true;
      }
      this.checkpoint = (this.checkpoint + 1) % cpCount;
    }
    // signed continuous distance: driving backwards lowers it, never wraps
    this.totalProgress += ds;
    return this.finished;
  }

  crossedBetween(a, b) {
    // did progress pass from a toward b (forward)? Handles the s=0 wrap at
    // the start line: a segment crossing zero counts as forward motion.
    const s = this.progressS;
    if (a <= b) return s >= a && s < b;
    return s >= a || s < b; // wrapped past zero
  }

  step(dt, input) {
    const P = this.physics;
    if (this.itemCooldown > 0) this.itemCooldown -= dt;
    if (this.boostQueued) {
      if (this.item === 'boost' && !P.isBoosting) {
        P.applyBoost(PHYSICS.boostTime);
        this.item = null;
      }
      this.boostQueued = false;
    }
    P.step(dt, this.steer, this.throttle, this.drift, {
      speedFactor: this.speedFactor,
      gripFactor: this.gripFactor,
    });
    if (!this.track) return; // Infinite Drive manages its own road logic
    this.updateProgress(dt);

    // off-track detection and recovery; barriers block the karts hard
    const s = this.progressS;
    const off = this.track.lateralOffset(s, P.pos);
    const edge = TRACK.width / 2 + TRACK.shoulder;
    P.offTrack = Math.abs(off) > edge;
    if (P.offTrack) {
      // barrier collision: clamp back inside, kill outward motion, bounce
      const n = this.track.normalAt(s, TMP_N);
      const p = this.track.pointAt(s, TMP_P);
      const side = Math.sign(off);
      const limit = edge - 0.4; // sit just inside the barrier
      const over = Math.abs(off) - limit;
      P.pos.x -= n.x * side * over;
      P.pos.z -= n.z * side * over;
      // outward component of velocity: reflect a slice of it back inward
      const vx = Math.cos(P.heading) * P.speed - Math.sin(P.heading) * P.lateral;
      const vz = Math.sin(P.heading) * P.speed + Math.cos(P.heading) * P.lateral;
      const outward = vx * n.x * side + vz * n.z * side;
      if (outward > 0) {
        const bounce = outward * (1 + PHYSICS.wallBounce); // restitution: push back in
        // decompose world velocity, reflect outward part, recompose
        const nvx = vx - n.x * side * bounce;
        const nvz = vz - n.z * side * bounce;
        const c = Math.cos(P.heading), sn = Math.sin(P.heading);
        P.speed = c * nvx + sn * nvz;
        P.lateral = -sn * nvx + c * nvz;
        P.lateral *= 0.4;
      }
      this.hitWall = 0.25; // cooldown for FX
      P.speed *= 0.86; // scraping the barrier costs speed
      this.respawnTimer += dt;
      if (this.respawnTimer > PHYSICS.respawnDelay) this.respawn();
    } else {
      this.respawnTimer = 0;
    }
    if (this.hitWall > 0) this.hitWall -= dt;
  }

  respawn() {
    const P = this.physics;
    const s = this.progressS;
    const p = this.track.pointAt(s, new THREE.Vector3());
    const t = this.track.tangentAt(s, new THREE.Vector3());
    P.pos.x = p.x; P.pos.z = p.z;
    P.heading = Math.atan2(t.z, t.x);
    P.speed = Math.min(P.speed, 8);
    P.lateral = 0; P.drifting = false; P.spinTime = 0;
    this.respawnTimer = 0;
    this.syncMesh(0);
  }

  syncMesh(dt) {
    const P = this.physics;
    const m = this.mesh.root;
    m.position.set(P.pos.x, 0, P.pos.z);
    // heading 0 = +X; mesh forward is +Z, so yaw = -heading + PI/2
    m.rotation.y = -P.heading + Math.PI / 2;
    if (P.spinTime > 0) m.rotation.y += (PHYSICS.spinTime - P.spinTime) * 14;
    this.mesh.spinWheels(P.speed * dt * 2.4);
    this.mesh.steerWheels(P.drifting ? this.steer * 1.4 : this.steer);
    // flames flare only in the first moments of a boost so they never blanket
    // the frame; the boost itself reads through speed, FOV and HUD instead
    const freshBoost = P.boostTime > PHYSICS.boostTime - 0.35;
    this.mesh.setBoostVisual(P.isBoosting && freshBoost, performance.now() / 1000);
  }

  get position() { return this.physics.pos; }
  get speed() { return Math.abs(this.physics.speed); }
  get isPlayer() { return !!this.config.player; }
}