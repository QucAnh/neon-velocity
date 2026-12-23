// NEON VELOCITY — Infinite Drive mode: one kart, one endless road, fuel
// draining, distance score. Fuel out or a fatal crash ends the run.
import * as THREE from 'three';
import { Kart } from '../kart/Kart.js';
import { InfiniteRoad } from '../track/InfiniteRoad.js';
import { KARTS, FUEL, PHYSICS } from '../config.js';

export class InfiniteDrive {
  constructor(game) {
    this.game = game;
    this.road = new InfiniteRoad(game.scene);
    this.kart = new Kart(KARTS[0], null, game.scene);
    this.state = 'running'; // running | over
    this.fuel = FUEL.startFill;
    this.time = 0;
    this.maxSpeed = 0;
    this.fuelCollected = 0;
    this.boostsUsed = 0;
    this.hits = 0;
    this.hitCooldown = 0;
    this.resetRun();
  }

  dispose() {
    this.game.scene.remove(this.kart.mesh.root);
    this.game.scene.remove(this.road.group);
  }

  start() {
    this.game.bus.emit('drive:start', this);
  }

  resetRun() {
    this.road.reset();
    this.kart.placeAt(this.road.centerX(0), 0);
    this.kart.physics.heading = Math.PI / 2; // +Z: down the road
    this.kart.syncMesh(0);
    this.state = 'running';
    this.fuel = FUEL.startFill;
    this.time = 0;
    this.maxSpeed = 0;
    this.fuelCollected = 0;
    this.boostsUsed = 0;
    this.hits = 0;
    this.hitCooldown = 0;
  }

  get distance() { return this.road.distance; }

  update(dt, input) {
    if (this.state !== 'running') return;
    this.time += dt;
    if (this.hitCooldown > 0) this.hitCooldown -= dt;

    const P = this.kart.physics;
    // keep the kart on the road: the kart drives along +Z (heading +PI/2),
    // so the A/D sign is flipped versus the +X convention. Road assist keeps
    // the kart aligned with the road tangent; steering rides on top.
    this.kart.steer = (input.isDown('d', 'arrowright') ? -1 : 0) + (input.isDown('a', 'arrowleft') ? 1 : 0);
    this.kart.throttle = (input.isDown('w', 'arrowup') ? 1 : 0) + (input.isDown('s', 'arrowdown') ? -1 : 0);
    this.kart.drift = input.isDown(' ');
    if (input.wasPressed('shift') && this.kart.item === 'boost') {
      this.kart.boostQueued = true;
      this.boostsUsed++;
      this.game.bus.emit('item:use', this.kart);
    }

    this.kart.step(dt);

    const roadX = this.road.centerX(this.kart.position.z);
    const roadDx = this.road.centerX(this.kart.position.z + 2) - this.road.centerX(this.kart.position.z);
    // tangent heading: kart heading 0 = +X; driving +Z means heading PI/2
    const roadHeading = Math.PI / 2 - Math.atan2(roadDx, 2);
    const off = this.kart.position.x - roadX;
    if (Math.abs(off) > 4) {
      // off-road: steer back toward the road centre, ease throttle, aim down +Z
      this.kart.steer += THREE.MathUtils.clamp(-off * 0.12, -0.8, 0.8);
      this.kart.throttle = Math.min(this.kart.throttle, 0.35);
      const err = wrapAngle(P.heading - Math.PI / 2);
      P.heading -= err * Math.min(1, dt * 0.8);
    } else {
      // on-road: follow the road's tangent so curves are driven, not fought
      const err = wrapAngle(roadHeading - P.heading);
      P.heading += err * Math.min(1, dt * 3.2);
    }
    this.kart.progressS = this.kart.position.z;

    this.road.update(
      dt,
      this.kart.position.x,
      this.kart.position.z,
      (amount) => {
        this.fuel = Math.min(FUEL.max, this.fuel + amount);
        this.fuelCollected += amount;
        this.game.bus.emit('pickup', { kind: 'fuel', kart: this.kart });
      },
      () => {
        this.kart.physics.applyBoost(PHYSICS.boostTime);
        this.boostsUsed++;
        this.game.bus.emit('pickup', { kind: 'crystal', kart: this.kart });
      },
      () => {
        if (this.hitCooldown > 0) return;
        this.hitCooldown = 1.2;
        this.hits++;
        // traffic bump: lose speed and fuel, knock sideways, never backward
        const P2 = this.kart.physics;
        P2.speed = Math.max(4, P2.speed * 0.45);
        P2.lateral += (Math.random() < 0.5 ? -1 : 1) * 6;
        this.fuel = Math.max(0, this.fuel - 8);
        this.game.bus.emit('hit', { victim: this.kart, hitter: null });
      },
    );

    // fuel burn
    const burn = (P.isBoosting ? FUEL.burnBoost : FUEL.burn) * dt;
    this.fuel = Math.max(0, this.fuel - burn);
    this.maxSpeed = Math.max(this.maxSpeed, this.kart.speed);

    if (this.fuel <= 0) {
      this.state = 'over';
      this.game.bus.emit('drive:over', this);
    }
  }
}

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}