// Texturer och 3D-modeller, byggda i koden.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const cube = new THREE.BoxGeometry(1, 1, 1);
const material = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...extra });

export function block(x, y, z, w, h, d, mat, parent, shadow = true) {
  const mesh = new THREE.Mesh(cube, mat);
  mesh.position.set(x, y, z);
  mesh.scale.set(w, h, d);
  mesh.castShadow = mesh.receiveShadow = shadow;
  parent.add(mesh);
  return mesh;
}

function texture(draw, repeatX = 1, repeatY = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const c = canvas.getContext('2d');
  draw(c);
  // lite korn så ytorna inte ser platta ut
  for (let i = 0; i < 5000; i++) {
    c.fillStyle = Math.random() < 0.5 ? '#0001' : '#fff1';
    c.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeatX, repeatY);
  map.anisotropy = 4;
  return map;
}

export function createMaterials(width, depth) {
  const bricks = tint => texture(c => {
    c.fillStyle = '#8f7a5a';
    c.fillRect(0, 0, 256, 256);
    for (let row = 0; row < 6; row++) {
      for (let i = -1; i < 3; i++) {
        c.fillStyle = `hsl(${tint} 38% ${55 + Math.random() * 12}%)`;
        c.fillRect(i * 96 + (row % 2) * 48 + 2, row * 43 + 2, 92, 39);
      }
    }
  });
  const crate = texture(c => {
    c.fillStyle = '#8a5a2e';
    c.fillRect(0, 0, 256, 256);
    c.strokeStyle = '#4d2f15';
    c.lineWidth = 4;
    for (let x = 0; x <= 256; x += 42) c.strokeRect(x, 0, 42, 256);
    c.lineWidth = 26;
    c.strokeRect(13, 13, 230, 230);
    c.beginPath(); c.moveTo(20, 236); c.lineTo(236, 20); c.stroke();
  });
  const sand = texture(c => {
    c.fillStyle = '#b29c74';
    c.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 90; i++) {
      c.fillStyle = Math.random() < 0.5 ? '#8f7b5955' : '#cbb89055';
      c.beginPath();
      c.arc(Math.random() * 256, Math.random() * 256, Math.random() * 9, 0, 7);
      c.fill();
    }
  }, width / 6, depth / 6);
  const site = letter => texture(c => {
    c.fillStyle = '#a8947066';
    c.fillRect(0, 0, 256, 256);
    c.strokeStyle = c.fillStyle = '#b0311f';
    c.lineWidth = 12;
    c.strokeRect(12, 12, 232, 232);
    c.font = 'bold 150px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(letter, 128, 136);
  });

  return {
    walls: [material('#ffffff', { map: bricks(36) }), material('#ffffff', { map: bricks(30) })],
    crate: material('#ffffff', { map: crate }),
    ground: material('#ffffff', { map: sand }),
    sites: { A: material('#ffffff', { map: site('A') }), B: material('#ffffff', { map: site('B') }) }
  };
}

export function sky() {
  const map = texture(c => {
    const g = c.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#4f86c6');
    g.addColorStop(0.5, '#c3daec');
    g.addColorStop(1, '#d8c9a8');
    c.fillStyle = g;
    c.fillRect(0, 0, 256, 256);
  });
  map.mapping = THREE.EquirectangularReflectionMapping;
  return map;
}

const rounded = new RoundedBoxGeometry(1, 1, 1, 3, 0.22);
function soft(x, y, z, w, h, d, mat, parent, shadow = true) {
  const mesh = block(x, y, z, w, h, d, mat, parent, shadow);
  mesh.geometry = rounded;
  return mesh;
}
const round = new THREE.CylinderGeometry(0.5, 0.5, 1, 16);
function tube(x, y, z, radius, length, mat, parent) {
  const mesh = block(x, y, z, radius * 2, length, radius * 2, mat, parent, false);
  mesh.geometry = round;
  mesh.rotation.x = Math.PI / 2;
  return mesh;
}

export function createSoldier(team) {
  const uniform = material(team === 'attack' ? '#8b6b3d' : '#33455f');
  const vest = material(team === 'attack' ? '#4a3a22' : '#1c2533');
  const band = material(team === 'attack' ? '#e08a1e' : '#3b7be0');
  const skin = material('#c89470'), dark = material('#1b1b1d', { metalness: 0.5, roughness: 0.5 });
  const group = new THREE.Group();

  const legs = [-0.17, 0.17].map(x => {
    const leg = new THREE.Group();
    leg.position.set(x, 0.85, 0);
    soft(0, -0.38, 0, 0.25, 0.75, 0.28, uniform, leg);
    soft(0, -0.77, 0.05, 0.27, 0.16, 0.4, dark, leg);
    group.add(leg);
    return leg;
  });
  soft(0, 1.18, 0, 0.62, 0.68, 0.34, uniform, group);
  soft(0, 1.2, 0.02, 0.66, 0.46, 0.42, vest, group);
  [-0.18, 0, 0.18].forEach(x => soft(x, 1.06, 0.25, 0.13, 0.18, 0.07, uniform, group));
  [-0.4, 0.4].forEach(x => {
    soft(x, 1.3, 0.1, 0.16, 0.4, 0.2, uniform, group).rotation.x = -0.5;
    soft(x * 0.75, 1.15, 0.36, 0.15, 0.15, 0.38, uniform, group).rotation.y = x < 0 ? 0.35 : -0.35;
    soft(x, 1.42, 0, 0.18, 0.09, 0.22, band, group);
  });
  const head = soft(0, 1.69, 0, 0.3, 0.32, 0.3, skin, group);
  head.geometry = new THREE.SphereGeometry(0.5, 20, 16);
  soft(0, 1.51, 0, 0.14, 0.1, 0.14, skin, group);
  soft(0, 1.84, -0.01, 0.38, 0.16, 0.38, vest, group);
  [-0.07, 0.07].forEach(x => soft(x, 1.72, 0.155, 0.05, 0.03, 0.01, dark, group));
  soft(0.08, 1.2, 0.55, 0.11, 0.15, 0.6, dark, group);
  soft(0.08, 1.23, 0.98, 0.05, 0.05, 0.32, dark, group);
  soft(0.08, 1.04, 0.55, 0.08, 0.2, 0.12, dark, group);

  // Extra tactical equipment: helmet shell, visor, face cover and plate pouches.
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.23, 24, 18), vest);
  helmet.position.set(0, 1.88, -0.015);
  helmet.scale.set(1, 0.72, 1.08);
  helmet.castShadow = true;
  group.add(helmet);
  const helmetBand = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.022, 8, 24), dark);
  helmetBand.position.set(0, 1.83, 0);
  helmetBand.rotation.x = Math.PI / 2;
  group.add(helmetBand);
  [-0.075, 0.075].forEach(x => {
    soft(x, 1.77, 0.235, 0.09, 0.065, 0.035, dark, group);
    soft(x, 1.775, 0.255, 0.065, 0.035, 0.012, new THREE.MeshPhysicalMaterial({ color: '#294354', metalness: 0.55, roughness: 0.16, clearcoat: 0.8 }), group);
  });
  soft(0, 1.63, 0.2, 0.27, 0.17, 0.15, dark, group);
  soft(0, 1.56, 0.19, 0.2, 0.045, 0.08, uniform, group);
  [-0.2, 0, 0.2].forEach(x => {
    soft(x, 1.02, 0.27, 0.15, 0.19, 0.13, uniform, group);
    soft(x, 1.02, 0.342, 0.12, 0.035, 0.018, dark, group);
  });
  soft(0, 1.25, -0.24, 0.43, 0.52, 0.22, vest, group);
  soft(0, 1.53, -0.23, 0.3, 0.13, 0.2, uniform, group);
  [-0.4, 0.4].forEach(x => soft(x, 1.42, 0.02, 0.23, 0.24, 0.27, vest, group).rotation.z = x * 0.22);
  legs.forEach(leg => {
    soft(0, -0.42, 0.145, 0.29, 0.22, 0.09, vest, leg);
    soft(0, -0.67, -0.12, 0.25, 0.18, 0.09, dark, leg);
  });

  group.userData.legs = legs;
  return group;
}

// Vapnet som syns i din hand. Längre pipa och fler delar ju större vapen.
export function createViewWeapon(type) {
  const metal = material('#5a5f68', { metalness: 0.25, roughness: 0.4 });
  const black = material('#2e3036'), wood = material('#6b4323');
  const glove = material('#33302b'), sleeve = material('#8b6b3d');
  const group = new THREE.Group();
  const add = (x, y, z, w, h, d, mat) => soft(x, y, z, w, h, d, mat, group, false);
  const paint = mesh => { mesh.userData.paint = mesh.material; return mesh; };

  const length = { pistol: 0.28, smg: 0.45, rifle: 0.62, sniper: 0.72 }[type];
  paint(add(0, 0, 0, 0.08, 0.1, length, metal));
  tube(0, 0.015, -length / 2 - (type === 'pistol' ? 0.01 : 0.12), 0.019, type === 'pistol' ? 0.05 : 0.28, black, group);
  for (let i = 0; i < 6; i++) add(0, 0.052, length / 2 - 0.04 - i * 0.022, 0.084, 0.008, 0.008, black);
  add(0, -0.075, length / 2 - 0.17, 0.014, 0.014, 0.1, black);
  add(0, -0.11, length / 2 - 0.08, 0.06, 0.15, 0.08, black).rotation.x = -0.25;
  add(0, 0.066, -length / 2 + 0.03, 0.012, 0.03, 0.02, black);
  if (type !== 'pistol') {
    add(0, -0.13, -0.05, 0.05, type === 'sniper' ? 0.1 : 0.2, 0.09, black).rotation.x = 0.2;
    paint(add(0, -0.02, length / 2 + 0.13, 0.07, 0.12, 0.26, type === 'smg' ? black : wood));
    paint(add(0, -0.015, -length / 2 + 0.14, 0.095, 0.085, 0.22, type === 'smg' ? metal : wood));
    add(-0.02, -0.09, -length / 2 + 0.16, 0.09, 0.08, 0.12, glove);
    add(-0.14, -0.16, 0, 0.11, 0.11, 0.42, sleeve).rotation.y = -0.5;
  }
  if (type === 'sniper') {
    tube(0, 0.12, 0, 0.036, 0.34, black, group);
    tube(0, 0.12, -0.18, 0.048, 0.06, black, group);
    add(0, 0.07, 0, 0.02, 0.05, 0.1, metal);
  }
  // Detailed upper rail, iron sights, magazine base and muzzle brake.
  add(0, 0.065, -0.02, 0.045, 0.025, length * 0.82, black);
  add(0, 0.09, -length / 2 + 0.02, 0.035, 0.045, 0.035, metal);
  add(0, 0.085, length / 2 - 0.04, 0.045, 0.05, 0.04, metal);
  add(0.048, 0.018, -0.015, 0.012, 0.045, 0.13, black);
  add(0.048, -0.01, -0.015, 0.012, 0.018, 0.1, metal);
  add(0, -0.17, length / 2 - 0.15, 0.065, 0.2, 0.12, black);
  add(0, -0.23, length / 2 - 0.15, 0.055, 0.035, 0.1, metal);
  if (type === 'sniper') {
    add(0, 0.16, 0.02, 0.12, 0.06, 0.2, black);
    add(0, 0.16, -0.08, 0.09, 0.075, 0.06, metal);
  }
  add(0.01, -0.12, length / 2 - 0.05, 0.1, 0.11, 0.12, glove);
  add(0.09, -0.19, length / 2 + 0.16, 0.12, 0.12, 0.42, sleeve).rotation.set(0.3, 0.35, 0);
  group.userData.muzzle = -length / 2 - (type === 'pistol' ? 0.16 : 0.28);
  return group;
}

// Skin: måla om vapnets större delar med två färger i ränder.
export function applySkin(weapon, skin) {
  const material_ = skin && material('#ffffff', {
    metalness: 0.45, roughness: 0.3,
    map: texture(c => {
      c.fillStyle = skin.colors[0];
      c.fillRect(0, 0, 256, 256);
      c.fillStyle = skin.colors[1];
      for (let x = -256; x < 256; x += 90) {
        c.beginPath(); c.moveTo(x, 256); c.lineTo(x + 50, 256); c.lineTo(x + 306, 0); c.lineTo(x + 256, 0); c.fill();
      }
    })
  });
  weapon.children.forEach(mesh => {
    if (mesh.userData.paint) mesh.material = material_ || mesh.userData.paint;
  });
}

// Mynningsflamman: en stjärnformad låga.
export function createFlash() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const c = canvas.getContext('2d');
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
  const flash = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.22), new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(canvas), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
  }));
  return flash;
}

// Detaljer som bara är för syns skull: murkrön, socklar, tunnor och hus utanför kartan.
export function createDecorations(scene, map, cell) {
  const stone = material('#8d7657'), plaster = [material('#c7a97c'), material('#b58e68'), material('#d2bd94')];
  const glass = material('#31485c', { metalness: 0.6, roughness: 0.2 });
  const steel = [material('#4e6b57', { metalness: 0.5 }), material('#8a3b2c', { metalness: 0.5 })];
  const barrel = new THREE.CylinderGeometry(0.42, 0.42, 1.15, 18);

  map.forEach((row, z) => [...row].forEach((c, x) => {
    const px = (x + 0.5) * cell, pz = (z + 0.5) * cell;
    if (c !== '#') return;
    block(px, 4.08, pz, cell + 0.12, 0.16, cell + 0.12, stone, scene);
    block(px, 0.15, pz, cell + 0.08, 0.3, cell + 0.08, stone, scene);
    // en tunna tätt intill vissa väggar
    if ((x * 7 + z * 13) % 11 === 0 && map[z + 1]?.[x] === ' ') {
      const mesh = block(px + 0.9, 0.58, pz + cell / 2 + 0.05, 1, 1, 0.3, steel[(x + z) % 2], scene);
      mesh.geometry = barrel;
      mesh.scale.set(0.8, 1, 0.3);
    }
  }));

  const width = map[0].length * cell, depth = map.length * cell;
  for (let i = 0; i < 26; i++) {
    const along = (i % 13) / 12, side = i < 13 ? -1 : 1, height = 7 + (i * 5) % 9;
    const px = along * width, pz = side < 0 ? -9 : depth + 9;
    block(px, height / 2, pz, 6, height, 7, plaster[i % 3], scene, false);
    for (let y = 5; y < height - 1; y += 2.4) {
      [-1.6, 1.6].forEach(dx => block(px + dx, y, pz - side * 3.55, 1.1, 1.3, 0.1, glass, scene, false));
    }
  }
}
