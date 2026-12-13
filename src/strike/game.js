// Grafik, styrning och gränssnitt för JuliStrike.
import * as THREE from 'three';
import { MAP, W, H, CELL, WEAPONS, move, wallDistance, siteAt } from './world.js';
import { createMatch, update, buy, damage, WIN_SCORE } from './match.js';
import { block, createMaterials, createSoldier, createViewWeapon, sky } from './art.js';
import { createSound } from './sound.js';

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
        <div class="strike-hurt"></div>
        <div class="strike-health"><i></i></div>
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

  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();
  scene.background = sky();
  scene.fog = new THREE.Fog('#d3c8ad', 35, 95);
  const camera = new THREE.PerspectiveCamera(75, 1, 0.05, 200);
  scene.add(new THREE.HemisphereLight('#cfe4ff', '#7a6445', 1.5));
  const sun = new THREE.DirectionalLight('#ffe9c2', 2.4);
  sun.position.set(W * CELL / 2 + 22, 45, H * CELL / 2 + 14);
  sun.target.position.set(W * CELL / 2, 0, H * CELL / 2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -48, right: 48, top: 48, bottom: -48, far: 120 });
  sun.shadow.bias = -0.0005;
  scene.add(sun, sun.target);

  // Kartan
  const materials = createMaterials(W * CELL, H * CELL);
  block(W * CELL / 2, -0.5, H * CELL / 2, W * CELL, 1, H * CELL, materials.ground, scene);
  MAP.forEach((row, z) => [...row].forEach((c, x) => {
    const px = (x + 0.5) * CELL, pz = (z + 0.5) * CELL;
    if (c === '#') block(px, 2, pz, CELL, 4, CELL, materials.walls[(x + z) % 2], scene);
    if (c === 'x') block(px, 1.25, pz, CELL, 2.5, CELL, materials.crate, scene);
  }));
  // En stor markering mitt på varje bombplats
  for (const letter of 'AB') {
    const tiles = [];
    MAP.forEach((row, z) => [...row].forEach((c, x) => { if (c === letter) tiles.push([x, z]); }));
    const xs = tiles.map(t => t[0]), zs = tiles.map(t => t[1]);
    const w = (Math.max(...xs) - Math.min(...xs) + 1) * CELL, d = (Math.max(...zs) - Math.min(...zs) + 1) * CELL;
    block(Math.min(...xs) * CELL + w / 2, 0.01, Math.min(...zs) * CELL + d / 2, w, 0.02, d, materials.sites[letter], scene).castShadow = false;
  }

  // Figurer
  let models = [];
  function createModels(match) {
    models.forEach(m => scene.remove(m));
    models = match.fighters.map(f => {
      const model = createSoldier(f.team);
      model.rotation.order = 'YXZ';
      Object.assign(model.userData, { x: f.x, z: f.z, walk: 0, fallen: 0, shot: 0 });
      scene.add(model);
      return model;
    });
  }
  const bombModel = block(0, 0.15, 0, 0.5, 0.3, 0.35, new THREE.MeshStandardMaterial({ color: '#2d3326' }), scene);
  const lamp = block(0, 0.6, 0, 0.16, 0.16, 0.16, new THREE.MeshBasicMaterial({ color: '#ff2a1a' }), bombModel, false);

  // Vapnet i handen
  const gun = new THREE.Group();
  const weapons = Object.fromEntries(Object.keys(WEAPONS).map(id => [id, createViewWeapon(id)]));
  gun.add(...Object.values(weapons));
  const flashMaterial = new THREE.MeshBasicMaterial({ color: '#ffd36b', transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  const flash = block(0, 0.015, 0, 0.11, 0.11, 0.16, flashMaterial, gun, false);
  const flashLight = new THREE.PointLight('#ffb347', 0, 9);
  gun.add(flashLight);
  gun.position.set(0.22, -0.2, -0.55);
  const fill = new THREE.PointLight('#ffffff', 0.3, 1.6);
  fill.position.set(-0.4, 0.3, -0.2);
  camera.add(gun, fill);
  scene.add(camera);

  // Spårljus och träffmärken
  const sound = createSound();
  const effects = [];
  const holeMaterial = new THREE.MeshBasicMaterial({ color: '#241a10' });
  const holes = [];
  function addEffect(object, life) {
    scene.add(object);
    effects.push({ object, life });
  }
  function tracer(from, to) {
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([from, to]), new THREE.LineBasicMaterial({ color: '#ffe6a8', transparent: true, opacity: 0.7 }));
    addEffect(line, 0.06);
  }
  function impact(point) {
    holes.push(block(point.x, point.y, point.z, 0.07, 0.07, 0.07, holeMaterial, scene, false));
    if (holes.length > 60) scene.remove(holes.shift());
    for (let i = 0; i < 5; i++) {
      const dust = block(point.x, point.y, point.z, 0.04, 0.04, 0.04, new THREE.MeshBasicMaterial({ color: '#cdb58a' }), scene, false);
      effects.push({ object: dust, life: 0.25, speed: new THREE.Vector3(Math.random() - 0.5, Math.random(), Math.random() - 0.5).multiplyScalar(2.5) });
    }
  }
  function updateEffects(dt) {
    for (let i = effects.length - 1; i >= 0; i--) {
      const e = effects[i];
      e.life -= dt;
      if (e.speed) e.object.position.addScaledVector(e.speed, dt);
      if (e.life > 0) continue;
      scene.remove(e.object);
      if (e.object.isLine) e.object.geometry.dispose();
      e.object.material.dispose();
      effects.splice(i, 1);
    }
  }
  let flashTime = 0, bob = 0, stride = 0, kick = 0, health = 100, hurt = 0, beep = 0, reloading = false, planted = false, moved = false;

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
    sound.resume();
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
    sound.shot(you.weapon);
    flashTime = 0.05;
    kick = Math.min(1, kick + (weapon.auto ? 0.45 : 1));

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
    const end = camera.position.clone().addScaledVector(dir, Math.min(best, 80));
    // skott mot marken
    if (!victim && end.y < 0) end.lerpVectors(camera.position, end, camera.position.y / (camera.position.y - end.y));
    tracer(gun.localToWorld(new THREE.Vector3(0, 0.02, weapons[you.weapon].userData.muzzle)), end);
    if (!victim && end.y < 4 && best < 80) impact(end.addScaledVector(dir, -0.04));
    if (victim) {
      sound.hit(head);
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
    moved = true;
    if (!keys.has('ShiftLeft') && !scoped) {
      stride += dt;
      if (stride > 0.36) { sound.step(); stride = 0; }
    }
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
    $('health').firstElementChild.style.width = `${Math.max(0, you.health)}%`;
    $('hurt').style.opacity = hurt;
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
      sound.close();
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
      moved = false;
      walk(dt);
      if (firing && WEAPONS[you.weapon].auto) shoot();
      update(match, dt, { use: keys.has('KeyE') });
      if (match.round !== round) { // ny runda
        round = match.round;
        yaw = 0; pitch = 0; scoped = false; health = 100;
        holes.splice(0).forEach(hole => scene.remove(hole));
      }
      if (match.phase === 'over') {
        if (locked) document.exitPointerLock();
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        showMenu(match.winner === 'attack' ? 'Du vann matchen! 🏆' : 'Du förlorade matchen.', `${match.score.attack} – ${match.score.defend}`);
      }
    }

    const playing = menu.classList.contains('hidden');
    const step = playing ? dt : 0;
    const you = match.fighters[0];
    const view = you.alive ? you : match.fighters.find(f => f.alive && f.team === 'attack') || you;
    recoil = Math.max(0, recoil - step * 0.25);
    kick = Math.max(0, kick - step * 7);
    flashTime -= step;
    bob += moved && playing ? dt * 11 : 0;
    camera.position.set(view.x, EYE + (moved ? Math.sin(bob) * 0.045 : 0), view.z);
    camera.rotation.set((you.alive ? pitch : 0) + recoil, view.human ? yaw : view.yaw + Math.PI, 0, 'YXZ');
    camera.fov = scoped ? 25 : 75;
    camera.updateProjectionMatrix();

    // Vapnet gungar, rekylerar och sänks vid omladdning
    for (const [id, model] of Object.entries(weapons)) model.visible = id === you.weapon;
    gun.visible = you.alive && !scoped;
    const down = you.reloading > 0 ? Math.sin(Math.PI * (1 - you.reloading / WEAPONS[you.weapon].reload)) : 0;
    gun.position.set(0.22 + Math.cos(bob / 2) * (moved ? 0.012 : 0), -0.2 - down * 0.22 + Math.abs(Math.sin(bob / 2)) * (moved ? 0.018 : 0), -0.55 + kick * 0.07);
    gun.rotation.set(kick * 0.09 - down * 0.7, 0.04, down * 0.5);
    const muzzle = weapons[you.weapon].userData.muzzle;
    flash.visible = flashTime > 0;
    flash.position.z = muzzle - 0.06;
    flash.rotation.z = Math.random() * 3;
    flashLight.position.z = muzzle;
    flashLight.intensity = flashTime > 0 ? 6 : 0;
    if (you.reloading > 0 && !reloading) sound.reload();
    reloading = you.reloading > 0;

    // Skada, bombpip och explosion
    if (you.health < health) hurt = 0.85;
    health = you.health;
    hurt = Math.max(0, hurt - step * 1.6);
    if (match.phase === 'planted') {
      beep -= step;
      if (beep <= 0) { sound.beep(); beep = Math.max(0.15, match.bomb.fuse / 30); }
    }
    if (planted && match.phase !== 'planted' && match.bomb.fuse <= 0) sound.boom();
    planted = match.phase === 'planted';

    match.fighters.forEach((f, i) => {
      const model = models[i], data = model.userData;
      const travelled = Math.hypot(f.x - data.x, f.z - data.z);
      data.walk = travelled > 0.005 && travelled < 1 ? data.walk + travelled * 3.2 : 0;
      data.x = f.x;
      data.z = f.z;
      data.fallen = f.alive ? 0 : Math.min(1, data.fallen + step * 3);
      data.legs.forEach((leg, n) => { leg.rotation.x = Math.sin(data.walk + n * Math.PI) * 0.6; });
      model.visible = !(f === view && f.alive) && !(f.human && !f.alive);
      model.position.set(f.x, data.fallen * 0.2, f.z);
      model.rotation.set(-data.fallen * Math.PI / 2, f.yaw, 0);

      // Botarnas skott syns och hörs från rätt håll
      if (!f.human && f.shot > data.shot) {
        const dx = f.x - camera.position.x, dz = f.z - camera.position.z, distance = Math.hypot(dx, dz);
        const right = (dx * Math.cos(camera.rotation.y) - dz * Math.sin(camera.rotation.y)) / (distance || 1);
        sound.shot(f.weapon, distance, f === view ? 0 : right * 0.8);
        const from = new THREE.Vector3(f.x + Math.sin(f.yaw) * 1.1, 1.23, f.z + Math.cos(f.yaw) * 1.1);
        const reach = wallDistance(f.x, f.z, Math.sin(f.yaw), Math.cos(f.yaw), 30);
        tracer(from, new THREE.Vector3(f.x + Math.sin(f.yaw) * reach, 1.2 + (Math.random() - 0.5) * 0.4, f.z + Math.cos(f.yaw) * reach));
      }
      data.shot = f.shot || 0;
    });
    bombModel.visible = match.bomb.planted;
    bombModel.position.set(match.bomb.x, 0.15, match.bomb.z);
    lamp.visible = beep > 0.08;
    updateEffects(step);

    drawHud();
    drawRadar();
    renderer.render(scene, camera);
  }

  box.addEventListener('contextmenu', event => event.preventDefault());
  showMenu('Anfall, plantera bomben och vinn rundorna.', 'Du och fyra botar mot fem botar. Välj svårighet:');
  requestAnimationFrame(frame);
}
