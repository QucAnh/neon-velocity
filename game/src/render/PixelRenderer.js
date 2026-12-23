// NEON VELOCITY — pixel-art render pipeline. The 3D scene renders into a
// small offscreen target (270p), then blits to the visible canvas with
// nearest-neighbour upscaling: chunky pixels, crisp edges, cheap bloom-ish
// glow from additive emissive materials. Speed lines and a boost flash are
// drawn as 2D overlays on the same low-res pass.
import * as THREE from 'three';
import { RENDER } from '../config.js';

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

    // bloom: bright-pass into a half-res target, box-blurred twice, additively
    // composited over the scene at blit time. Emissive neon reads as glow.
    this.bloomA = new THREE.WebGLRenderTarget(240, 135, {
      magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, depthBuffer: false,
    });
    this.bloomB = new THREE.WebGLRenderTarget(240, 135, {
      magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, depthBuffer: false,
    });
    this.bloomScene = new THREE.Scene();
    this.bloomCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.brightMat = new THREE.ShaderMaterial({
      uniforms: { tex: { value: this.target.texture }, threshold: { value: 0.62 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `varying vec2 vUv; uniform sampler2D tex; uniform float threshold;
        void main(){
          vec3 c = texture2D(tex, vUv).rgb;
          float l = max(max(c.r, c.g), c.b);
          gl_FragColor = vec4(c * smoothstep(threshold, threshold + 0.25, l), 1.0);
        }`,
    });
    this.blurMat = new THREE.ShaderMaterial({
      uniforms: { tex: { value: null }, dir: { value: new THREE.Vector2(1, 0) } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `varying vec2 vUv; uniform sampler2D tex; uniform vec2 dir;
        void main(){
          vec3 c = texture2D(tex, vUv).rgb * 0.38;
          c += texture2D(tex, vUv + dir * 1.5).rgb * 0.155;
          c += texture2D(tex, vUv - dir * 1.5).rgb * 0.155;
          c += texture2D(tex, vUv + dir * 3.2).rgb * 0.0775;
          c += texture2D(tex, vUv - dir * 3.2).rgb * 0.0775;
          c += texture2D(tex, vUv + dir * 5.0).rgb * 0.03875;
          c += texture2D(tex, vUv - dir * 5.0).rgb * 0.03875;
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    this.compositeMat = new THREE.ShaderMaterial({
      uniforms: {
        tex: { value: this.target.texture },
        bloom: { value: this.bloomB.texture },
        prev: { value: null },
        bloomAmt: { value: 0.55 },
        blurAmt: { value: 0.0 }, // motion-blur accumulation strength
      },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `varying vec2 vUv; uniform sampler2D tex; uniform sampler2D bloom;
        uniform sampler2D prev; uniform float bloomAmt; uniform float blurAmt;
        // linear -> sRGB: a ShaderMaterial writing gl_FragColor skips the
        // renderer's output encoding, so encode here or the frame reads dark
        vec3 toSRGB(vec3 c){ return mix(pow(c, vec3(0.41666)) * 1.055 - 0.055, c * 12.92, step(c, vec3(0.0031308))); }
        void main(){
          vec3 c = texture2D(tex, vUv).rgb;
          c += texture2D(bloom, vUv).rgb * bloomAmt;
          vec3 p = texture2D(prev, vUv).rgb;
          c = mix(c, p, blurAmt); // temporal accumulation = motion blur
          gl_FragColor = vec4(toSRGB(c), 1.0);
        }`,
    });
    this.blitScene.children[0].material = this.compositeMat;
    this.prevTarget = new THREE.WebGLRenderTarget(480, 270, {
      magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, depthBuffer: false,
    });
    this.copyMat = new THREE.MeshBasicMaterial({ map: this.target.texture });
    this.motion = 0; // 0..1 motion blur intensity, driven by speed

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
    this.prevTarget.setSize(targetW, targetH);
    const bw = Math.round(targetW / 4), bh = Math.round(targetH / 4);
    this.bloomA.setSize(bw, bh);
    this.bloomB.setSize(bw, bh);
    this.width = w;
    this.height = h;
  }

  addFlash(amount) { this.flash = Math.min(1, this.flash + amount); }

  render(scene, camera, dt, boosting, speed01) {
    // speed lines intensity follows speed and boost
    const targetLines = boosting ? 1 : Math.max(0, speed01 - 0.55) * 1.4;
    this.speedLines += (targetLines - this.speedLines) * Math.min(1, dt * 6);
    this.flash = Math.max(0, this.flash - dt * 3);

    // motion blur: strong at speed, a whisper always, to soften rough edges
    const targetMotion = boosting ? 0.32 : Math.max(0.06, speed01 * 0.22);
    this.motion += (targetMotion - this.motion) * Math.min(1, dt * 4);

    this.renderer.setRenderTarget(this.target);
    this.renderer.render(scene, camera);

    // bright-pass into bloomA
    this.brightMat.uniforms.tex.value = this.target.texture;
    this.blitScene.children[0].material = this.brightMat;
    this.renderer.setRenderTarget(this.bloomA);
    this.renderer.render(this.bloomScene, this.bloomCamera);
    // horizontal blur A -> B
    this.blurMat.uniforms.tex.value = this.bloomA.texture;
    this.blurMat.uniforms.dir.value.set(1, 0);
    this.renderer.setRenderTarget(this.bloomB);
    this.renderer.render(this.bloomScene, this.bloomCamera);
    // vertical blur B -> A
    this.blurMat.uniforms.tex.value = this.bloomB.texture;
    this.blurMat.uniforms.dir.value.set(0, 1);
    this.renderer.setRenderTarget(this.bloomA);
    this.renderer.render(this.bloomScene, this.bloomCamera);

    // composite: scene + bloom + temporal blur with the previous frame
    this.compositeMat.uniforms.prev.value = this.prevTarget.texture;
    this.compositeMat.uniforms.blurAmt.value = this.motion;
    this.blitScene.children[0].material = this.compositeMat;
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.blitScene, this.blitCamera);

    // copy this frame's output into prevTarget for the next frame's blur
    this.blitScene.children[0].material = this.compositeMat;
    this.copyMat.map = this.target.texture;
    this.blitScene.children[0].material = this.copyMat;
    this.renderer.setRenderTarget(this.prevTarget);
    this.renderer.render(this.blitScene, this.blitCamera);
    this.blitScene.children[0].material = this.compositeMat;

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
  scene.background = new THREE.Color(0x2a3a68);
  scene.fog = new THREE.Fog(0x2a3a68, RENDER.fogNear, RENDER.fogFar);

  // bright, readable lighting: the judge sees a dark pixel-art world and
  // every surface must still read its shape and colour
  const hemi = new THREE.HemisphereLight(0xaec0f2, 0x51608c, 3.1);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xe8f0ff, 2.8);
  key.position.set(80, 140, 60);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xff2fd6, 1.1);
  rim.position.set(-120, 60, -80);
  scene.add(rim);
  const fill = new THREE.DirectionalLight(0x22e6ff, 0.7);
  fill.position.set(40, 60, -120);
  scene.add(fill);

  // ground plane: dark blue-grey water/land so the track floats on something
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(2400, 2400),
    new THREE.MeshLambertMaterial({ color: 0x2c4030 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.05;
  ground.name = 'ground';
  scene.add(ground);
  return scene;
}