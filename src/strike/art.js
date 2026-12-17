// All grafik byggs i koden: ytor med djup (normal maps), vapen, soldater och dekorationer.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { PROFILES } from './profiles.js';
import { WEAPONS } from './world.js';

const cube = new THREE.BoxGeometry(1, 1, 1);
export const material = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...extra });

export function block(x, y, z, w, h, d, mat, parent, shadow = true) {
  const mesh = new THREE.Mesh(cube, mat);
  mesh.position.set(x, y, z);
  mesh.scale.set(w, h, d);
  mesh.castShadow = mesh.receiveShadow = shadow;
  parent.add(mesh);
  return mesh;
}

function shape(geometry, mat, parent, x = 0, y = 0, z = 0, shadow = true) {
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = shadow;
  parent.add(mesh);
  return mesh;
}

// Slumptal med frö, så att världen ser likadan ut varje gång.
function seeded(seed) {
  return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
}

function canvasOf(size) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  return canvas;
}

// draw ritar färg (c) och höjd (h). Höjden blir en normal map som ger ytan djup.
function surface(size, draw, { repeat = [1, 1], strength = 2.5, roughness = 0.9 } = {}) {
  const color = canvasOf(size), height = canvasOf(size);
  const c = color.getContext('2d'), h = height.getContext('2d', { willReadFrequently: true });
  const random = seeded(size + Math.round(strength * 100));
  h.fillStyle = '#808080';
  h.fillRect(0, 0, size, size);
  draw(c, h, random);
  for (let i = 0; i < size * 30; i++) {
    const x = random() * size, y = random() * size, s = 1 + random() * 2.5, dark = random() < 0.5;
    c.fillStyle = dark ? '#00000016' : '#ffffff14';
    c.fillRect(x, y, s, s);
    h.fillStyle = dark ? '#00000030' : '#ffffff28';
    h.fillRect(x, y, s, s);
  }

  const source = h.getImageData(0, 0, size, size).data;
  const normal = canvasOf(size), n = normal.getContext('2d'), image = n.createImageData(size, size);
  const at = (x, y) => source[(((y + size) % size) * size + ((x + size) % size)) * 4] / 255;
  const vector = new THREE.Vector3();
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      vector.set((at(x - 1, y) - at(x + 1, y)) * strength, (at(x, y + 1) - at(x, y - 1)) * strength, 1).normalize();
      image.data.set([vector.x * 127 + 128, vector.y * 127 + 128, vector.z * 127 + 128, 255], (y * size + x) * 4);
    }
  }
  n.putImageData(image, 0, 0);

  const make = (canvas, isColor) => {
    const map = new THREE.CanvasTexture(canvas);
    if (isColor) map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(...repeat);
    map.anisotropy = 8;
    return map;
  };
  return new THREE.MeshStandardMaterial({ map: make(color, true), normalMap: make(normal, false), roughness });
}

function both(c, h, color, level, draw) {
  c.fillStyle = color;
  draw(c);
  h.fillStyle = `rgb(${level},${level},${level})`;
  draw(h);
}

export function createMaterials(width, depth) {
  // Stenmur av sandsten med fogar och sprickor
  const stones = (hue, light) => surface(512, (c, h, random) => {
    both(c, h, '#8d7b5e', 60, t => t.fillRect(0, 0, 512, 512));
    for (let row = 0; row < 6; row++) {
      const y = row * 85.33;
      let x = -random() * 120;
      const start = x;
      while (x < start + 512 - 1) {
        const w = Math.min(100 + random() * 100, start + 512 - x);
        const color = `hsl(${hue + random() * 8} ${28 + random() * 14}% ${light + random() * 11}%)`;
        const level = 165 + random() * 45;
        for (const offset of [0, 512]) {
          both(c, h, color, level, t => { t.beginPath(); t.roundRect(x + offset + 3, y + 3, w - 6, 79, 7); t.fill(); });
        }
        if (random() < 0.25) {
          c.strokeStyle = h.strokeStyle = '#3335';
          c.lineWidth = h.lineWidth = 2;
          const sx = x + random() * w, sy = y + 10;
          for (const t of [c, h]) { t.beginPath(); t.moveTo(sx, sy); t.lineTo(sx + 12, sy + 28); t.lineTo(sx + 3, sy + 60); t.stroke(); }
        }
        x += w;
      }
    }
  });

  // Puts med flagor där teglet syns
  const plaster = hue => surface(512, (c, h, random) => {
    both(c, h, `hsl(${hue} 38% 66%)`, 170, t => t.fillRect(0, 0, 512, 512));
    for (let i = 0; i < 60; i++) {
      c.fillStyle = random() < 0.5 ? `hsla(${hue},30%,52%,.18)` : `hsla(${hue},45%,80%,.18)`;
      c.beginPath();
      c.arc(random() * 512, random() * 512, 10 + random() * 50, 0, 7);
      c.fill();
    }
    for (let i = 0; i < 3; i++) {
      const cx = 60 + random() * 390, cy = 80 + random() * 340;
      for (let row = 0; row < 4; row++) {
        for (let col = 0; col < 3 - (row % 2); col++) {
          both(c, h, `hsl(18 35% ${38 + random() * 14}%)`, 110, t => t.fillRect(cx + col * 34 + (row % 2) * 17, cy + row * 17, 31, 14));
        }
      }
    }
  }, { strength: 1.8 });

  const crate = surface(512, (c, h, random) => {
    for (let i = 0; i < 6; i++) {
      both(c, h, `hsl(28 48% ${30 + random() * 10}%)`, 130, t => t.fillRect(i * 85.33 + 2, 0, 81, 512));
      for (let g = 0; g < 12; g++) {
        c.fillStyle = '#2b140733';
        c.fillRect(i * 85.33 + random() * 80, random() * 400, 2, 40 + random() * 200);
      }
    }
    const beam = (x, y, w, ht) => both(c, h, '#6e451f', 215, t => t.fillRect(x, y, w, ht));
    beam(0, 0, 512, 56); beam(0, 456, 512, 56); beam(0, 0, 56, 512); beam(456, 0, 56, 512);
    for (const t of [c, h]) {
      t.strokeStyle = t === c ? '#6e451f' : '#d0d0d0';
      t.lineWidth = 52;
      t.beginPath(); t.moveTo(40, 472); t.lineTo(472, 40); t.stroke();
    }
    for (const x of [28, 484]) for (const y of [28, 484]) both(c, h, '#3b3b3b', 250, t => { t.beginPath(); t.arc(x, y, 7, 0, 7); t.fill(); });
  });

  // Marken: sand med stenplattor
  const ground = surface(1024, (c, h, random) => {
    both(c, h, '#bda57a', 130, t => t.fillRect(0, 0, 1024, 1024));
    for (let i = 0; i < 260; i++) {
      c.fillStyle = random() < 0.5 ? '#9c845c30' : '#d6c29a30';
      c.beginPath();
      c.arc(random() * 1024, random() * 1024, 8 + random() * 60, 0, 7);
      c.fill();
    }
    for (let i = 0; i < 140; i++) {
      const x = random() * 960, y = random() * 960, w = 25 + random() * 55, ht = 20 + random() * 40;
      both(c, h, `hsl(36 ${22 + random() * 12}% ${52 + random() * 12}%)`, 158, t => { t.beginPath(); t.roundRect(x, y, w, ht, 12); t.fill(); });
    }
    for (let i = 0; i < 900; i++) {
      const x = random() * 1024, y = random() * 1024, r = 1 + random() * 4;
      both(c, h, `hsl(34 20% ${35 + random() * 35}%)`, 220, t => { t.beginPath(); t.arc(x, y, r, 0, 7); t.fill(); });
    }
  }, { repeat: [width / 12, depth / 12], strength: 2, roughness: 0.95 });

  const site = letter => {
    const canvas = canvasOf(512), c = canvas.getContext('2d');
    c.strokeStyle = c.fillStyle = '#a92d1c';
    c.lineWidth = 16;
    c.setLineDash([48, 24]);
    c.strokeRect(16, 16, 480, 480);
    c.font = 'bold 300px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(letter, 256, 272);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshStandardMaterial({ map, transparent: true, opacity: 0.85, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2 });
  };

  return {
    walls: [stones(34, 54), stones(29, 49), plaster(36), plaster(24)],
    crate, ground, sites: { A: site('A'), B: site('B') }
  };
}

// ---------- Soldater ----------
const capsule = (radius, length) => new THREE.CapsuleGeometry(radius, length, 6, 14);

function limb(parent, from, to, radius, mat) {
  const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
  const mesh = shape(capsule(radius, a.distanceTo(b)), mat, parent);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.sub(a).normalize());
  return mesh;
}

export function createSoldier(team) {
  const cloth = material(team === 'attack' ? '#7d663f' : '#35465f', { roughness: 0.95 });
  const gear = material(team === 'attack' ? '#362b1b' : '#1a2433', { roughness: 0.8 });
  const band = material(team === 'attack' ? '#e8941f' : '#3f86f0', { emissive: team === 'attack' ? '#6b3b00' : '#0a2a70' });
  const skin = material('#bd8763', { roughness: 0.7 });
  const dark = material('#17181a', { metalness: 0.5, roughness: 0.45 });
  const box = (w, h, d) => new RoundedBoxGeometry(w, h, d, 3, Math.min(w, h, d) * 0.3);
  const group = new THREE.Group();

  const legs = [-0.15, 0.15].map(x => {
    const hip = new THREE.Group(), knee = new THREE.Group();
    hip.position.set(x, 0.9, 0);
    limb(hip, [0, 0, 0], [0, -0.4, 0], 0.11, cloth);
    knee.position.y = -0.42;
    limb(knee, [0, 0, 0], [0, -0.36, 0], 0.09, cloth);
    shape(box(0.19, 0.14, 0.34), dark, knee, 0, -0.41, 0.06);
    shape(box(0.17, 0.14, 0.08), gear, knee, 0, -0.02, 0.09);
    hip.add(knee);
    group.add(hip);
    return { hip, knee };
  });

  shape(box(0.42, 0.2, 0.28), gear, group, 0, 0.93, 0);
  limb(group, [0, 1.05, 0], [0, 1.36, 0.01], 0.19, cloth).scale.z = 0.75;
  shape(box(0.48, 0.42, 0.34), gear, group, 0, 1.24, 0.01);
  [-0.14, 0, 0.14].forEach(x => shape(box(0.11, 0.16, 0.08), cloth, group, x, 1.1, 0.2));
  shape(box(0.34, 0.36, 0.16), cloth, group, 0, 1.25, -0.23);

  // Armarna håller vapnet
  limb(group, [-0.27, 1.42, 0], [-0.3, 1.13, 0.14], 0.075, cloth);
  limb(group, [-0.3, 1.13, 0.14], [0.02, 1.21, 0.62], 0.062, cloth);
  limb(group, [0.27, 1.42, 0], [0.3, 1.12, 0.05], 0.075, cloth);
  limb(group, [0.3, 1.12, 0.05], [0.12, 1.16, 0.36], 0.062, cloth);
  [[0.02, 1.21, 0.62], [0.12, 1.16, 0.36]].forEach(p => shape(box(0.09, 0.09, 0.11), dark, group, ...p));
  [-0.29, 0.29].forEach(x => shape(new THREE.TorusGeometry(0.08, 0.02, 8, 20), band, group, x, 1.33, 0.04).rotation.x = Math.PI / 2.4);

  limb(group, [0, 1.45, 0], [0, 1.55, 0], 0.07, skin);
  shape(new THREE.SphereGeometry(0.15, 24, 18), skin, group, 0, 1.68, 0.01).scale.set(0.95, 1.08, 1);
  shape(new THREE.SphereGeometry(0.185, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.52), gear, group, 0, 1.71, 0);
  shape(new THREE.TorusGeometry(0.18, 0.016, 8, 28), gear, group, 0, 1.71, 0).rotation.x = Math.PI / 2;
  shape(box(0.24, 0.065, 0.04), dark, group, 0, 1.7, 0.15);
  if (team === 'attack') shape(new THREE.SphereGeometry(0.153, 20, 12, 0, Math.PI * 2, Math.PI * 0.56, Math.PI * 0.44), gear, group, 0, 1.68, 0.012);

  // Utrustning: knä- och axelskydd, kroppsskydd med fickor, ryggsäck, handskar, skyddsglasögon och hjälmdetaljer
  const plate = material(team === 'attack' ? '#4a3a24' : '#232f42', { roughness: 0.6, metalness: 0.25 });
  const strap = material('#101112', { roughness: 0.9 });
  const lens = material('#0c1c26', { metalness: 0.9, roughness: 0.08, emissive: team === 'attack' ? '#3a2200' : '#00203a', emissiveIntensity: 0.8 });
  legs.forEach(({ knee }) => {
    shape(box(0.17, 0.15, 0.1), plate, knee, 0, 0.02, 0.1);
    shape(box(0.15, 0.2, 0.08), plate, knee, 0, -0.2, 0.09);
  });
  [-0.29, 0.29].forEach(x => {
    shape(new THREE.SphereGeometry(0.11, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), plate, group, x, 1.44, 0).rotation.z = x < 0 ? 0.5 : -0.5;
    shape(box(0.1, 0.1, 0.11), strap, group, x, 1.12, x < 0 ? 0.14 : 0.05); // handskar
  });
  shape(box(0.38, 0.4, 0.07), plate, group, 0, 1.26, 0.2); // bröstplatta
  shape(box(0.38, 0.05, 0.075), band, group, 0, 1.4, 0.2);
  [-0.12, 0.12].forEach(x => {
    shape(box(0.12, 0.14, 0.07), strap, group, x, 1.12, 0.24);
    shape(box(0.12, 0.03, 0.075), cloth, group, x, 1.19, 0.24);
  });
  shape(box(0.2, 0.1, 0.07), strap, group, 0, 1.3, 0.25);
  shape(box(0.46, 0.06, 0.3), strap, group, 0, 1.0, 0.01); // bälte
  [-0.2, 0.2].forEach(x => shape(box(0.09, 0.15, 0.09), strap, group, x, 0.95, 0.16));
  shape(box(0.3, 0.38, 0.14), gear, group, 0, 1.22, -0.34); // ryggsäck
  shape(new THREE.CylinderGeometry(0.07, 0.07, 0.32, 14), cloth, group, 0, 1.0, -0.38).rotation.z = Math.PI / 2;
  shape(box(0.29, 0.14, 0.05), strap, group, 0, 1.28, 0.2 + 0.08);
  shape(box(0.26, 0.07, 0.06), lens, group, 0, 1.7, 0.16); // glasögon
  shape(new THREE.TorusGeometry(0.17, 0.012, 6, 24), strap, group, 0, 1.69, 0).rotation.x = Math.PI / 2;
  shape(box(0.1, 0.07, 0.1), dark, group, 0, 1.83, 0.1); // hjälmfäste
  shape(box(0.3, 0.025, 0.1), gear, group, 0, 1.73, 0.17); // skärm
  shape(box(0.1, 0.07, 0.01), band, group, 0.15, 1.76, 0.12); // lagets märke

  group.userData.hold = type => { // byter vapnet soldaten håller i
    const old = group.userData.weapon;
    if (old) {
      group.remove(old);
      old.traverse(part => { part.geometry?.dispose(); part.material?.dispose(); });
    }
    const weapon = createViewWeapon(type, false);
    weapon.position.set(0.07, 1.24, type === 'knife' || WEAPONS[type].nade ? 0.66 : 0.5);
    weapon.rotation.y = Math.PI;
    weapon.scale.setScalar(1.05);
    group.userData.weapon = weapon;
    group.userData.type = type;
    group.add(weapon);
  };
  group.userData.hold('rifle');

  group.userData.legs = legs;
  return group;
}

// ---------- Vapen ----------
// Formerna ritas från sidan (profiles.js) och ges tjocklek, så de får riktiga silhuetter.
function extrude(points, thickness, mat, parent) {
  const outline = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
  const bevel = Math.min(0.008, thickness * 0.3);
  const geometry = new THREE.ExtrudeGeometry(outline, { depth: thickness - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 8 });
  geometry.translate(0, 0, -(thickness - bevel * 2) / 2);
  geometry.rotateY(-Math.PI / 2); // profilens z går bakåt-framåt längs pipan
  return shape(geometry, mat, parent, 0, 0, 0, false);
}

export function createViewWeapon(type, hands = true) {
  const profile = PROFILES[type];
  const mats = {
    metal: material('#4a4f58', { metalness: 0.75, roughness: 0.34 }),
    black: material('#1d1f23', { metalness: 0.45, roughness: 0.5 }),
    wood: material('#6e4524', { roughness: 0.6 })
  };
  const group = new THREE.Group();
  for (const part of profile.parts) {
    const mesh = extrude(part.points, part.thickness, mats[part.material], group);
    if (part.paint) mesh.userData.paint = mesh.material;
  }
  const tube = (z, y, radius, length, mat) => {
    const mesh = shape(new THREE.CylinderGeometry(radius, radius, length, 20), mat, group, 0, y, z, false);
    mesh.rotation.x = Math.PI / 2;
    return mesh;
  };
  for (const [z, y, radius, length] of profile.tubes) tube(z, y, radius, length, mats.black);
  if (type === 'sniper') {
    for (const z of [-0.2, 0.09]) {
      const lens = shape(new THREE.CircleGeometry(0.036, 24), material('#4aa3d8', { metalness: 1, roughness: 0.05 }), group, 0, 0.13, z, false);
      if (z < 0) lens.rotation.y = Math.PI;
    }
  }
  if (profile.rail) for (let i = 0; i < 7; i++) block(0, profile.rail[1], profile.rail[0] - i * 0.024, 0.04, 0.008, 0.01, mats.black, group, false);
  if (WEAPONS[type].nade) { // granatens kropp
    const color = { he: '#47552f', flash: '#8e969e', smoke: '#56606a' }[type];
    const body = material(color, { metalness: 0.45, roughness: 0.5 });
    const shell = shape(type === 'he' ? new THREE.SphereGeometry(0.062, 24, 18) : new THREE.CylinderGeometry(0.042, 0.042, 0.12, 24), body, group, 0, 0, 0, false);
    if (type !== 'he') shape(new THREE.TorusGeometry(0.043, 0.006, 8, 28), material(type === 'flash' ? '#3f86f0' : '#d9d9d9'), group, 0, 0.02, 0, false).rotation.x = Math.PI / 2;
    shell.userData.body = true;
    group.children.filter(child => child !== shell && child.geometry.type === 'CylinderGeometry' && !child.userData.body).forEach(child => { child.visible = false; });
  }

  if (hands) {
    const glove = material('#2a2723', { roughness: 0.75 }), sleeve = material('#7d6540', { roughness: 0.95 });
    const hand = (x, y, z) => {
      shape(new RoundedBoxGeometry(0.085, 0.085, 0.11, 3, 0.03), glove, group, x, y, z, false);
      for (let i = 0; i < 3; i++) limb(group, [x - 0.045, y + 0.025 - i * 0.028, z - 0.01], [x + 0.045, y + 0.02 - i * 0.028, z - 0.05], 0.014, glove).castShadow = false;
    };
    const [gz, gy] = profile.grip;
    hand(0.008, gy, gz);
    limb(group, [0.02, gy - 0.03, gz + 0.07], [0.16, gy - 0.2, gz + 0.4], 0.055, sleeve).castShadow = false;
    if (profile.support) {
      const [sz, sy] = profile.support;
      hand(-0.012, sy, sz);
      limb(group, [-0.04, sy - 0.04, sz + 0.05], [-0.22, sy - 0.2, gz + 0.25], 0.052, sleeve).castShadow = false;
    }
  }
  group.userData.muzzle = profile.muzzle;
  return group;
}

// Skin: måla om vapnets större delar.
export function applySkin(weapon, skin) {
  let paint = null;
  if (skin) {
    const canvas = canvasOf(256), c = canvas.getContext('2d');
    c.fillStyle = skin.colors[0];
    c.fillRect(0, 0, 256, 256);
    c.fillStyle = skin.colors[1];
    for (let x = -256; x < 256; x += 80) {
      c.beginPath(); c.moveTo(x, 256); c.lineTo(x + 44, 256); c.lineTo(x + 300, 0); c.lineTo(x + 256, 0); c.fill();
    }
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(4, 4);
    paint = material('#ffffff', { map, metalness: 0.55, roughness: 0.25 });
  }
  weapon.children.forEach(mesh => { if (mesh.userData.paint) mesh.material = paint || mesh.userData.paint; });
}

export function createFlash() {
  const canvas = canvasOf(128), c = canvas.getContext('2d');
  const glow = c.createRadialGradient(64, 64, 0, 64, 64, 60);
  glow.addColorStop(0, '#ffffff');
  glow.addColorStop(0.3, '#ffd36bdd');
  glow.addColorStop(1, '#ff7a0000');
  c.fillStyle = glow;
  c.beginPath();
  for (let i = 0; i < 14; i++) {
    const angle = i / 14 * Math.PI * 2, r = i % 2 ? 22 : 62;
    c.lineTo(64 + Math.cos(angle) * r, 64 + Math.sin(angle) * r);
  }
  c.fill();
  const flash = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.24), new THREE.MeshBasicMaterial({
    color: new THREE.Color(3, 2.4, 1.6), map: new THREE.CanvasTexture(canvas), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
  }));
  return flash;
}

// ---------- Världen ----------
export function createWorld(scene, map, cell, materials) {
  const width = map[0].length * cell, depth = map.length * cell;
  const random = seeded(77);
  block(width / 2, -0.5, depth / 2, width, 1, depth, materials.ground, scene).castShadow = false;
  const outside = block(width / 2, -0.62, depth / 2, width * 4, 1, depth * 4, material('#a58f68'), scene, false);
  outside.receiveShadow = true;

  const stone = material('#8d7657'), wood = material('#5b3b1f'), iron = material('#2f3134', { metalness: 0.7, roughness: 0.45 });
  const cloths = ['#a8392c', '#2f6f73', '#c9942e'].map(color => material(color, { side: THREE.DoubleSide, roughness: 1 }));
  const sack = material('#9c8a63', { roughness: 1 }), clay = material('#a9603a');
  const steel = [material('#4e6b57', { metalness: 0.55, roughness: 0.5 }), material('#8a3b2c', { metalness: 0.55, roughness: 0.5 })];
  const barrel = new THREE.CylinderGeometry(0.4, 0.4, 1.15, 28);
  const ring = new THREE.TorusGeometry(0.405, 0.025, 8, 32);
  const bag = new THREE.CapsuleGeometry(0.17, 0.4, 6, 12);
  const pot = new THREE.LatheGeometry([[0, 0], [0.18, 0.02], [0.3, 0.25], [0.26, 0.5], [0.13, 0.62], [0.17, 0.7]].map(p => new THREE.Vector2(...p)), 24);
  const crateShape = new RoundedBoxGeometry(cell, 2.5, cell, 3, 0.06);

  // Smuts längs väggfoten och mörkare golv invid väggen (ger känslan av ljus som inte når in i hörnen)
  const grimeMap = (() => {
    const canvas = canvasOf(256), c = canvas.getContext('2d');
    const fade = c.createLinearGradient(0, 256, 0, 0);
    fade.addColorStop(0, '#0e0904f0');
    fade.addColorStop(0.35, '#2a1c0e88');
    fade.addColorStop(1, '#2a1c0e00');
    c.fillStyle = fade;
    c.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 26; i++) { // rinnande fläckar
      const x = random() * 256, length = 40 + random() * 150;
      const streak = c.createLinearGradient(0, 256 - length, 0, 256);
      streak.addColorStop(0, '#20140a00');
      streak.addColorStop(1, '#20140a' + (28 + Math.floor(random() * 40)).toString(16));
      c.fillStyle = streak;
      c.fillRect(x, 256 - length, 3 + random() * 9, length);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  })();
  const shadowMap = (() => {
    const canvas = canvasOf(128), c = canvas.getContext('2d');
    const fade = c.createLinearGradient(0, 0, 0, 128);
    fade.addColorStop(0, '#000000a6');
    fade.addColorStop(0.5, '#00000040');
    fade.addColorStop(1, '#00000000');
    c.fillStyle = fade;
    c.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(canvas);
  })();
  const overlay = map_ => new THREE.MeshBasicMaterial({ map: map_, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const grime = overlay(grimeMap), floorShade = overlay(shadowMap);
  const grimePlane = new THREE.PlaneGeometry(cell, 2.4), floorPlane = new THREE.PlaneGeometry(cell, 1.3);

  // Väggarna ritas i klump (instanser) så att det går snabbt.
  const groups = new Map();
  const place = (mat, x, y, z, w, h, d) => {
    if (!groups.has(mat)) groups.set(mat, []);
    groups.get(mat).push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(w, h, d)));
  };

  map.forEach((row, z) => [...row].forEach((c, x) => {
    const px = (x + 0.5) * cell, pz = (z + 0.5) * cell;
    if (c === 'x') shape(crateShape, materials.crate, scene, px, 1.25, pz);
    if (c !== '#') return;
    const kind = (Math.floor(x / 4) + Math.floor(z / 3)) % 4;
    // Väggar som gränsar till gångarna är 4 m, massan bakom är hus i olika höjd.
    const edge = [-1, 0, 1].some(dz => [-1, 0, 1].some(dx => !'#'.includes(map[z + dz]?.[x + dx] ?? '#')));
    const height = edge ? 4 : 4 + Math.floor(random() * 3) * 0.9;
    place(materials.walls[kind], px, height / 2, pz, cell, height, cell);
    place(stone, px, height + 0.1, pz, cell + 0.16, 0.2, cell + 0.16);
    place(stone, px, 0.17, pz, cell + 0.1, 0.34, cell + 0.1);

    // Detaljer mot öppna sidor. De sticker bara ut lite, så att man inte fastnar.
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const open = map[z + dz]?.[x + dx];
      if (!open || '#x'.includes(open)) continue;
      const side = new THREE.Group();
      side.position.set(px + dx * cell / 2, 0, pz + dz * cell / 2);
      side.rotation.y = Math.atan2(dx, dz);
      scene.add(side);
      const wash = shape(grimePlane, grime, side, 0, 1.2, 0.012, false);
      wash.scale.x = 1.002;
      const shade = shape(floorPlane, floorShade, side, 0, 0.02, 0.65, false);
      shade.rotation.x = -Math.PI / 2;
      const choice = random();
      if (choice < 0.09) { // fönsterlucka
        block(0, 2.4, 0.03, 1.1, 1.2, 0.08, wood, side);
        block(0, 3.08, 0.07, 1.35, 0.14, 0.18, stone, side);
        block(0, 1.72, 0.07, 1.35, 0.12, 0.2, stone, side);
        [-0.3, 0, 0.3].forEach(bx => block(bx, 2.4, 0.09, 0.05, 1.15, 0.04, iron, side));
      } else if (choice < 0.16) { // takbjälkar
        [-0.9, 0, 0.9].forEach(bx => block(bx, 3.55, 0.2, 0.18, 0.2, 0.45, wood, side));
      } else if (choice < 0.2) { // markis
        const awning = shape(new THREE.PlaneGeometry(2.3, 0.9), cloths[x % 3], side, 0, 3.05, 0.36);
        awning.rotation.x = -Math.PI / 2 + 0.45;
      } else if (choice < 0.24) { // tunna
        shape(barrel, steel[z % 2], side, 0.8, 0.58, 0.42);
        [0.25, 0.9].forEach(y => shape(ring, iron, side, 0.8, y, 0.42).rotation.x = Math.PI / 2);
      } else if (choice < 0.28) { // sandsäckar
        for (const [bx, by] of [[-0.6, 0.17], [0, 0.17], [0.6, 0.17], [-0.3, 0.45], [0.3, 0.45]]) {
          shape(bag, sack, side, bx, by, 0.2).rotation.z = Math.PI / 2;
        }
      } else if (choice < 0.31) { // lerkrukor
        shape(pot, clay, side, -0.8, 0, 0.32);
        shape(pot, clay, side, -0.35, 0, 0.26).scale.setScalar(0.65);
      }
    }
  }));

  for (const [mat, matrices] of groups) {
    const mesh = new THREE.InstancedMesh(cube, mat, matrices.length);
    matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
  }

  // Valv över några av gångarna: [x, z, bredd i rutor, längs x?]
  for (const [x, z, span, alongX] of [[18, 10, 2, true], [18, 19, 2, true], [14, 27, 2, true], [25, 14, 4, true], [1, 38, 3, true], [18, 29, 3, true], [19, 36, 6, true]]) {
    const length = span * cell, px = (x + (alongX ? span / 2 : 0.5)) * cell, pz = (z + (alongX ? 0.5 : span / 2)) * cell;
    block(px, 3.75, pz, alongX ? length : 0.7, 0.7, alongX ? 0.7 : length, materials.walls[2], scene);
    block(px, 4.18, pz, alongX ? length : 0.9, 0.16, alongX ? 0.9 : length, stone, scene);
    for (const side of [-1, 1]) {
      const bx = alongX ? px + side * (length / 2 - 0.2) : px, bz = alongX ? pz : pz + side * (length / 2 - 0.2);
      block(bx, 3.15, bz, 0.5, 0.5, 0.5, stone, scene);
    }
  }

  for (const letter of 'AB') {
    const tiles = [];
    map.forEach((row, z) => [...row].forEach((c, x) => { if (c === letter) tiles.push([x, z]); }));
    const xs = tiles.map(t => t[0]), zs = tiles.map(t => t[1]);
    const w = (Math.max(...xs) - Math.min(...xs) + 1) * cell, d = (Math.max(...zs) - Math.min(...zs) + 1) * cell;
    const mark = shape(new THREE.PlaneGeometry(w, d), materials.sites[letter], scene, Math.min(...xs) * cell + w / 2, 0.012, Math.min(...zs) * cell + d / 2, false);
    mark.rotation.x = -Math.PI / 2;
    mark.receiveShadow = true;
  }

  // Målade skyltar på väggarna, så att man hittar: [ruta x, ruta z, riktning mot gången, text]
  const sign = (text, color) => {
    const canvas = canvasOf(256), c = canvas.getContext('2d');
    c.font = `900 ${text.length > 2 ? 52 : 190}px sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = color;
    c.fillText(text, 128, 132, 240);
    if (text.length < 2) { c.strokeStyle = color; c.lineWidth = 12; c.beginPath(); c.arc(128, 128, 112, 0, Math.PI * 2); c.stroke(); }
    else { c.fillRect(30, 172, 196, 8); }
    const map_ = new THREE.CanvasTexture(canvas);
    map_.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshStandardMaterial({ map: map_, transparent: true, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2 });
  };
  const marks = { A: sign('A', '#b3321f'), B: sign('B', '#b3321f') };
  // Sätter en skylt på den vägg som ligger närmast en öppen ruta.
  const hang = (cx, cz, mat, size) => {
    for (let reach = 1; reach < 9; reach++) {
      for (const [dx, dz] of [[0, -1], [-1, 0], [1, 0], [0, 1]]) {
        if (map[cz + dz * reach]?.[cx + dx * reach] !== '#') continue;
        const mesh = shape(new THREE.PlaneGeometry(size, size), mat, scene,
          (cx + 0.5 + dx * (reach - 0.5)) * cell - dx * 0.06, 2.45, (cz + 0.5 + dz * (reach - 0.5)) * cell - dz * 0.06, false);
        mesh.rotation.y = Math.atan2(-dx, -dz);
        return;
      }
    }
  };
  hang(3, 18, marks.A, 2.4);
  hang(8, 15, marks.A, 2.4);
  hang(14, 40, marks.B, 2.4);
  hang(22, 38, marks.B, 2.4);
  for (const [cx, cz, text] of [[15, 1, 'CT'], [15, 47, 'T'], [19, 20, 'KANALEN'], [19, 28, 'MITTEN'], [15, 27, 'FICKAN'], [4, 23, 'TILL A'], [22, 33, 'TILL B'], [28, 20, 'HÖGER'], [3, 40, 'VÄNSTER'], [10, 5, 'GÅRDEN']]) {
    hang(cx, cz, sign(text.padEnd(3, ' '), '#3d2a18'), 2.6);
  }

  // Linor med tygvimplar tvärs över gångarna
  const rope = material('#2a2018');
  for (const [x, z, span, alongX] of [[18, 14, 2, true], [25, 22, 4, true], [14, 31, 2, true], [1, 32, 3, true], [1, 23, 7, true], [4, 3, 6, true]]) {
    const length = span * cell, px = (x + (alongX ? span / 2 : 0.5)) * cell, pz = (z + (alongX ? 0.5 : span / 2)) * cell;
    block(px, 4.35, pz, alongX ? length : 0.025, 0.025, alongX ? 0.025 : length, rope, scene, false);
    for (let i = 1; i < span * 3; i++) {
      const offset = i / (span * 3) * length - length / 2;
      const flag = shape(new THREE.PlaneGeometry(0.42, 0.55), cloths[i % 3], scene, px + (alongX ? offset : 0), 4.05, pz + (alongX ? 0 : offset));
      flag.rotation.set((random() - 0.5) * 0.4, alongX ? 0 : Math.PI / 2, (random() - 0.5) * 0.25);
    }
  }

  // Staden utanför muren: hus, kupoler, torn och palmer
  const houses = materials.walls.slice(2);
  const glass = material('#2c4154', { metalness: 0.8, roughness: 0.15 });
  const trunk = material('#6d5235'), leaf = material('#4f7a34', { side: THREE.DoubleSide });
  for (let i = 0; i < 44; i++) {
    const horizontal = i < 24, along = (horizontal ? i % 12 : i % 10) / (horizontal ? 11 : 9), far = i % 2;
    const sideways = horizontal ? (i < 12 ? -1 : 1) : (i < 34 ? -1 : 1);
    const px = horizontal ? along * width : (sideways < 0 ? -9 - far * 5 : width + 9 + far * 5);
    const pz = horizontal ? (sideways < 0 ? -9 - far * 5 : depth + 9 + far * 5) : along * depth;
    const height = 6 + random() * 8;
    block(px, height / 2, pz, 5.6, height, 5.6, houses[i % 2], scene);
    block(px, height + 0.15, pz, 6, 0.3, 6, stone, scene);
    if (i % 5 === 0) shape(new THREE.SphereGeometry(2.2, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), material(i % 10 ? '#d8c9a5' : '#4f8f8a', { roughness: 0.45 }), scene, px, height + 0.3, pz);
    for (let y = 5; y < height - 1; y += 2.3) {
      for (const offset of [-1.4, 1.4]) {
        if (horizontal) block(px + offset, y, pz - sideways * 2.83, 0.9, 1.25, 0.08, glass, scene, false);
        else block(px - sideways * 2.83, y, pz + offset, 0.08, 1.25, 0.9, glass, scene, false);
      }
    }
  }
  const frond = new THREE.ConeGeometry(0.5, 3.2, 4);
  frond.translate(0, 1.6, 0);
  for (const [px, pz] of [[-3.5, 6], [-3.5, depth - 8], [width + 3.5, 10], [width + 3.5, depth - 14], [12, -3.5], [width - 14, -3.5], [20, depth + 3.5], [width - 22, depth + 3.5]]) {
    shape(new THREE.CylinderGeometry(0.16, 0.3, 8, 10), trunk, scene, px, 4, pz);
    for (let i = 0; i < 9; i++) {
      const blade = shape(frond, leaf, scene, px, 8, pz);
      blade.scale.z = 0.12;
      blade.rotation.set(0, i / 9 * Math.PI * 2, 1.75 + (i % 2) * 0.25, 'YXZ');
    }
  }
}
