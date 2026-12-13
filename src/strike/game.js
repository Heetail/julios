// Grafik, styrning och gränssnitt för JuliStrike.
import * as THREE from 'three';
import { MAP, W, H, CELL, WEAPONS, move, wallDistance, siteAt } from './world.js';
import { createMatch, update, buy, damage, WIN_SCORE } from './match.js';

const EYE = 1.7;

export function startStrike(root) {
  root.innerHTML = `
    <div class="strike">
      <canvas class="strike-view"></canvas>
      <div class="strike-hud hidden">
        <div class="strike-top"></div>
        <canvas class="strike-radar" width="${W * 6}" height="${H * 6}"></canvas>
        <div class="strike-feed"></div>
        <div class="strike-cross">+</div>
        <div class="strike-scope hidden"></div>
        <div class="strike-message"></div>
        <div class="strike-buy"></div>
        <div class="strike-status"></div>
      </div>
      <div class="strike-menu"></div>
    </div>`;

  const $ = name => root.querySelector(`.strike-${name}`);
  const box = root.querySelector('.strike'), canvas = $('view'), menu = $('menu'), hud = $('hud');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  } catch {
    menu.innerHTML = '<p>Datorn klarar inte 3D-grafiken.</p>';
    return;
  }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#9ec7e8');
  const camera = new THREE.PerspectiveCamera(75, 1, 0.1, 200);
  scene.add(new THREE.HemisphereLight('#ffffff', '#6b5a45', 2.2));
  const sun = new THREE.DirectionalLight('#fff2d5', 1.2);
  sun.position.set(20, 40, 10);
  scene.add(sun);

  // Kartan
  const material = color => new THREE.MeshLambertMaterial({ color });
  const cube = new THREE.BoxGeometry(1, 1, 1);
  function block(x, y, z, w, h, d, mat, parent = scene) {
    const mesh = new THREE.Mesh(cube, mat);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    parent.add(mesh);
    return mesh;
  }
  const walls = [material('#c9a875'), material('#bd9a66')], crate = material('#8a5a2e'), site = material('#c4533c');
  block(W * CELL / 2, -0.5, H * CELL / 2, W * CELL, 1, H * CELL, material('#a8946f'));
  MAP.forEach((row, z) => [...row].forEach((c, x) => {
    const px = (x + 0.5) * CELL, pz = (z + 0.5) * CELL;
    if (c === '#') block(px, 2, pz, CELL, 4, CELL, walls[(x + z) % 2]);
    if (c === 'x') block(px, 1.25, pz, CELL, 2.5, CELL, crate);
    if (c === 'A' || c === 'B') block(px, 0.01, pz, CELL * 0.9, 0.02, CELL * 0.9, site);
  }));

  // Figurer
  const colors = { attack: material('#d28a2c'), defend: material('#3567b5') };
  const skin = material('#d9a47c'), dark = material('#222222');
  let models = [];
  function createModels(match) {
    models.forEach(m => scene.remove(m));
    models = match.fighters.map(f => {
      const group = new THREE.Group();
      block(0, 0.45, 0, 0.55, 0.9, 0.35, dark, group);
      block(0, 1.2, 0, 0.75, 0.65, 0.45, colors[f.team], group);
      block(0, 1.72, 0, 0.4, 0.38, 0.4, skin, group);
      block(0.2, 1.25, 0.5, 0.12, 0.14, 0.85, dark, group);
      scene.add(group);
      return group;
    });
  }
  const bombModel = block(0, 0.15, 0, 0.5, 0.3, 0.35, material('#cc2222'));

  // Vapnet i handen
  const gun = new THREE.Group();
  const barrel = block(0.25, -0.22, -0.6, 0.09, 0.11, 0.7, dark, gun);
  block(0.25, -0.34, -0.4, 0.08, 0.2, 0.12, dark, gun);
  camera.add(gun);
  scene.add(camera);

  let match = null, yaw = 0, pitch = 0, recoil = 0, round = 0, firing = false, scoped = false, locked = false, last = 0, shownBuy = '';
  const keys = new Set();

  function showMenu(title, text) {
    menu.classList.remove('hidden');
    menu.innerHTML = `
      <h2>🎯 JuliStrike</h2><p><b>${title}</b></p><p>${text}</p>
      ${match && match.phase !== 'over' ? '<button type="button" data-resume>Fortsätt</button>' : ''}
      <div class="strike-levels">
        <button type="button" data-level="easy">Ny match: Lätt</button>
        <button type="button" data-level="medium">Medel</button>
        <button type="button" data-level="hard">Svår</button>
      </div>
      <p class="strike-help">WASD gå · Mus sikta och skjut · Högerklick kikarsikte · Shift smyg · R ladda om<br>
      1–4 köp vapen · Håll E för att plantera bomben på en röd plats · Esc pausa</p>`;
  }

  function lock() {
    if (!document.fullscreenElement) box.requestFullscreen?.().catch(() => {});
    canvas.requestPointerLock?.()?.catch?.(() => {});
  }

  menu.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.level) {
      match = createMatch(button.dataset.level);
      createModels(match);
      round = 0;
    }
    menu.classList.add('hidden');
    hud.classList.remove('hidden');
    box.focus();
    lock();
  });
  canvas.addEventListener('click', () => { if (!locked) lock(); });

  const onLock = () => {
    locked = document.pointerLockElement === canvas;
    if (!locked && match && match.phase !== 'over') {
      keys.clear();
      firing = false;
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      showMenu('Paus', 'Klicka på Fortsätt för att spela vidare.');
    }
  };
  const onMouse = event => {
    if (!locked) return;
    const speed = scoped ? 0.0007 : 0.0022;
    yaw -= event.movementX * speed;
    pitch = Math.max(-1.4, Math.min(1.4, pitch - event.movementY * speed));
  };
  const onDown = event => {
    if (!locked) return;
    event.preventDefault();
    if (event.button === 0) { firing = true; shoot(); }
    if (event.button === 2 && match.fighters[0].weapon === 'sniper') scoped = !scoped;
  };
  const onUp = () => { firing = false; };
  const onKey = event => {
    if (!locked) return;
    // Spelet tar tangenterna så att inget annat i JuliOS reagerar.
    event.preventDefault();
    event.stopPropagation();
    if (event.type === 'keyup') { keys.delete(event.code); return; }
    keys.add(event.code);
    const you = match.fighters[0];
    const choice = Object.keys(WEAPONS)[Number(event.key) - 1];
    if (choice && you.alive && buy(match, choice)) scoped = false;
    if (event.code === 'KeyR' && you.ammo < WEAPONS[you.weapon].mag && you.reloading <= 0) you.reloading = WEAPONS[you.weapon].reload;
  };
  const events = [['pointerlockchange', onLock], ['mousemove', onMouse], ['mousedown', onDown], ['mouseup', onUp], ['keydown', onKey], ['keyup', onKey]];
  events.forEach(([name, handler]) => document.addEventListener(name, handler, true));

  // Avstånd längs skottet till en låda runt en figur (eller null om det missar).
  function hitBox(origin, dir, x, y, z, half, halfHeight) {
    const bounds = new THREE.Box3(new THREE.Vector3(x - half, y - halfHeight, z - half), new THREE.Vector3(x + half, y + halfHeight, z + half));
    const point = new THREE.Ray(origin, dir).intersectBox(bounds, new THREE.Vector3());
    return point ? point.distanceTo(origin) : null;
  }

  function shoot() {
    const you = match.fighters[0], weapon = WEAPONS[you.weapon];
    if (!you.alive || you.ammo <= 0 || you.cooldown > 0 || you.reloading > 0 || !['live', 'planted'].includes(match.phase)) return;
    you.ammo--;
    you.cooldown = weapon.delay;

    const moving = ['KeyW', 'KeyA', 'KeyS', 'KeyD'].some(k => keys.has(k));
    const spread = (scoped ? 0.001 : weapon.spread) * (moving ? 2.5 : 1);
    const dir = new THREE.Vector3(0, 0, -1).applyEuler(camera.rotation);
    dir.x += (Math.random() - 0.5) * spread * 2;
    dir.y += (Math.random() - 0.5) * spread * 2;
    dir.z += (Math.random() - 0.5) * spread * 2;
    dir.normalize();

    const flat = Math.hypot(dir.x, dir.z) || 1;
    let best = wallDistance(you.x, you.z, dir.x / flat, dir.z / flat) / flat;
    let victim = null, head = false;
    for (const f of match.fighters) {
      if (!f.alive || f.team === you.team) continue;
      const headHit = hitBox(camera.position, dir, f.x, 1.72, f.z, 0.24, 0.2);
      const bodyHit = hitBox(camera.position, dir, f.x, 0.77, f.z, 0.42, 0.75);
      for (const [distance, isHead] of [[headHit, true], [bodyHit, false]]) {
        if (distance !== null && distance < best) { best = distance; victim = f; head = isHead; }
      }
    }
    if (victim) {
      damage(match, you, victim, weapon.damage * (head ? 4 : 1));
      $('cross').classList.add('hit');
      setTimeout(() => $('cross').classList.remove('hit'), 90);
    }
    recoil = Math.min(0.12, recoil + (you.weapon === 'sniper' ? 0.08 : 0.012));
    if (you.weapon === 'sniper') scoped = false;
  }

  function walk(dt) {
    const you = match.fighters[0];
    if (!you.alive || match.phase === 'buy') return;
    const forward = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
    const side = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
    const length = Math.hypot(forward, side);
    if (!length) return;
    const step = (keys.has('ShiftLeft') || scoped ? 3 : 6) * dt / length;
    move(you, (-Math.sin(yaw) * forward + Math.cos(yaw) * side) * step, (-Math.cos(yaw) * forward - Math.sin(yaw) * side) * step);
  }

  function drawRadar() {
    const radar = $('radar'), c = radar.getContext('2d'), s = 6 / CELL;
    c.clearRect(0, 0, radar.width, radar.height);
    MAP.forEach((row, z) => [...row].forEach((v, x) => {
      c.fillStyle = v === '#' ? '#000b' : v === 'x' ? '#642d' : 'AB'.includes(v) ? '#c4533c99' : '#fff3';
      c.fillRect(x * 6, z * 6, 6, 6);
    }));
    const you = match.fighters[0];
    for (const f of match.fighters) {
      // Fiender syns bara när de skjuter.
      if (!f.alive || (f.team !== you.team && !f.shot)) continue;
      c.fillStyle = f.human ? '#fff' : f.team === you.team ? '#ffb03a' : '#4c8dff';
      c.beginPath();
      c.arc(f.x * s, f.z * s, f.human ? 3.5 : 2.5, 0, Math.PI * 2);
      c.fill();
    }
  }

  function drawHud() {
    const you = match.fighters[0], weapon = WEAPONS[you.weapon], bomb = match.bomb;
    const clock = bomb.planted ? `💣 ${Math.ceil(Math.max(0, bomb.fuse))}` : `${Math.ceil(Math.max(0, match.timer))} s`;
    $('top').textContent = `Ditt lag ${match.score.attack}  ·  ${clock}  ·  ${match.score.defend} Fiender   (först till ${WIN_SCORE})`;
    $('status').textContent = `❤ ${Math.ceil(you.health)}   $${match.money}   ${weapon.name}  ${you.reloading > 0 ? 'laddar om…' : `${you.ammo}/${weapon.mag}`}`;
    $('feed').textContent = match.events.slice(-4).join('\n');

    let message = '';
    if (match.phase === 'end') message = `${match.winner === 'attack' ? 'Ditt lag vann rundan' : 'Fienden vann rundan'}: ${match.reason}`;
    else if (!you.alive) message = 'Du är utslagen. Du tittar på ditt lag.';
    else if (bomb.progress > 0 && !bomb.planted) message = `Planterar… ${Math.min(100, Math.round(bomb.progress / 3 * 100))} %`;
    else if (!bomb.planted && siteAt(you.x, you.z)) message = 'Håll E för att plantera bomben';
    else if (bomb.planted) message = `Skydda bomben på ${bomb.site}!`;
    $('message').textContent = message;

    const shop = match.phase === 'buy' && you.alive
      ? `Köp (tryck siffran)\n${Object.entries(WEAPONS).map(([id, w], i) => `${i + 1}. ${w.name}  $${w.price}${you.weapon === id ? '  ✓' : ''}`).join('\n')}\nStart om ${Math.ceil(match.timer)} s` : '';
    if (shop !== shownBuy) $('buy').textContent = shownBuy = shop;
    $('scope').classList.toggle('hidden', !scoped);
  }

  function frame(time) {
    // Fönstret har stängts: städa undan allt.
    if (!root.isConnected) {
      events.forEach(([name, handler]) => document.removeEventListener(name, handler, true));
      if (locked) document.exitPointerLock();
      renderer.dispose();
      renderer.forceContextLoss();
      return;
    }
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (time - last) / 1000 || 0);
    last = time;

    const width = box.clientWidth, height = box.clientHeight;
    if (!width || !height) return; // minimerat
    if (canvas.width !== width || canvas.height !== height) {
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
    }
    if (!match) return;

    if (menu.classList.contains('hidden')) {
      const you = match.fighters[0];
      walk(dt);
      if (firing && WEAPONS[you.weapon].auto) shoot();
      update(match, dt, { use: keys.has('KeyE') });
      if (match.round !== round) { // ny runda
        round = match.round;
        yaw = 0; pitch = 0; scoped = false;
      }
      if (match.phase === 'over') {
        if (locked) document.exitPointerLock();
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        showMenu(match.winner === 'attack' ? 'Du vann matchen! 🏆' : 'Du förlorade matchen.', `${match.score.attack} – ${match.score.defend}`);
      }
    }

    const you = match.fighters[0];
    const view = you.alive ? you : match.fighters.find(f => f.alive && f.team === 'attack') || you;
    recoil = Math.max(0, recoil - dt * 0.25);
    camera.position.set(view.x, EYE, view.z);
    camera.rotation.set((you.alive ? pitch : 0) + recoil, view.human ? yaw : view.yaw + Math.PI, 0, 'YXZ');
    camera.fov = scoped ? 25 : 75;
    camera.updateProjectionMatrix();
    gun.visible = you.alive && !scoped;
    barrel.scale.z = you.weapon === 'pistol' ? 0.35 : you.weapon === 'sniper' ? 1.1 : 0.7;

    match.fighters.forEach((f, i) => {
      models[i].visible = f.alive && f !== view;
      models[i].position.set(f.x, 0, f.z);
      models[i].rotation.y = f.yaw;
    });
    bombModel.visible = match.bomb.planted;
    bombModel.position.set(match.bomb.x, 0.15, match.bomb.z);

    drawHud();
    drawRadar();
    renderer.render(scene, camera);
  }

  box.addEventListener('contextmenu', event => event.preventDefault());
  showMenu('Anfall, plantera bomben och vinn rundorna.', 'Du och fyra botar mot fem botar. Välj svårighet:');
  requestAnimationFrame(frame);
}
