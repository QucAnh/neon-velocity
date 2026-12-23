// NEON VELOCITY — camera. Fixed top-down chase view: the orientation never
// swings with steering; only the car rotates inside the frame. Mouse hold +
// move orbits ±60° (120° total) around the kart; release eases back to base.
// Distance is tight: the kart reads big, like sitting right above it.
import * as THREE from 'three';
import { RENDER } from '../config.js';

const ORBIT_MAX = THREE.MathUtils.degToRad(60); // ±60° => 120° total
const ORBIT_PX = 3.2; // pixels of mouse per radian of orbit
const RETURN_RATE = 4.0; // s^-1 ease back after release

export class ChaseCamera {
  constructor(camera) {
    this.camera = camera;
    this.pos = new THREE.Vector3(0, 8, -10);
    this.look = new THREE.Vector3();
    this.shake = 0;
    this.fovBase = RENDER.fov;
    this.fov = RENDER.fov;
    this.orbit = 0; // current orbit angle, radians
    this.orbitTarget = 0;
    this.orbiting = false;
    this.orbitStartX = 0;
    this.orbitStartValue = 0;
    this.wireMouse();
  }

  wireMouse() {
    addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      this.orbiting = true;
      this.orbitStartX = e.clientX;
      this.orbitStartValue = this.orbitTarget;
    });
    addEventListener('mousemove', (e) => {
      if (!this.orbiting) return;
      const delta = (e.clientX - this.orbitStartX) / ORBIT_PX / 100;
      this.orbitTarget = THREE.MathUtils.clamp(
        this.orbitStartValue + delta * 3, -ORBIT_MAX, ORBIT_MAX,
      );
    });
    const release = () => { this.orbiting = false; };
    addEventListener('mouseup', release);
    addEventListener('blur', release);
  }

  snapTo(kart) {
    const back = 6.2, up = 7.4; // tight over-the-shoulder-top view
    this.pos.set(kart.position.x, up, kart.position.z - back);
    this.look.set(kart.position.x, 1.0, kart.position.z);
    this.orbit = this.orbitTarget = 0;
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.look);
  }

  addShake(amount) { this.shake = Math.min(1.2, this.shake + amount); }

  update(dt, kart, boosting) {
    const P = kart.physics;
    const speed01 = Math.min(1, kart.speed / 34);

    // release returns the orbit to base view
    if (!this.orbiting) {
      this.orbitTarget += (0 - this.orbitTarget) * Math.min(1, dt * RETURN_RATE);
    }
    this.orbit += (this.orbitTarget - this.orbit) * Math.min(1, dt * 10);

    // fixed base view: straight behind, high above. The camera does not
    // rotate with the kart — it slides with it, so the world stays stable
    // and the kart turns inside the frame.
    const back = 6.2 + speed01 * 1.0 + (boosting ? 1.2 : 0);
    const up = 7.4 + speed01 * 0.4;

    // orbit rotates the camera position around the kart
    const a = this.orbit;
    const tx = kart.position.x + Math.sin(a) * back;
    const tz = kart.position.z - Math.cos(a) * back;

    const follow = 1 - Math.pow(0.0001, dt);
    this.pos.x += (tx - this.pos.x) * follow;
    this.pos.y += (up - this.pos.y) * follow;
    this.pos.z += (tz - this.pos.z) * follow;

    // look at the kart, slightly ahead of it
    this.look.x += (kart.position.x - this.look.x) * follow;
    this.look.y += (1.0 - this.look.y) * follow;
    this.look.z += (kart.position.z + 1.5 - this.look.z) * follow;

    // impact shake only: no drift roll, no steering lead
    this.shake = Math.max(0, this.shake - dt * 2.4);
    const sh = this.shake * this.shake * 0.3;

    this.camera.position.set(
      this.pos.x + (Math.random() - 0.5) * sh,
      this.pos.y + (Math.random() - 0.5) * sh,
      this.pos.z + (Math.random() - 0.5) * sh,
    );
    this.camera.lookAt(this.look);

    // gentle speed FOV: widens slightly, no boost punch on a fixed view
    const targetFov = this.fovBase + speed01 * 3;
    this.fov += (targetFov - this.fov) * Math.min(1, dt * 5);
    if (Math.abs(this.camera.fov - this.fov) > 0.01) {
      this.camera.fov = this.fov;
      this.camera.updateProjectionMatrix();
    }
  }
}