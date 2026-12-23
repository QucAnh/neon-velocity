// NEON VELOCITY — pickups: boost crates and item boxes on the circuit,
// fuel canisters and boost crystals on the infinite road. Spin, bob and
// flash on collect; boxes respawn on a timer.
import * as THREE from 'three';
import { ITEMS, PHYSICS } from '../config.js';

const crateGeo = new THREE.BoxGeometry(1.1, 1.1, 1.1);
const crystalGeo = new THREE.OctahedronGeometry(0.75);
const canGeo = new THREE.CylinderGeometry(0.5, 0.5, 1.2, 8);

export class PickupField {
  constructor(scene, track) {
    this.scene = scene;
    this.track = track;
    this.items = [];
    this.group = new THREE.Group();
    this.group.name = 'pickups';
    scene.add(this.group);
    this.buildCircuitItems();
  }

  buildCircuitItems() {
    // item boxes in rows of three across the road, placed at landmarks
    const rows = [0.06, 0.18, 0.33, 0.47, 0.62, 0.78, 0.92];
    for (const u of rows) {
      const s = u * this.track.length;
      const p = this.track.pointAt(s, new THREE.Vector3());
      const nm = this.track.normalAt(s, new THREE.Vector3());
      for (const off of [-3.4, 0, 3.4]) {
        this.spawnItem('box', p.x + nm.x * off, p.z + nm.z * off, s, off);
      }
    }
    // straight boost pads (instant boost strips) on the main straight
    for (const u of [0.03, 0.5]) {
      const s = u * this.track.length;
      const p = this.track.pointAt(s, new THREE.Vector3());
      this.spawnItem('pad', p.x, p.z, s, 0);
    }
  }

  spawnItem(kind, x, z, s, lane) {
    let mesh;
    if (kind === 'box') {
      mesh = new THREE.Mesh(crateGeo, new THREE.MeshBasicMaterial({
        color: 0x22e6ff, transparent: true, opacity: 0.85,
      }));
      mesh.add(new THREE.Mesh(crateGeo, new THREE.MeshBasicMaterial({
        color: 0xff2fd6, wireframe: true,
      })));
    } else if (kind === 'pad') {
      mesh = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 3), new THREE.MeshBasicMaterial({
        color: 0x39ff6a, transparent: true, opacity: 0.7,
      }));
      mesh.rotation.x = -Math.PI / 2;
    } else if (kind === 'fuel') {
      mesh = new THREE.Mesh(canGeo, new THREE.MeshLambertMaterial({ color: 0xff8c1a }));
      mesh.add(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.5, 0.3), new THREE.MeshBasicMaterial({ color: 0xffb347 })));
    } else {
      mesh = new THREE.Mesh(crystalGeo, new THREE.MeshBasicMaterial({ color: 0x22e6ff }));
    }
    mesh.position.set(x, kind === 'pad' ? 0.06 : 1.1, z);
    mesh.name = `pickup:${kind}`;
    this.group.add(mesh);
    const item = {
      kind, mesh, s, lane,
      taken: false,
      respawnAt: 0,
      baseY: kind === 'pad' ? 0.06 : 1.1,
      spin: Math.random() * Math.PI * 2,
    };
    this.items.push(item);
    return item;
  }

  update(dt, karts, onPickup) {
    for (const item of this.items) {
      if (item.taken) {
        if (item.kind === 'box' && performance.now() / 1000 >= item.respawnAt) {
          item.taken = false;
          item.mesh.visible = true;
        }
        continue;
      }
      item.spin += dt * 2.2;
      if (item.kind !== 'pad') {
        item.mesh.rotation.y = item.spin;
        item.mesh.position.y = item.baseY + Math.sin(item.spin * 1.7) * 0.18;
      }
      for (const kart of karts) {
        if (kart.itemCooldown > 0 && item.kind === 'box') continue;
        const dx = kart.position.x - item.mesh.position.x;
        const dz = kart.position.z - item.mesh.position.z;
        const r = item.kind === 'pad' ? 2.6 : 1.7;
        if (dx * dx + dz * dz < r * r) {
          this.collect(item, kart, onPickup);
          break;
        }
      }
    }
  }

  // Boost flames only flare for a moment after a boost starts, so the flame
  // column never blankets the whole frame.
  static flameVisible(kart) {
    const P = kart.physics;
    if (!P.isBoosting) return false;
    return P.boostTime > PHYSICS.boostTime - 0.9;
  }

  collect(item, kart, onPickup) {
    item.taken = true;
    item.mesh.visible = false;
    if (item.kind === 'box') {
      item.respawnAt = performance.now() / 1000 + ITEMS.respawnTime;
      kart.item = Math.random() < ITEMS.boostChance ? 'boost' : 'boost';      kart.itemCooldown = ITEMS.boxCooldown;
    } else if (item.kind === 'pad') {
      kart.physics.applyBoost(1.4);
      kart.itemCooldown = ITEMS.boxCooldown;
    } else if (item.kind === 'fuel') {
      kart.fuel = Math.min(100, kart.fuel + 34);
      item.respawnAt = performance.now() / 1000 + 12;
    } else if (item.kind === 'crystal') {
      kart.physics.applyBoost(2.0);
      item.respawnAt = performance.now() / 1000 + 14;
    }
    onPickup(item.kind, kart);
  }

  clear() {
    for (const item of this.items) this.group.remove(item.mesh);
    this.items.length = 0;
  }
}