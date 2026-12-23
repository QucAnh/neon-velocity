// NEON VELOCITY — kart physics: arcade bicycle-ish model on a fixed step.
// Forward speed, yaw, and a damped lateral velocity give drift with intent:
// holding drift loosens lateral damping and multiplies yaw, so the kart
// rotates into the corner and slides; releasing restores grip.
import { PHYSICS } from '../config.js';

export class KartPhysics {
  constructor() {
    this.pos = { x: 0, z: 0 };
    this.heading = 0;          // radians, 0 = +X
    this.speed = 0;            // signed forward speed
    this.lateral = 0;          // sideways velocity component
    this.yawRate = 0;
    this.drifting = false;
    this.driftCharge = 0;      // 0..1 mini-turbo charge
    this.boostTime = 0;        // s of boost remaining
    this.spinTime = 0;         // s of spin-out remaining
    this.offTrack = false;
    this.stunTime = 0;
  }

  reset(x, z, heading) {
    this.pos.x = x; this.pos.z = z;
    this.heading = heading;
    this.speed = 0; this.lateral = 0; this.yawRate = 0;
    this.drifting = false; this.driftCharge = 0; this.boostTime = 0;
    this.spinTime = 0; this.offTrack = false; this.stunTime = 0;
  }

  // steer in [-1,1], throttle in [-1,1] (negative = brake/reverse),
  // drift bool, wantBoost one-shot flag handled by caller.
  step(dt, steer, throttle, drift, opts = {}) {
    const P = PHYSICS;
    const speedFactor = opts.speedFactor ?? 1;
    const gripFactor = opts.gripFactor ?? 1;

    if (this.spinTime > 0) {
      this.spinTime -= dt;
      this.heading += 9 * dt * Math.sign(this.speed || 1);
      this.speed *= Math.pow(0.25, dt);
      this.lateral *= Math.pow(0.2, dt);
      this.integrate(dt);
      return;
    }
    if (this.stunTime > 0) { this.stunTime -= dt; this.speed *= Math.pow(0.4, dt); this.integrate(dt); return; }

    // drifting state
    const wantDrift = drift && Math.abs(this.speed) > P.driftMinSpeed && this.spinTime <= 0;
    this.drifting = wantDrift;

    // yaw: speed-sensitive steering, extra rotation while drifting
    const steerAuthority = Math.min(1, Math.abs(this.speed) / 10);
    let yaw = steer * P.steerRate * steerAuthority * speedFactor;
    if (this.drifting) {
      yaw *= P.driftYawBonus;
      this.driftCharge = Math.min(1, this.driftCharge + dt / P.driftChargeTime);
    } else if (this.driftCharge >= 1) {
      // charge released as a mini-turbo when drift ends cleanly
      this.boostTime = Math.max(this.boostTime, P.miniTurboTime);
      this.driftCharge = 0;
    } else {
      this.driftCharge = Math.max(0, this.driftCharge - dt * 0.5);
    }
    this.yawRate = yaw;
    this.heading += yaw * dt;

    // longitudinal
    const boosting = this.boostTime > 0;
    if (boosting) this.boostTime -= dt;
    const topSpeed = (boosting ? P.boostSpeed : P.maxSpeed) * speedFactor;
    if (throttle > 0) {
      const a = (boosting ? P.accel + P.boostAccel : P.accel) * throttle;
      this.speed += a * dt * (1 - Math.max(0, this.speed) / topSpeed);
    } else if (throttle < 0) {
      if (this.speed > 0.5) this.speed -= P.brake * -throttle * dt;
      else this.speed = Math.max(-P.reverseMax, this.speed + P.accel * 0.6 * throttle * dt);
    } else {
      this.speed *= Math.pow(0.6, dt);
    }
    if (this.speed > topSpeed) this.speed = Math.max(topSpeed, this.speed - P.drag * 8 * dt);

    // lateral: grip damping, weaker while drifting
    const damp = this.drifting ? P.driftGrip : P.grip * gripFactor;
    // cornering pushes lateral velocity outward: yaw leads, the slide follows
    this.lateral += -yaw * this.speed * dt * (this.drifting ? 1.5 : 1.1);
    this.lateral *= Math.pow(Math.max(0.001, 1 - damp * 0.14), dt * 60);
    if (this.offTrack) this.lateral *= Math.pow(0.5, dt);

    this.integrate(dt);
  }

  integrate(dt) {
    const cos = Math.cos(this.heading), sin = Math.sin(this.heading);
    this.pos.x += (cos * this.speed - sin * this.lateral) * dt;
    this.pos.z += (sin * this.speed + cos * this.lateral) * dt;
  }

  applyBoost(seconds) {
    this.boostTime = Math.max(this.boostTime, seconds);
  }

  spinOut() {
    if (this.spinTime > 0) return false; // exactly one spin per hit
    this.spinTime = PHYSICS.spinTime;
    this.drifting = false;
    this.driftCharge = 0;
    this.speed *= 0.35;
    return true;
  }

  get isBoosting() { return this.boostTime > 0; }
}