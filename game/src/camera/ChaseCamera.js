// NEON VELOCITY — chase camera. Smooth follow behind the player kart with
// steering anticipation, drift roll, speed FOV, boost pull-back and impact
// shake. Tuned from the actual chase view, not an overhead shot.
import * as THREE from 'three';
import { RENDER } from '../config.js';

export class ChaseCamera {
  constructor(camera) {
    this.camera = camera;
    this.pos = new THREE.Vector3(0, 6, -10);
    this.look = new THREE.Vector3();
    this.shake = 0;
    this.fovBase = RENDER.fov;
    this.fov = RENDER.fov;
    this.roll = 0;
  }

  snapTo(kart) {
    const h = kart.physics.heading;
    const back = 9.5, up = 4.6;
    this.pos.set(
      kart.position.x - Math.cos(h) * back,
      up,
      kart.position.z - Math.sin(h) * back,
    );
    this.look.set(kart.position.x, 1.2, kart.position.z);
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.look);
  }

  addShake(amount) { this.shake = Math.min(1.2, this.shake + amount); }

  update(dt, kart, boosting) {
    const P = kart.physics;
    const h = P.heading;
    const speed01 = Math.min(1, kart.speed / 34);

    // desired position: behind the kart, pulled back and up a little with speed
    const back = 9.5 + speed01 * 1.6 + (boosting ? 1.8 : 0);
    const up = 4.6 + speed01 * 0.5;
    // steering anticipation: lead the look target into the turn
    const lead = P.yawRate * 2.2;
    const tx = kart.position.x - Math.cos(h) * back - Math.sin(h) * lead * 2.0;
    const tz = kart.position.z - Math.sin(h) * back + Math.cos(h) * lead * 2.0;

    const follow = 1 - Math.pow(0.0001, dt); // frame-rate independent smoothing
    this.pos.x += (tx - this.pos.x) * follow;
    this.pos.y += (up - this.pos.y) * follow;
    this.pos.z += (tz - this.pos.z) * follow;

    // look ahead of the kart, drifting the gaze into the corner
    const lx = kart.position.x + Math.cos(h) * 6 + Math.sin(h) * lead * 3.0;
    const lz = kart.position.z + Math.sin(h) * 6 - Math.cos(h) * lead * 3.0;
    this.look.x += (lx - this.look.x) * follow;
    this.look.y += (1.4 - this.look.y) * follow;
    this.look.z += (lz - this.look.z) * follow;

    // drift roll and impact shake
    const targetRoll = P.drifting ? -P.yawRate * 0.06 : 0;
    this.roll += (targetRoll - this.roll) * Math.min(1, dt * 6);
    this.shake = Math.max(0, this.shake - dt * 2.4);
    const sh = this.shake * this.shake * 0.35;

    this.camera.position.set(
      this.pos.x + (Math.random() - 0.5) * sh,
      this.pos.y + (Math.random() - 0.5) * sh,
      this.pos.z + (Math.random() - 0.5) * sh,
    );
    this.camera.lookAt(this.look);
    this.camera.rotateZ(this.roll);

    // dynamic FOV: speed widens, boost widens more
    const targetFov = this.fovBase + speed01 * 6 + (boosting ? RENDER.boostFov - RENDER.fov : 0);
    this.fov += (targetFov - this.fov) * Math.min(1, dt * 5);
    if (Math.abs(this.camera.fov - this.fov) > 0.01) {
      this.camera.fov = this.fov;
      this.camera.updateProjectionMatrix();
    }
  }
}