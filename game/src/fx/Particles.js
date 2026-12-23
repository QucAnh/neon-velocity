// NEON VELOCITY — particle effects: drift smoke, boost flames, pickup
// bursts and collision sparks. One pooled Points cloud per effect family,
// updated in place; no allocation in the loop.
import * as THREE from 'three';

const MAX = 240;

export class Particles {
  constructor(scene) {
    this.scene = scene;
    this.families = {};
    this.makeFamily('smoke', 0x9fb4d8, 0.5, 0.9);
    this.makeFamily('flame', 0x66f6ff, 0.35, 1.2);
    this.makeFamily('spark', 0xffb347, 0.3, 1.4);
    this.makeFamily('burst', 0xff2fd6, 0.4, 1.1);
  }

  makeFamily(name, color, size, gravity) {
    const positions = new Float32Array(MAX * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color, size, transparent: true, opacity: 0.85,
      depthWrite: false, blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    points.name = `particles:${name}`;
    this.scene.add(points);
    this.families[name] = {
      points, positions, geo,
      vel: new Float32Array(MAX * 3),
      life: new Float32Array(MAX),
      next: 0,
      gravity,
      scale: 0, // current point size, shrinks as particles age
    };
  }

  emit(family, x, y, z, count, spread = 2, up = 2) {
    const f = this.families[family];
    if (!f) return;
    for (let i = 0; i < count; i++) {
      const idx = f.next;
      f.next = (f.next + 1) % MAX;
      const o = idx * 3;
      f.positions[o] = x + (Math.random() - 0.5) * 0.4;
      f.positions[o + 1] = y;
      f.positions[o + 2] = z + (Math.random() - 0.5) * 0.4;
      f.vel[o] = (Math.random() - 0.5) * spread;
      f.vel[o + 1] = Math.random() * up;
      f.vel[o + 2] = (Math.random() - 0.5) * spread;
      f.life[idx] = 0.5 + Math.random() * 0.5;
      f.scale = family === 'smoke' ? 0.5 : 0.35;
    }
  }

  update(dt) {
    for (const name in this.families) {
      const f = this.families[name];
      let any = false;
      let maxLife = 0;
      for (let i = 0; i < MAX; i++) {
        if (f.life[i] <= 0) continue;
        any = true;
        f.life[i] -= dt;
        maxLife = Math.max(maxLife, f.life[i]);
        const o = i * 3;
        f.positions[o] += f.vel[o] * dt;
        f.positions[o + 1] += f.vel[o + 1] * dt;
        f.positions[o + 2] += f.vel[o + 2] * dt;
        f.vel[o + 1] -= f.gravity * dt * 3;
        if (f.life[i] <= 0) f.positions[o + 1] = -100;
      }
      // shrink the point size as the newest particle ages so puffs stay small
      if (any) {
        f.points.material.size = f.scale * Math.min(1, maxLife * 2 + 0.2);
        f.geo.attributes.position.needsUpdate = true;
      }
    }
  }
}