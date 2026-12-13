// Texturer och 3D-modeller, byggda i koden.
import * as THREE from 'three';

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

export function createSoldier(team) {
  const uniform = material(team === 'attack' ? '#8b6b3d' : '#33455f');
  const vest = material(team === 'attack' ? '#4a3a22' : '#1c2533');
  const band = material(team === 'attack' ? '#e08a1e' : '#3b7be0');
  const skin = material('#c89470'), dark = material('#1b1b1d', { metalness: 0.5, roughness: 0.5 });
  const group = new THREE.Group();

  const legs = [-0.17, 0.17].map(x => {
    const leg = new THREE.Group();
    leg.position.set(x, 0.85, 0);
    block(0, -0.38, 0, 0.25, 0.75, 0.28, uniform, leg);
    block(0, -0.77, 0.05, 0.27, 0.16, 0.4, dark, leg);
    group.add(leg);
    return leg;
  });
  block(0, 1.18, 0, 0.62, 0.68, 0.34, uniform, group);
  block(0, 1.2, 0.02, 0.66, 0.46, 0.42, vest, group);
  [-0.18, 0, 0.18].forEach(x => block(x, 1.06, 0.25, 0.13, 0.18, 0.07, uniform, group));
  [-0.4, 0.4].forEach(x => {
    block(x, 1.3, 0.1, 0.16, 0.4, 0.2, uniform, group).rotation.x = -0.5;
    block(x * 0.75, 1.15, 0.36, 0.15, 0.15, 0.38, uniform, group).rotation.y = x < 0 ? 0.35 : -0.35;
    block(x, 1.42, 0, 0.18, 0.09, 0.22, band, group);
  });
  block(0, 1.69, 0, 0.3, 0.32, 0.3, skin, group);
  block(0, 1.84, -0.01, 0.38, 0.16, 0.38, vest, group);
  [-0.07, 0.07].forEach(x => block(x, 1.72, 0.155, 0.05, 0.03, 0.01, dark, group));
  block(0.08, 1.2, 0.55, 0.11, 0.15, 0.6, dark, group);
  block(0.08, 1.23, 0.98, 0.05, 0.05, 0.32, dark, group);
  block(0.08, 1.04, 0.55, 0.08, 0.2, 0.12, dark, group);

  group.userData.legs = legs;
  return group;
}

// Vapnet som syns i din hand. Längre pipa och fler delar ju större vapen.
export function createViewWeapon(type) {
  const metal = material('#5a5f68', { metalness: 0.25, roughness: 0.4 });
  const black = material('#2e3036'), wood = material('#6b4323');
  const glove = material('#33302b'), sleeve = material('#8b6b3d');
  const group = new THREE.Group();
  const add = (x, y, z, w, h, d, mat) => block(x, y, z, w, h, d, mat, group, false);

  const length = { pistol: 0.28, smg: 0.45, rifle: 0.62, sniper: 0.72 }[type];
  add(0, 0, 0, 0.08, 0.1, length, metal);
  add(0, 0.015, -length / 2 - 0.12, 0.035, 0.035, type === 'pistol' ? 0.04 : 0.28, black);
  add(0, -0.11, length / 2 - 0.08, 0.06, 0.15, 0.08, black).rotation.x = -0.25;
  add(0, 0.066, -length / 2 + 0.03, 0.012, 0.03, 0.02, black);
  if (type !== 'pistol') {
    add(0, -0.13, -0.05, 0.05, type === 'sniper' ? 0.1 : 0.2, 0.09, black).rotation.x = 0.2;
    add(0, -0.02, length / 2 + 0.13, 0.07, 0.12, 0.26, type === 'smg' ? black : wood);
    add(0, -0.015, -length / 2 + 0.14, 0.095, 0.085, 0.22, type === 'smg' ? metal : wood);
    add(-0.02, -0.09, -length / 2 + 0.16, 0.09, 0.08, 0.12, glove);
    add(-0.14, -0.16, 0, 0.11, 0.11, 0.42, sleeve).rotation.y = -0.5;
  }
  if (type === 'sniper') {
    add(0, 0.12, 0, 0.065, 0.065, 0.34, black);
    add(0, 0.07, 0, 0.02, 0.05, 0.1, metal);
  }
  add(0.01, -0.12, length / 2 - 0.05, 0.1, 0.11, 0.12, glove);
  add(0.09, -0.19, length / 2 + 0.16, 0.12, 0.12, 0.42, sleeve).rotation.set(0.3, 0.35, 0);
  group.userData.muzzle = -length / 2 - (type === 'pistol' ? 0.16 : 0.28);
  return group;
}
