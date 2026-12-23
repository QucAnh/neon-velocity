// NEON VELOCITY — AI opponents. Waypoint following with per-profile
// character: speedsters run hot straights and slide wide, drifters rotate
// early, heavies plod, aggressors hunt gaps, technicals hold the ideal line.
// Rubber-banding keeps the pack close without making AI invincible.
import * as THREE from 'three';
import { TRACK, AI } from '../config.js';

const PROFILES = {
  speedster: { cornerSkill: 0.82, aggression: 0.3, driftUse: 0.2 },
  drifter:   { cornerSkill: 1.12, aggression: 0.2, driftUse: 0.9 },
  heavy:     { cornerSkill: 0.95, aggression: 0.1, driftUse: 0.1 },
  aggressor: { cornerSkill: 0.95, aggression: 0.9, driftUse: 0.5 },
  technical: { cornerSkill: 1.05, aggression: 0.35, driftUse: 0.6 },
};

export class OpponentAI {
  constructor(kart, track, karts) {
    this.kart = kart;
    this.track = track;
    this.karts = karts;
    const profile = PROFILES[kart.config.id] ?? PROFILES.technical;
    this.profile = profile;
    this.laneOffset = (Math.random() - 0.5) * 5; // personal racing line offset
    this.itemTimer = 0;
    this.wander = Math.random() * 100;
  }

  // Fill kart.steer/throttle/drift/boostQueued from the world state.
  think(dt, playerProgress, raceStarted) {
    const kart = this.kart;
    const P = kart.physics;
    if (!raceStarted || kart.finished) {
      kart.steer = 0; kart.throttle = 0; kart.drift = false;
      return;
    }

    // rubber band: trailing karts get a small push, leaders a small brake
    const gap = playerProgress - kart.totalProgress;
    const band = THREE.MathUtils.clamp(gap * AI.rubberBand * 0.02, -0.05, 0.07);

    // look ahead along the centreline
    const speed01 = Math.min(1, kart.speed / 30);
    const tier = speed01 < 0.33 ? 0 : speed01 < 0.7 ? 1 : 2;
    const aheadS = kart.progressS + AI.lookAhead[tier];
    const target = this.track.pointAt(aheadS, new THREE.Vector3());
    const nm = this.track.normalAt(aheadS, new THREE.Vector3());

    // corner severity from upcoming curvature
    const curveNow = this.trackCurveAt(kart.progressS + 6);
    const curveAhead = this.trackCurveAt(kart.progressS + 18);
    const worst = Math.max(Math.abs(curveNow), Math.abs(curveAhead));

    // steering: aim at the target point with the personal lane offset
    const dx = target.x + nm.x * this.laneOffset - P.pos.x;
    const dz = target.z + nm.z * this.laneOffset - P.pos.z;
    const targetHeading = Math.atan2(dz, dx);
    let err = wrapAngle(targetHeading - P.heading);
    // aggressors glance at nearby karts to pick a side
    err += this.overtakeNudge() * this.profile.aggression;
    kart.steer = THREE.MathUtils.clamp(err * 2.4, -1, 1);

    // throttle: lift for corners scaled by corner skill
    let throttle = 1;
    const cornerLimit = 0.55 + this.profile.cornerSkill * 0.45;
    if (worst > 0.16 && kart.speed > 20 * cornerLimit) throttle = -0.25;
    else if (worst > 0.08 && kart.speed > 26 * cornerLimit) throttle = 0.2;
    throttle = THREE.MathUtils.clamp(throttle + band * 4, -1, 1);
    kart.throttle = throttle;

    // drift through sustained corners when the profile likes it
    kart.drift = worst > 0.14 && kart.speed > 14 && Math.random() < this.profile.driftUse + 0.3;

    // items: fire boost after a short human-like delay
    if (kart.item === 'boost') {
      this.itemTimer += dt;
      const [lo, hi] = AI.itemUseDelay;
      if (this.itemTimer > lo + (hi - lo) * Math.random() * 0.1 && worst < 0.2) {
        kart.boostQueued = true;
        this.itemTimer = 0;
      }
    }
    this.wander += dt;
    this.laneOffset += Math.sin(this.wander * 0.7) * dt * 1.2;
    this.laneOffset = THREE.MathUtils.clamp(this.laneOffset, -4.5, 4.5);
  }

  // Signed curvature of the centreline at arc-length s (positive = left turn).
  trackCurveAt(s) {
    const t1 = this.track.tangentAt(s - 4, new THREE.Vector3());
    const t2 = this.track.tangentAt(s + 4, new THREE.Vector3());
    const cross = t1.x * t2.z - t1.z * t2.x;
    const dot = t1.x * t2.x + t1.z * t2.z;
    return Math.atan2(cross, dot) / 8;
  }

  overtakeNudge() {
    const kart = this.kart;
    let nudge = 0;
    for (const other of this.karts) {
      if (other === kart) continue;
      const dx = other.position.x - kart.position.x;
      const dz = other.position.z - kart.position.z;
      const distSq = dx * dx + dz * dz;
      if (distSq > 36) continue;
      // kart ahead within ~6m: steer around it
      const forward = dx * Math.cos(kart.physics.heading) + dz * Math.sin(kart.physics.heading);
      if (forward > 0 && forward < 6) {
        const side = dx * -Math.sin(kart.physics.heading) + dz * Math.cos(kart.physics.heading);
        nudge += side > 0 ? -0.35 : 0.35;
      }
    }
    return THREE.MathUtils.clamp(nudge, -0.5, 0.5);
  }
}

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}