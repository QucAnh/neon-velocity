// NEON VELOCITY — Neon Harbor Circuit set dressing: road ribbon with
// emissive edge lines, barriers, start gantry with Lap/Finish signage,
// checkpoint pylons, harbour skyline blocks and neon billboards.
// Built once from the track centreline; static geometry, no per-frame cost.
import * as THREE from 'three';
import { TRACK, PALETTE } from '../config.js';

export function buildTrackScene(track, scene) {
  const group = new THREE.Group();
  group.name = 'track';
  scene.add(group);

  buildRoadRibbon(track, group);
  buildBarriers(track, group);
  buildStartGantry(track, group);
  buildCheckpointPylons(track, group);
  buildScenery(track, group);
  buildSkyline(group);
  buildBillboards(track, group);
  return group;
}

function ribbonGeometry(track, halfWidth, y, vScale) {
  const n = track.sampleCount;
  const positions = new Float32Array((n + 1) * 2 * 3);
  const uvs = new Float32Array((n + 1) * 2 * 2);
  const indices = [];
  for (let i = 0; i <= n; i++) {
    const idx = i % n;
    const p = track.points[idx];
    const nm = track.normals[idx];
    const o = i * 6;
    positions[o] = p.x + nm.x * halfWidth;
    positions[o + 1] = y;
    positions[o + 2] = p.z + nm.z * halfWidth;
    positions[o + 3] = p.x - nm.x * halfWidth;
    positions[o + 4] = y;
    positions[o + 5] = p.z - nm.z * halfWidth;
    const v = (i / n) * vScale;
    const t = i * 4;
    uvs[t] = 0; uvs[t + 1] = v;
    uvs[t + 2] = 1; uvs[t + 3] = v;
    if (i < n) {
      const a = i * 2;
      // wound counter-clockwise seen from above: the top face is a FRONT
      // face, so Lambert lights it with the +Y normals we set
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.setIndex(indices);
  // flat ribbon: force +Y normals regardless of winding, so the road and
  // shoulder are lit from the sky lights and never render black
  const normals = new Float32Array((n + 1) * 2 * 3);
  for (let i = 0; i < normals.length; i += 3) { normals[i + 1] = 1; }
  g.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  return g;
}

function roadTexture() {
  // Pixel-art asphalt as a DataTexture: base slate, speckle, dashed centre
  // line. A DataTexture uploads byte-exact — no canvas/mipmap sampling path
  // to go dark on.
  const N = 64;
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const i = (y * N + x) * 4;
      let r = 77, g = 88, b = 120; // #4d5878 base
      const speck = (x * 733 + y * 977) % 11 === 0;
      if (speck) { r += 24; g += 24; b += 26; }
      // centre dashes: 2px wide at x=31..32, 8px tall every 16
      if (x === 31 || x === 32) { if (y % 16 < 8) { r = 174; g = 189; b = 224; } }
      data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildRoadRibbon(track, group) {
  const road = new THREE.Mesh(
    ribbonGeometry(track, TRACK.width / 2, 0.02, track.length / 10),
    new THREE.MeshLambertMaterial({ map: roadTexture(), color: 0xe8eeff, side: THREE.DoubleSide }),
  );
  road.name = 'road';
  group.add(road);

  // shoulders: one dark ribbon under the road, wider on both sides
  const shoulderMat = new THREE.MeshLambertMaterial({ color: PALETTE.shoulder, side: THREE.DoubleSide });
  const under = new THREE.Mesh(
    ribbonGeometry(track, TRACK.width / 2 + TRACK.shoulder, 0.005, 1),
    shoulderMat,
  );
  group.add(under);

  // emissive edge lines: cyan left, magenta right — sector identity
  buildEdgeLines(track, group, 1, PALETTE.cyan);
  buildEdgeLines(track, group, -1, PALETTE.magenta);
}

function buildEdgeLines(track, group, side, color) {
  const n = track.sampleCount;
  const w = 0.28;
  const positions = new Float32Array((n + 1) * 2 * 3);
  const indices = [];
  for (let i = 0; i <= n; i++) {
    const idx = i % n;
    const p = track.points[idx];
    const nm = track.normals[idx];
    const inner = TRACK.width / 2 - 0.5;
    const outer = inner + w;
    const o = i * 6;
    positions[o] = p.x + nm.x * inner * side;
    positions[o + 1] = 0.05;
    positions[o + 2] = p.z + nm.z * inner * side;
    positions[o + 3] = p.x + nm.x * outer * side;
    positions[o + 4] = 0.05;
    positions[o + 5] = p.z + nm.z * outer * side;
    if (i < n) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  g.setIndex(indices);
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color }));
  mesh.name = `edge:${side > 0 ? 'left' : 'right'}`;
  group.add(mesh);
}

function buildBarriers(track, group) {
  // Chunky barrier segments along both edges, instanced for draw-call thrift.
  const count = Math.floor(track.length / 6);
  const geo = new THREE.BoxGeometry(5.6, TRACK.wallHeight, 0.5);
  const mat = new THREE.MeshLambertMaterial({ color: PALETTE.barrier });
  const inst = new THREE.InstancedMesh(geo, mat, count * 2);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  let k = 0;
  for (let i = 0; i < count; i++) {
    const s = (i / count) * track.length;
    const p = track.pointAt(s, new THREE.Vector3());
    const t = track.tangentAt(s, new THREE.Vector3());
    const nm = track.normalAt(s, new THREE.Vector3());
    const heading = Math.atan2(t.z, t.x);
    q.setFromAxisAngle(up, -heading);
    for (const side of [1, -1]) {
      const off = (TRACK.width / 2 + TRACK.shoulder + 0.6) * side;
      m.compose(
        new THREE.Vector3(p.x + nm.x * off, TRACK.wallHeight / 2, p.z + nm.z * off),
        q,
        new THREE.Vector3(1, 1, 1),
      );
      inst.setMatrixAt(k++, m);
    }
  }
  inst.instanceMatrix.needsUpdate = true;
  inst.name = 'barriers';
  group.add(inst);

  // neon strip on top of barriers, alternating colour by sector thirds
  const stripGeo = new THREE.BoxGeometry(5.6, 0.16, 0.54);
  const stripMat = new THREE.MeshBasicMaterial({ color: PALETTE.cyan });
  const strips = new THREE.InstancedMesh(stripGeo, stripMat, count * 2);
  k = 0;
  const colA = new THREE.Color(PALETTE.cyan);
  const colB = new THREE.Color(PALETTE.magenta);
  const colC = new THREE.Color(PALETTE.orange);
  for (let i = 0; i < count; i++) {
    const s = (i / count) * track.length;
    const u = s / track.length;
    const col = u < 0.33 ? colA : u < 0.66 ? colB : colC;
    const p = track.pointAt(s, new THREE.Vector3());
    const t = track.tangentAt(s, new THREE.Vector3());
    const nm = track.normalAt(s, new THREE.Vector3());
    const heading = Math.atan2(t.z, t.x);
    q.setFromAxisAngle(up, -heading);
    for (const side of [1, -1]) {
      const off = (TRACK.width / 2 + TRACK.shoulder + 0.6) * side;
      m.compose(
        new THREE.Vector3(p.x + nm.x * off, TRACK.wallHeight + 0.08, p.z + nm.z * off),
        q, new THREE.Vector3(1, 1, 1),
      );
      strips.setMatrixAt(k, m);
      strips.setColorAt(k, col);
      k++;
    }
  }
  strips.instanceMatrix.needsUpdate = true;
  if (strips.instanceColor) strips.instanceColor.needsUpdate = true;
  strips.name = 'barrier-neon';
  group.add(strips);
}

function buildStartGantry(track, group) {
  const p = track.pointAt(0, new THREE.Vector3());
  const t = track.tangentAt(0, new THREE.Vector3());
  const nm = track.normalAt(0, new THREE.Vector3());
  const heading = Math.atan2(t.z, t.x);

  const gantry = new THREE.Group();
  gantry.position.set(p.x, 0, p.z);
  gantry.rotation.y = -heading;

  const postMat = new THREE.MeshLambertMaterial({ color: 0x2a3560 });
  const postGeo = new THREE.BoxGeometry(0.8, 7, 0.8);
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(postGeo, postMat);
    post.position.set((TRACK.width / 2 + 1.4) * side, 3.5, 0);
    gantry.add(post);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(TRACK.width + 3.6, 1.4, 0.9), postMat);
  beam.position.y = 6.6;
  gantry.add(beam);

  // finish line: checkerboard strip across the road
  const c = document.createElement('canvas');
  c.width = 64; c.height = 8;
  const g = c.getContext('2d');
  for (let x = 0; x < 16; x++) for (let y = 0; y < 2; y++) {
    g.fillStyle = (x + y) % 2 ? '#e8f4ff' : '#0a0e1e';
    g.fillRect(x * 4, y * 4, 4, 4);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  const line = new THREE.Mesh(
    new THREE.PlaneGeometry(TRACK.width, 2.4),
    new THREE.MeshBasicMaterial({ map: tex }),
  );
  line.rotation.x = -Math.PI / 2;
  line.rotation.z = Math.PI / 2;
  line.position.y = 0.03;
  gantry.add(line);

  // glowing FINISH text panel on the beam
  const panel = makeTextPanel('FINISH', '#22e6ff');
  panel.position.set(0, 6.6, 0.55);
  gantry.add(panel);

  gantry.name = 'start-gantry';
  group.add(gantry);
}

function makeTextPanel(text, color) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 48;
  const g = c.getContext('2d');
  g.fillStyle = '#0a0e1e';
  g.fillRect(0, 0, 256, 48);
  g.font = 'bold 34px monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = color;
  g.fillText(text, 128, 26);
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(
    new THREE.PlaneGeometry(7, 1.2),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true }),
  );
}

function buildCheckpointPylons(track, group) {
  // small glowing pylons at each checkpoint so progress reads visually
  const geo = new THREE.BoxGeometry(0.5, 1.6, 0.5);
  const mat = new THREE.MeshBasicMaterial({ color: 0x2f6bff });
  const count = TRACK.checkpoints * 2;
  const inst = new THREE.InstancedMesh(geo, mat, count);
  const m = new THREE.Matrix4();
  let k = 0;
  for (let i = 0; i < TRACK.checkpoints; i++) {
    const s = (i / TRACK.checkpoints) * track.length;
    const p = track.pointAt(s, new THREE.Vector3());
    const nm = track.normalAt(s, new THREE.Vector3());
    for (const side of [1, -1]) {
      const off = (TRACK.width / 2 + TRACK.shoulder + 1.6) * side;
      m.makeTranslation(p.x + nm.x * off, 0.8, p.z + nm.z * off);
      inst.setMatrixAt(k++, m);
    }
  }
  inst.instanceMatrix.needsUpdate = true;
  inst.name = 'checkpoint-pylons';
  group.add(inst);
}

function buildScenery(track, group) {
  // Trees, rocks and neon crystals just outside the track ribbon: the world
  // reads as a place, not a road floating in the void. Seeded, so stable.
  const rng = mulberry(777);
  const up = new THREE.Vector3(0, 1, 0);
  const q = new THREE.Quaternion();
  const m = new THREE.Matrix4();

  const place = (out) => {
    // pick a point on the track, offset outward past the shoulder
    const s = rng() * track.length;
    const p = track.pointAt(s, new THREE.Vector3());
    const nm = track.normalAt(s, new THREE.Vector3());
    const side = rng() < 0.5 ? 1 : -1;
    const dist = TRACK.width / 2 + TRACK.shoulder + 3 + rng() * 14;
    out.set(p.x + nm.x * dist * side, 0, p.z + nm.z * dist * side);
  };

  // trees: trunk + cone canopy, bright enough to read at pixel scale
  const TREES = 260;
  const trunk = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.35, 0.5, 2.2, 5),
    new THREE.MeshLambertMaterial({ color: 0x6b4a2e }),
    TREES,
  );
  const canopy = new THREE.InstancedMesh(
    new THREE.ConeGeometry(2.2, 4.2, 6),
    new THREE.MeshLambertMaterial({ color: 0x2f9e57 }),
    TREES,
  );
  let ti = 0;
  const pt = new THREE.Vector3();
  for (let i = 0; i < TREES; i++) {
    place(pt);
    if (pt.length() < 12) continue; // keep the menu camera area clear
    const sc = 0.8 + rng() * 0.9;
    q.setFromAxisAngle(up, rng() * Math.PI * 2);
    m.compose(new THREE.Vector3(pt.x, 1.1 * sc, pt.z), q, new THREE.Vector3(sc, sc, sc));
    trunk.setMatrixAt(ti, m);
    m.compose(new THREE.Vector3(pt.x, (2.2 + 2.1) * sc, pt.z), q, new THREE.Vector3(sc, sc, sc));
    canopy.setMatrixAt(ti, m);
    ti++;
  }
  trunk.count = ti; canopy.count = ti;
  trunk.instanceMatrix.needsUpdate = true;
  canopy.instanceMatrix.needsUpdate = true;
  trunk.name = 'trees-trunk'; canopy.name = 'trees-canopy';
  group.add(trunk, canopy);

  // rocks: squashed grey boxes
  const ROCKS = 120;
  const rock = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(1, 0),
    new THREE.MeshLambertMaterial({ color: 0x5a6580 }),
    ROCKS,
  );
  let ri = 0;
  for (let i = 0; i < ROCKS; i++) {
    place(pt);
    const sc = 0.6 + rng() * 1.6;
    q.setFromAxisAngle(up, rng() * Math.PI * 2);
    m.compose(new THREE.Vector3(pt.x, sc * 0.4, pt.z), q, new THREE.Vector3(sc, sc * 0.7, sc));
    rock.setMatrixAt(ri++, m);
  }
  rock.count = ri;
  rock.instanceMatrix.needsUpdate = true;
  rock.name = 'rocks';
  group.add(rock);

  // neon crystals: emissive prisms, the game's colour signature
  const CRYSTALS = 60;
  const crystal = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(1.1, 0),
    new THREE.MeshBasicMaterial({ color: 0xff2fd6 }),
    CRYSTALS,
  );
  let ci = 0;
  for (let i = 0; i < CRYSTALS; i++) {
    place(pt);
    const sc = 0.7 + rng() * 1.2;
    q.setFromAxisAngle(up, rng() * Math.PI * 2);
    m.compose(new THREE.Vector3(pt.x, sc * 0.9, pt.z), q, new THREE.Vector3(sc * 0.5, sc * 1.6, sc * 0.5));
    crystal.setMatrixAt(ci++, m);
  }
  crystal.count = ci;
  crystal.instanceMatrix.needsUpdate = true;
  crystal.name = 'crystals';
  group.add(crystal);
}

function buildSkyline(group) {
  // Distant harbour skyline: instanced dark blocks with lit windows, placed
  // in a ring outside the circuit so every chase-camera angle has depth.
  const rng = mulberry(1234);
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const mat = new THREE.MeshLambertMaterial({ color: 0x11172e });
  const COUNT = 220;
  const inst = new THREE.InstancedMesh(geo, mat, COUNT);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  let placed = 0, guard = 0;
  while (placed < COUNT && guard++ < 4000) {
    const ang = rng() * Math.PI * 2;
    const radius = 260 + rng() * 240;
    const x = Math.cos(ang) * radius;
    const z = -90 + Math.sin(ang) * radius;
    // keep buildings out of the circuit interior bounding box
    if (x > -200 && x < 240 && z > -230 && z < 60) continue;
    const h = 18 + rng() * 70;
    const w = 10 + rng() * 22;
    q.setFromAxisAngle(up, rng() * Math.PI);
    m.compose(new THREE.Vector3(x, h / 2, z), q, new THREE.Vector3(w, h, w * (0.7 + rng() * 0.6)));
    inst.setMatrixAt(placed++, m);
  }
  inst.count = placed;
  inst.instanceMatrix.needsUpdate = true;
  inst.name = 'skyline';
  group.add(inst);

  // window lights: a few emissive quads on the nearest buildings
  const lightGeo = new THREE.PlaneGeometry(1.6, 1.0);
  const lightMat = new THREE.MeshBasicMaterial({ color: 0x67e8f9, side: THREE.DoubleSide });
  const lights = new THREE.InstancedMesh(lightGeo, lightMat, 140);
  for (let i = 0; i < 140; i++) {
    const ang = rng() * Math.PI * 2;
    const radius = 250 + rng() * 180;
    const x = Math.cos(ang) * radius;
    const z = -90 + Math.sin(ang) * radius;
    const y = 6 + rng() * 50;
    q.setFromAxisAngle(up, -ang + Math.PI / 2 + (rng() - 0.5));
    m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1));
    lights.setMatrixAt(i, m);
  }
  lights.instanceMatrix.needsUpdate = true;
  lights.name = 'skyline-lights';
  group.add(lights);
}

function buildBillboards(track, group) {
  // Neon billboards at a handful of landmarks, facing the road.
  const words = ['NEON', 'HARBOUR', 'VELOCITY', 'DRIFT', '24H', 'SECTOR B'];
  const colors = ['#22e6ff', '#ff2fd6', '#ffb347', '#39ff6a'];
  const spots = [0.08, 0.22, 0.41, 0.55, 0.7, 0.88];
  spots.forEach((u, i) => {
    const s = u * track.length;
    const p = track.pointAt(s, new THREE.Vector3());
    const nm = track.normalAt(s, new THREE.Vector3());
    const side = i % 2 ? 1 : -1;
    const off = (TRACK.width / 2 + TRACK.shoulder + 6) * side;
    const panel = makeTextPanel(words[i % words.length], colors[i % colors.length]);
    panel.scale.set(1.6, 1.6, 1);
    panel.position.set(p.x + nm.x * off, 5.5 + (i % 3), p.z + nm.z * off);
    const t = track.tangentAt(s, new THREE.Vector3());
    panel.rotation.y = -Math.atan2(t.z, t.x) + (side > 0 ? Math.PI : 0);
    panel.name = `billboard:${i}`;
    group.add(panel);

    // support post
    const post = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 10, 0.5),
      new THREE.MeshLambertMaterial({ color: 0x2a3560 }),
    );
    post.position.set(p.x + nm.x * off, 5, p.z + nm.z * off);
    group.add(post);
  });
}

function mulberry(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}