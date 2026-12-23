// NEON VELOCITY — modular kart mesh factory. One chassis design, six
// liveries: body colour, trim, spoiler, driver hue and wheel accent vary per
// kart so the grid reads as six distinct machines at thumbnail size.
import * as THREE from 'three';

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

// Pixel-art racing number plate: chunky digits on the kart's livery colour.
function makeNumberTexture(n, color) {
  const c = document.createElement('canvas');
  c.width = 32; c.height = 32;
  const g = c.getContext('2d');
  g.fillStyle = '#0a0e1e';
  g.fillRect(0, 0, 32, 32);
  g.strokeStyle = color;
  g.lineWidth = 3;
  g.strokeRect(2, 2, 28, 28);
  g.fillStyle = '#e8f4ff';
  g.font = 'bold 22px monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(n), 16, 17);
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Floating name tag above a kart: dark plate, coloured border, the name.
function makeNameTexture(name, color) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(10,14,30,0.88)';
  g.fillRect(0, 0, 256, 64);
  g.strokeStyle = color;
  g.lineWidth = 4;
  g.strokeRect(2, 2, 252, 60);
  g.fillStyle = '#e8f4ff';
  g.font = 'bold 26px monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(name, 128, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Shared geometries — every kart reuses these; only materials differ.
const GEO = {
  chassis: box(2.2, 0.5, 3.4),
  nose: box(1.6, 0.34, 1.0),
  cockpit: box(1.1, 0.42, 1.0),
  driver: box(0.62, 0.5, 0.5),
  spoiler: box(2.3, 0.12, 0.55),
  spoilerPost: box(0.12, 0.42, 0.12),
  wheel: new THREE.CylinderGeometry(0.42, 0.42, 0.36, 10),
  hub: new THREE.CylinderGeometry(0.18, 0.18, 0.38, 8),
  engine: box(1.2, 0.4, 0.5),
  exhaust: new THREE.CylinderGeometry(0.14, 0.18, 0.5, 8),
  lightBar: box(1.4, 0.14, 0.1),
  headlight: box(0.3, 0.12, 0.08),
};

export function buildKart(config) {
  const root = new THREE.Group();
  root.name = `kart:${config.id}`;
  const bodyMat = new THREE.MeshLambertMaterial({ color: config.body });
  const trimMat = new THREE.MeshLambertMaterial({ color: config.trim });
  const darkMat = new THREE.MeshLambertMaterial({ color: 0x141824 });
  const driverMat = new THREE.MeshLambertMaterial({ color: config.driver });
  const glowMat = new THREE.MeshBasicMaterial({ color: config.body });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xff3355 });
  const headMat = new THREE.MeshBasicMaterial({ color: 0xcfefff });

  const chassis = new THREE.Mesh(GEO.chassis, bodyMat);
  chassis.position.y = 0.52;
  root.add(chassis);

  const nose = new THREE.Mesh(GEO.nose, trimMat);
  nose.position.set(0, 0.42, 1.9);
  root.add(nose);

  const cockpit = new THREE.Mesh(GEO.cockpit, darkMat);
  cockpit.position.set(0, 0.92, -0.15);
  root.add(cockpit);

  const driver = new THREE.Mesh(GEO.driver, driverMat);
  driver.position.set(0, 1.22, -0.2);
  root.add(driver);

  // rear spoiler: heavy karts get a taller double post
  const spoiler = new THREE.Mesh(GEO.spoiler, trimMat);
  spoiler.position.set(0, 1.18, -1.62);
  root.add(spoiler);
  for (const side of [-0.8, 0.8]) {
    const post = new THREE.Mesh(GEO.spoilerPost, darkMat);
    post.position.set(side, 0.95, -1.62);
    root.add(post);
  }

  // tail light bar reads as the kart's signature from behind
  const tail = new THREE.Mesh(GEO.lightBar, tailMat);
  tail.position.set(0, 0.72, -1.74);
  root.add(tail);

  for (const side of [-0.55, 0.55]) {
    const head = new THREE.Mesh(GEO.headlight, headMat);
    head.position.set(side, 0.6, 2.42);
    root.add(head);
  }

  const engine = new THREE.Mesh(GEO.engine, darkMat);
  engine.position.set(0, 0.78, -1.25);
  root.add(engine);

  const exhausts = [];
  for (const side of [-0.4, 0.4]) {
    const ex = new THREE.Mesh(GEO.exhaust, trimMat);
    ex.rotation.x = Math.PI / 2;
    ex.position.set(side, 0.55, -1.85);
    root.add(ex);
    exhausts.push(ex);
  }

  // wheels: steering front pair spins, rear pair spins
  const wheels = [];
  const wheelPos = [
    [-1.12, 0.42, 1.25, true], [1.12, 0.42, 1.25, true],
    [-1.18, 0.42, -1.15, false], [1.18, 0.42, -1.15, false],
  ];
  for (const [x, y, z, front] of wheelPos) {
    const wheel = new THREE.Group();
    const tyre = new THREE.Mesh(GEO.wheel, darkMat);
    tyre.rotation.z = Math.PI / 2;
    wheel.add(tyre);
    const hub = new THREE.Mesh(GEO.hub, glowMat);
    hub.rotation.z = Math.PI / 2;
    wheel.add(hub);
    wheel.position.set(x, y, z);
    root.add(wheel);
    wheels.push({ group: wheel, front });
  }

  // boost flame cones, hidden until boosting
  const flames = [];
  const flameMat = new THREE.MeshBasicMaterial({ color: 0x66f6ff, transparent: true, opacity: 0.9 });
  for (const side of [-0.4, 0.4]) {
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.9, 6), flameMat);
    flame.rotation.x = Math.PI / 2;
    flame.position.set(side, 0.55, -2.3);
    flame.visible = false;
    root.add(flame);
    flames.push(flame);
  }

  // racing number on the nose + rear wing, and a name tag above the driver
  // so every kart reads as a distinct machine in the chase view
  const number = config.number ?? 1;
  const numberTex = makeNumberTexture(number, `#${config.body.toString(16).padStart(6, '0')}`);
  const numberMat = new THREE.MeshBasicMaterial({ map: numberTex, transparent: true });
  const noseNum = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), numberMat);
  noseNum.position.set(0, 0.62, 2.41);
  root.add(noseNum);
  const rearNum = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), numberMat);
  rearNum.position.set(0, 0.95, -1.63);
  rearNum.rotation.y = Math.PI;
  root.add(rearNum);

  if (config.name) {
    const tagTex = makeNameTexture(config.name, `#${config.body.toString(16).padStart(6, '0')}`);
    const tag = new THREE.Sprite(new THREE.SpriteMaterial({
      map: tagTex, transparent: true, depthTest: false,
    }));
    tag.scale.set(4.4, 1.1, 1);
    tag.position.set(0, 2.6, 0);
    tag.name = 'nametag';
    root.add(tag);
  }

  root.traverse((o) => { if (o.isMesh) { o.castShadow = false; } });

  return {
    root,
    wheels,
    flames,
    tailMat,
    setBoostVisual(on, t) {
      for (const f of flames) {
        f.visible = on;
        if (on) {
          const s = 0.8 + Math.sin(t * 40) * 0.25;
          f.scale.set(1, s, 1);
        }
      }
    },
    spinWheels(delta) {
      for (const w of wheels) w.group.rotation.x += delta;
    },
    steerWheels(steer) {
      for (const w of wheels) if (w.front) w.group.rotation.y = steer * 0.45;
    },
  };
}