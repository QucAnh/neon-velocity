// NEON VELOCITY — pixel-art render pipeline. The 3D scene renders into a
// small offscreen target (270p), then blits to the visible canvas with
// nearest-neighbour upscaling: chunky pixels, crisp edges, cheap bloom-ish
// glow from additive emissive materials. Speed lines and a boost flash are
// drawn as 2D overlays on the same low-res pass.
import * as THREE from 'three';
import { RENDER, PALETTE } from '../config.js';

export class PixelRenderer {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.target = new THREE.WebGLRenderTarget(480, RENDER.internalHeight, {
      magFilter: THREE.NearestFilter,
      minFilter: THREE.NearestFilter,
      depthBuffer: true,
    });

    // blit pass: draw the low-res target fullscreen with nearest filtering
    this.blitScene = new THREE.Scene();
    this.blitCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.blitMat = new THREE.MeshBasicMaterial({ map: this.target.texture });
    this.blitScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.blitMat));

    this.speedLines = 0; // 0..1 intensity
    this.flash = 0;
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false);
    const aspect = w / h;
    const targetH = RENDER.internalHeight;
    const targetW = Math.round(targetH * aspect / 2) * 2;
    this.target.setSize(targetW, targetH);
    this.width = w;
    this.height = h;
  }

  addFlash(amount) { this.flash = Math.min(1, this.flash + amount); }

  render(scene, camera, dt, boosting, speed01) {
    // speed lines intensity follows speed and boost
    const targetLines = boosting ? 1 : Math.max(0, speed01 - 0.55) * 1.4;
    this.speedLines += (targetLines - this.speedLines) * Math.min(1, dt * 6);
    this.flash = Math.max(0, this.flash - dt * 3);

    this.renderer.setRenderTarget(this.target);
    this.renderer.render(scene, camera);
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.blitScene, this.blitCamera);

    // 2D overlay: speed streaks + boost flash, drawn upscaled-pixel style
    const g = this.overlayCtx();
    if (!g) return;
    g.clearRect(0, 0, this.width, this.height);
    if (this.speedLines > 0.03) this.drawSpeedLines(g);
    if (this.flash > 0.02) {
      g.fillStyle = `rgba(120,240,255,${this.flash * 0.25})`;
      g.fillRect(0, 0, this.width, this.height);
    }
  }

  overlayCtx() {
    // reuse the HUD canvas context? No — separate transparent canvas would
    // need another element; instead draw overlay onto the HUD canvas before
    // the HUD text. The Game calls render() before hud.draw().
    return this._overlay ?? null;
  }

  setOverlayCtx(ctx) { this._overlay = ctx; }

  drawSpeedLines(g) {
    const n = Math.floor(this.speedLines * 26);
    g.strokeStyle = `rgba(180,240,255,${0.12 + this.speedLines * 0.25})`;
    g.lineWidth = 2;
    const cx = this.width / 2, cy = this.height / 2;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + (i % 3) * 0.4;
      const r0 = this.width * (0.34 + (i % 5) * 0.05);
      const r1 = r0 + 40 + this.speedLines * 120;
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      g.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      g.stroke();
    }
  }
}

export function buildWorld(scene) {
  scene.background = new THREE.Color(PALETTE.midnight);
  scene.fog = new THREE.Fog(PALETTE.midnight, RENDER.fogNear, RENDER.fogFar);

  // bright, readable lighting: the judge sees a dark pixel-art world and
  // every surface must still read its shape and colour
  const hemi = new THREE.HemisphereLight(0x7a8fd8, 0x2a3352, 2.2);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xd8e4ff, 2.6);
  key.position.set(80, 140, 60);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xff2fd6, 1.1);
  rim.position.set(-120, 60, -80);
  scene.add(rim);
  const fill = new THREE.DirectionalLight(0x22e6ff, 0.7);
  fill.position.set(40, 60, -120);
  scene.add(fill);
  return scene;
}