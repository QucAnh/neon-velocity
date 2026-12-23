// NEON VELOCITY — game shell: owns the renderer, scene, camera, input,
// audio, HUD and the active mode; runs the fixed-step loop and screens.
import * as THREE from 'three';
import { EventBus } from './core/EventBus.js';
import { Input } from './core/Input.js';
import { PixelRenderer, buildWorld } from './render/PixelRenderer.js';
import { ChaseCamera } from './camera/ChaseCamera.js';
import { HarborTrack } from './track/HarborTrack.js';
import { buildTrackScene } from './track/TrackBuilder.js';
import { RankRace } from './modes/RankRace.js';
import { InfiniteDrive } from './modes/InfiniteDrive.js';
import { Hud } from './ui/Hud.js';
import { AudioManager } from './audio/AudioManager.js';
import { Particles } from './fx/Particles.js';
import { PHYSICS, RENDER, KARTS } from './config.js';
import { buildKart } from './kart/KartFactory.js';

export class Game {
  constructor() {
    this.bus = new EventBus();
    this.input = new Input();
    this.audio = new AudioManager();
    this.scene = new THREE.Scene();
    buildWorld(this.scene);
    this.camera = new THREE.PerspectiveCamera(RENDER.fov, innerWidth / innerHeight, 0.1, 600);
    this.pixel = new PixelRenderer(document.getElementById('gl'));
    this.pixel.setOverlayCtx(document.getElementById('hud').getContext('2d'));
    this.hud = new Hud(document.getElementById('hud'));
    this.chase = new ChaseCamera(this.camera);
    this.particles = new Particles(this.scene);

    this.track = new HarborTrack();
    this.trackGroup = buildTrackScene(this.track, this.scene);
    this.buildMenuScene();

    this.screen = 'menu'; // menu | race | drive | paused | results
    this.mode = null;
    this.race = null;
    this.drive = null;
    this.accumulator = 0;
    this.lastTime = performance.now();

    this.wireUi();
    this.wireEvents();
    addEventListener('resize', () => this.onResize());
    requestAnimationFrame((t) => this.frame(t));
  }

  // ---- menu backdrop: the six karts idling on the start straight ----
  buildMenuScene() {
    const group = new THREE.Group();
    group.name = 'menu-karts';
    this.scene.add(group);
    this.menuKarts = group;
    // park the six karts in a diagonal line near the start gantry
    const colors = KARTS.map((k) => ({ body: k.body, trim: k.trim, driver: k.driver }));
    colors.forEach((c, i) => {
      const kart = buildKart({ id: `menu${i}`, ...c });
      kart.root.position.set(-14 + i * 5.5, 0, 6 + (i % 2) * 3);
      kart.root.rotation.y = Math.PI * 0.75;
      group.add(kart.root);
    });
    return group;
  }

  wireUi() {
    const $ = (id) => document.getElementById(id);
    $('btn-rank').addEventListener('click', () => this.startRace());
    $('btn-drive').addEventListener('click', () => this.startDrive());
    $('btn-resume').addEventListener('click', () => this.resume());
    $('btn-restart').addEventListener('click', () => { this.resume(); this.restart(); });
    $('btn-quit').addEventListener('click', () => this.toMenu());
    $('btn-again').addEventListener('click', () => this.restart());
    $('btn-menu').addEventListener('click', () => this.toMenu());
    this.input.onKey = (k) => {
      if (k === 'escape') {
        if (this.screen === 'race' || this.screen === 'drive') this.pause();
        else if (this.screen === 'paused') this.resume();
      }
      if (k === 'r' && (this.screen === 'results' || this.screen === 'paused')) this.restart();
      if (k === 'm') this.audio.setMuted(!this.audio.muted);
    };
  }

  wireEvents() {
    this.bus.on('pickup', ({ kind, kart }) => {
      if (!kart.isPlayer && kart !== this.drive?.kart) return;
      if (kind === 'fuel') { this.audio.pickupFuel(); this.hud.notify('FUEL +34'); }
      else if (kind === 'crystal') { this.audio.boost(); this.hud.notify('BOOST CRYSTAL'); }
      else { this.audio.pickupGood(); this.hud.notify('BOOST GRABBED'); }
      this.particles.emit('burst', kart.position.x, 1.2, kart.position.z, 14, 3, 3);
    });
    this.bus.on('hit', ({ victim }) => {
      if (victim.isPlayer || victim === this.drive?.kart) {
        this.audio.hit();
        this.chase.addShake(0.9);
        this.pixel.addFlash(0.6);
      }
      this.particles.emit('spark', victim.position.x, 1, victim.position.z, 16, 4, 4);
    });
    this.bus.on('race:start', () => { this.audio.blip(1320, 0.3, 'square', 0.15); this.hud.notify('GO!', 900); });
    this.bus.on('race:finish', () => { this.audio.fanfare(); this.showResults(); });
    this.bus.on('drive:over', () => { this.audio.fuelOut(); this.showResults(); });
    this.bus.on('banner', ({ text }) => this.hud.banner(text));
    this.bus.on('ai:finished', ({ kart }) => {
      if (this.race) this.hud.banner(`${kart.config.name} FINISHED!`);
    });
    // debug hook: jump the pack ahead so screenshots show mid-race action
    addEventListener('nv-debug-jump', () => {
      if (!this.race) return;
      for (const k of this.race.karts) {
        k.totalProgress += 120 + Math.random() * 60;
        const s = ((k.progressS + 150) % this.race.track.length + this.race.track.length) % this.race.track.length;
        k.placeAt(s, (Math.random() - 0.5) * 6);
      }
      this.race.raceTime = 84.5;
    });
    addEventListener('nv-debug-pack', () => {
      // pull all karts just ahead of the player: dense pack shot
      const race = this.race;
      if (!race) return;
      const P = race.player;
      const s = P.progressS;
      const offsets = [8, 14, 21, 28, 36];
      let oi = 0;
      race.karts.forEach((k) => {
        if (k.isPlayer) return;
        const back = offsets[oi++ % offsets.length];
        const ks = ((s + back) % race.track.length + race.track.length) % race.track.length;
        k.placeAt(ks, (oi % 2 === 0 ? -1 : 1) * 2.2);
        k.totalProgress = P.totalProgress + back;
      });
      race.raceTime = 84.5;
    });
  }

  // ---- screen transitions ----
  show(id) {
    for (const el of document.querySelectorAll('.screen')) el.classList.add('hidden');
    if (id) document.getElementById(id).classList.remove('hidden');
  }

  startRace() {
    this.audio.ensure();
    this.clearMode();
    this.menuKarts.visible = false;
    this.race = new RankRace(this);
    this.race.start();
    this.mode = 'rank';
    this.screen = 'race';
    this.show(null);
    this.chase.snapTo(this.race.player);
    this.countdownEl = document.getElementById('countdown');
    this.countdownEl.classList.remove('hidden');
  }

  startDrive() {
    this.audio.ensure();
    this.clearMode();
    this.menuKarts.visible = false;
    this.trackGroup.visible = false;
    this.drive = new InfiniteDrive(this);
    this.drive.start();
    this.mode = 'drive';
    this.screen = 'drive';
    this.show(null);
    this.chase.snapTo(this.drive.kart);
  }

  clearMode() {
    if (this.race) { this.race.dispose(); this.race = null; }
    if (this.drive) { this.drive.dispose(); this.drive = null; }
    this.trackGroup.visible = true;
  }

  pause() {
    if (this.screen !== 'race' && this.screen !== 'drive') return;
    this.prevScreen = this.screen;
    this.screen = 'paused';
    this.show('pause');
  }

  resume() {
    if (this.screen !== 'paused') return;
    this.screen = this.prevScreen;
    this.show(null);
  }

  restart() {
    if (this.mode === 'rank') this.startRace();
    else if (this.mode === 'drive') { this.drive.resetRun(); this.screen = 'drive'; this.show(null); }
  }

  toMenu() {
    this.clearMode();
    this.screen = 'menu';
    this.mode = null;
    this.menuKarts.visible = true;
    this.show('menu');
    if (this.countdownEl) this.countdownEl.classList.add('hidden');
  }

  showResults() {
    this.screen = 'results';
    const body = document.getElementById('results-body');
    const title = document.getElementById('results-title');
    if (this.mode === 'rank') {
      title.textContent = 'RACE OVER';
      const standings = this.race.standings();
      const place = standings.indexOf(this.race.player) + 1;
      body.innerHTML = standings.map((k, i) => {
        const lap = Math.min(k.lap + 1, 3);
        const cls = k.isPlayer ? 'you' : '';
        return `<div class="${cls}">${i + 1}. ${k.config.name} — LAP ${lap}${k.finished ? ' · FINISHED' : ''}</div>`;
      }).join('') + `<div class="pos">YOU FINISHED ${ordinal(place)}</div>`;
    } else {
      title.textContent = 'OUT OF FUEL';
      const d = this.drive;
      body.innerHTML =
        `<div class="you">DISTANCE ${(d.distance / 1000).toFixed(2)} km</div>` +
        `<div>TIME ${d.time.toFixed(1)}s · TOP ${Math.round(d.maxSpeed * 6)} km/h</div>` +
        `<div>FUEL COLLECTED ${Math.round(d.fuelCollected)} · HITS ${d.hits}</div>`;
    }
    this.show('results');
  }

  onResize() {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    this.pixel.resize();
    this.hud.resize();
  }

  // ---- main loop: fixed-step simulation, render every frame ----
  frame(now) {
    requestAnimationFrame((t) => this.frame(t));
    let dt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    dt = Math.min(dt, 0.1);

    const simulating = this.screen === 'race' || this.screen === 'drive';
    if (simulating) {
      this.accumulator += dt;
      const step = PHYSICS.step;
      let guard = 0;
      while (this.accumulator >= step && guard++ < 8) {
        if (this.mode === 'rank') this.race.update(step, this.input);
        else if (this.mode === 'drive') this.drive.update(step, this.input);
        this.accumulator -= step;
      }
      this.updateCountdown();
      this.emitDriveFx();
    }

    // camera follows the active kart
    const kart = this.mode === 'rank' ? this.race?.player : this.drive?.kart;
    if (kart && simulating) {
      this.chase.update(dt, kart, kart.physics.isBoosting);
      kart.syncMesh(dt);
    } else if (this.screen === 'menu') {
      this.updateMenuCamera(dt, now);
    }

    this.particles.update(dt);
    this.pixel.render(this.scene, this.camera, dt, kart?.physics.isBoosting ?? false, kart ? Math.min(1, kart.speed / 34) : 0);
    this.hud.draw(this);
    this.input.endFrame();

    if (kart && simulating) {
      this.audio.updateEngine(Math.min(1, kart.speed / 34), kart.physics.isBoosting, kart.physics.drifting);
    }
  }

  updateCountdown() {
    if (!this.countdownEl) return;
    if (this.mode === 'rank' && this.race.state === 'countdown') {
      const n = Math.ceil(this.race.countdown);
      const label = n > 0 ? String(n) : 'GO!';
      if (this.countdownEl.textContent !== label) {
        this.countdownEl.textContent = label;
        if (n > 0) this.audio.countdownBeep(false);
      }
    } else if (this.countdownEl.textContent) {
      this.countdownEl.classList.add('hidden');
      this.countdownEl.textContent = '';
    }
  }

  emitDriveFx() {
    const kart = this.mode === 'rank' ? this.race.player : this.drive.kart;
    if (!kart) return;
    const P = kart.physics;
    // drift smoke: small puffs at the rear wheels. The kart is drifting, so
    // emit less often and let the charge bar carry the feedback instead.
    if (P.drifting && kart.speed > 10 && this.particles.next === 0) {
      const bx = P.pos.x - Math.cos(P.heading) * 1.6;
      const bz = P.pos.z - Math.sin(P.heading) * 1.6;
      this.particles.emit('smoke', bx, 0.25, bz, 1, 0.8, 1);
    }
    // boost flames: only while the boost is fresh, at the exhausts
    if (P.isBoosting && P.boostTime > PHYSICS.boostTime - 0.35) {
      const bx = P.pos.x - Math.cos(P.heading) * 2.2;
      const bz = P.pos.z - Math.sin(P.heading) * 2.2;
      this.particles.emit('flame', bx, 0.5, bz, 1, 0.6, 1);
    }
  }

  updateMenuCamera(dt, now) {
    const t = now / 1000;
    // slow orbit around the parked grid, low and close to the karts
    const r = 20;
    const a = t * 0.1 + 0.6;
    this.camera.position.set(Math.cos(a) * r, 6.5 + Math.sin(t * 0.25) * 1.2, Math.sin(a) * r - 8);
    this.camera.lookAt(0, 1.2, -4);
  }
}

function ordinal(n) {
  const s = ['1ST', '2ND', '3RD', '4TH', '5TH', '6TH'];
  return s[n - 1] ?? `${n}TH`;
}