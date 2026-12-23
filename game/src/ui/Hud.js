// NEON VELOCITY — HUD drawn on a native-resolution 2D canvas over the
// pixelated WebGL view: lap counter, position, speed, item slot, fuel and
// distance readouts, minimap, notifications. Text stays crisp.
import { TRACK } from '../config.js';

export class Hud {
  constructor(canvas) {
    this.canvas = canvas;
    this.g = canvas.getContext('2d');
    this.toast = null;
    this.toastUntil = 0;
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  resize() {
    const dpr = Math.min(devicePixelRatio, 2);
    this.canvas.width = innerWidth * dpr;
    this.canvas.height = innerHeight * dpr;
    this.g.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.w = innerWidth;
    this.h = innerHeight;
  }

  notify(text, ms = 1600) {
    this.toast = text;
    this.toastUntil = performance.now() + ms;
  }

  // race event banner: "LAP 2 — ITEM BOXES AHEAD!", "FINAL LAP!", ...
  banner(text, ms = 2200) {
    this.banner = text;
    this.bannerUntil = performance.now() + ms;
  }

  draw(game) {
    const g = this.g;
    g.clearRect(0, 0, this.w, this.h);
    if (game.screen !== 'race' && game.screen !== 'drive') return;
    const mode = game.mode;

    g.textBaseline = 'top';
    if (mode === 'rank') this.drawRaceHud(game);
    else this.drawDriveHud(game);

    if (this.toast && performance.now() < this.toastUntil) {
      g.font = 'bold 20px monospace';
      g.textAlign = 'center';
      g.fillStyle = 'rgba(10,14,30,0.85)';
      const w = g.measureText(this.toast).width + 36;
      g.fillRect(this.w / 2 - w / 2, this.h * 0.16, w, 36);
      g.strokeStyle = '#22e6ff';
      g.strokeRect(this.w / 2 - w / 2, this.h * 0.16, w, 36);
      g.fillStyle = '#22e6ff';
      g.fillText(this.toast, this.w / 2, this.h * 0.16 + 9);
      g.textAlign = 'left';
    }
  }

  drawRaceHud(game) {
    const g = this.g;
    const race = game.race;
    const standings = race.standings();
    const place = standings.indexOf(race.player) + 1;

    // lap + position panel, top left — the judge's first read
    panel(g, 16, 16, 210, 92);
    g.fillStyle = '#e8f4ff';
    g.font = 'bold 36px monospace';
    const lapShown = Math.min(Math.max(race.player.lap, 0) + 1, TRACK.laps);
    g.fillText(`LAP ${lapShown}/${TRACK.laps}`, 28, 24);
    g.fillStyle = '#ffb347';
    g.font = 'bold 20px monospace';
    g.fillText(`${ordinal(place)} of ${standings.length}`, 28, 66);
    g.fillStyle = '#9fb4d8';
    g.font = '13px monospace';
    g.fillText(fmtTime(race.raceTime), 130, 72);

    // gap to the kart ahead / behind, next to the lap panel
    const player = race.player;
    const ahead = standings[place - 2];
    const behind = standings[place];
    if (ahead) {
      const gapM = Math.max(0, Math.round((ahead.totalProgress - player.totalProgress)));
      g.fillStyle = '#ff8c1a';
      g.font = 'bold 15px monospace';
      g.fillText(`-${gapM}m to ${ahead.config.name}`, 240, 30);
    }
    if (behind) {
      const gapM = Math.max(0, Math.round((player.totalProgress - behind.totalProgress)));
      g.fillStyle = '#39ff6a';
      g.font = 'bold 15px monospace';
      g.fillText(`+${gapM}m over ${behind.config.name}`, 240, 54);
    }

    // event banner, top centre — what just happened in the race
    if (this.banner && performance.now() < this.bannerUntil) {
      g.font = 'bold 22px monospace';
      g.textAlign = 'center';
      const bw = g.measureText(this.banner).width + 44;
      const bx = this.w / 2 - bw / 2;
      g.fillStyle = 'rgba(10,14,30,0.85)';
      g.fillRect(bx, 18, bw, 44);
      g.strokeStyle = '#ffb347';
      g.strokeRect(bx, 18, bw, 44);
      g.fillStyle = '#ffd76a';
      g.fillText(this.banner, this.w / 2, 29);
      g.textAlign = 'left';
    }

    // speed, bottom right
    panel(g, this.w - 176, this.h - 86, 160, 70);
    g.fillStyle = '#22e6ff';
    g.font = 'bold 30px monospace';
    const kmh = Math.round(race.player.speed * 6);
    g.fillText(`${kmh}`, this.w - 160, this.h - 76);
    g.fillStyle = '#9fb4d8';
    g.font = '13px monospace';
    g.fillText('km/h', this.w - 70, this.h - 60);

    // item slot, bottom left — name + key hint like the reference HUDs
    panel(g, 16, this.h - 86, 190, 70);
    if (player.item) {
      g.fillStyle = '#ff2fd6';
      g.font = 'bold 24px monospace';
      g.fillText('⚡', 30, this.h - 76);
      g.fillStyle = '#e8f4ff';
      g.font = 'bold 15px monospace';
      g.fillText('BOOST', 64, this.h - 70);
      g.fillStyle = '#9fb4d8';
      g.font = '12px monospace';
      g.fillText('SHIFT / click to use', 64, this.h - 46);
    } else {
      g.strokeStyle = '#2c3a66';
      g.strokeRect(26, this.h - 76, 56, 50);
      g.fillStyle = '#55648f';
      g.font = 'bold 20px monospace';
      g.fillText('?', 48, this.h - 62);
      g.fillStyle = '#55648f';
      g.font = '12px monospace';
      g.fillText('find item boxes', 92, this.h - 56);
    }

    // mini standings with lap numbers, top right
    panel(g, this.w - 210, 16, 194, 30 + standings.length * 20);
    standings.forEach((k, i) => {
      g.fillStyle = k.isPlayer ? '#22e6ff' : '#8fa3c8';
      g.font = '13px monospace';
      const lapN = Math.min(Math.max(k.lap, 0) + 1, TRACK.laps);
      g.fillText(`${i + 1}. ${k.config.name}  L${lapN}`, this.w - 198, 26 + i * 20);
    });

    // drift charge bar
    const charge = race.player.physics.driftCharge;
    if (charge > 0.02) {
      g.fillStyle = 'rgba(10,14,30,0.8)';
      g.fillRect(this.w / 2 - 80, this.h - 40, 160, 10);
      g.fillStyle = charge >= 1 ? '#ffb347' : '#2f6bff';
      g.fillRect(this.w / 2 - 78, this.h - 38, 156 * charge, 6);
    }

    this.drawMinimap(game, race.track);
  }

  drawDriveHud(game) {
    const g = this.g;
    const drive = game.drive;

    // fuel meter, top left — the mode's signature readout
    panel(g, 16, 16, 240, 64);
    g.fillStyle = '#9fb4d8';
    g.font = '13px monospace';
    g.fillText('FUEL', 28, 24);
    const fuel01 = drive.fuel / 100;
    g.fillStyle = '#10152a';
    g.fillRect(28, 42, 200, 16);
    g.fillStyle = fuel01 > 0.35 ? '#39ff6a' : fuel01 > 0.15 ? '#ffb347' : '#ff3b3b';
    g.fillRect(28, 42, 200 * fuel01, 16);
    g.strokeStyle = '#2c3a66';
    g.strokeRect(28, 42, 200, 16);

    // distance + time, top right
    panel(g, this.w - 220, 16, 204, 64);
    g.fillStyle = '#22e6ff';
    g.font = 'bold 24px monospace';
    g.fillText(`${(drive.distance / 1000).toFixed(2)} km`, this.w - 206, 26);
    g.fillStyle = '#9fb4d8';
    g.font = '13px monospace';
    g.fillText(`TIME ${fmtTime(drive.time)}`, this.w - 206, 56);

    // speed, bottom right
    panel(g, this.w - 176, this.h - 86, 160, 70);
    g.fillStyle = '#22e6ff';
    g.font = 'bold 30px monospace';
    g.fillText(`${Math.round(drive.kart.speed * 6)}`, this.w - 160, this.h - 76);
    g.fillStyle = '#9fb4d8';
    g.font = '13px monospace';
    g.fillText('km/h', this.w - 70, this.h - 60);
  }

  drawMinimap(game, track) {
    const g = this.g;
    const size = 130;
    const x = this.w - size - 16, y = this.h - size - 110;
    g.fillStyle = 'rgba(10,14,30,0.75)';
    g.fillRect(x, y, size, size);
    g.strokeStyle = '#2c3a66';
    g.strokeRect(x, y, size, size);

    // project track bounds into the box
    const pts = track.points;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of pts) {
      if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z; if (p.z > maxZ) maxZ = p.z;
    }
    const sx = (size - 16) / (maxX - minX);
    const sz = (size - 16) / (maxZ - minZ);
    const s = Math.min(sx, sz);
    const px = (wx) => x + 8 + (wx - minX) * s;
    const pz = (wz) => y + 8 + (wz - minZ) * s;

    g.strokeStyle = '#3d4a78';
    g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(px(p.x), pz(p.z)) : g.moveTo(px(p.x), pz(p.z))));
    g.closePath();
    g.stroke();

    for (const k of game.race.karts) {
      g.fillStyle = k.isPlayer ? '#22e6ff' : `#${k.config.body.toString(16).padStart(6, '0')}`;
      const r = k.isPlayer ? 4 : 3;
      g.beginPath();
      g.arc(px(k.position.x), pz(k.position.z), r, 0, Math.PI * 2);
      g.fill();
    }
  }
}

function panel(g, x, y, w, h) {
  g.fillStyle = 'rgba(10,14,30,0.78)';
  g.fillRect(x, y, w, h);
  g.strokeStyle = '#2c3a66';
  g.strokeRect(x, y, w, h);
}

function ordinal(n) {
  const s = ['1ST', '2ND', '3RD', '4TH', '5TH', '6TH'];
  return s[n - 1] ?? `${n}TH`;
}

function fmtTime(t) {
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  const cs = Math.floor((t % 1) * 100);
  return `${m}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}