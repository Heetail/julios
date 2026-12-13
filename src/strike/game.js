// Grafik, styrning och gränssnitt för JuliStrike.
import * as THREE from 'three';
import { MAP, W, H, CELL, WEAPONS, move, wallDistance, siteAt } from './world.js';
import { createMatch, update, buy, damage, reload, WIN_SCORE, MAX_RELOADS } from './match.js';
import { load, save, openCase, SKINS, RARITIES, CASE_PRICE } from './inventory.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { applySkin, createDecorations, createFlash } from './art.js';
import { block, createMaterials, createSoldier, createViewWeapon, sky } from './art.js';
import { createSound } from './sound.js';
import { connectRoom } from './multiplayer.js';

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
        <div class="strike-hint"></div>
        <div class="strike-status"></div>
      </div>
      <div class="strike-shop hidden"></div>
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

  const highQuality = (navigator.hardwareConcurrency || 4) >= 8 && (navigator.deviceMemory || 4) >= 8;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, highQuality ? 2 : 1.35));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMappingExposure = 1.08;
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
  const shadowResolution = highQuality ? 4096 : 2048;
  sun.shadow.mapSize.set(shadowResolution, shadowResolution);
  Object.assign(sun.shadow.camera, { left: -48, right: 48, top: 48, bottom: -48, far: 120 });
  sun.shadow.bias = -0.0005;
  scene.add(sun, sun.target);
  // Reflektioner i metall
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;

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

  createDecorations(scene, MAP, CELL);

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
  const flash = createFlash();
  gun.add(flash);
  const flashLight = new THREE.PointLight('#ffb347', 0, 9);
  gun.add(flashLight);
  gun.position.set(0.22, -0.2, -0.55);
  const fill = new THREE.PointLight('#ffffff', 0.3, 1.6);
  fill.position.set(-0.4, 0.3, -0.2);
  camera.add(gun, fill);
  const inventory = load();
  const dress = () => Object.entries(weapons).forEach(([id, model]) => applySkin(model, SKINS.find(s => s.id === inventory.equipped[id])));
  dress();
  const brass = new THREE.MeshStandardMaterial({ color: '#d8a640', metalness: 0.9, roughness: 0.3 });
  const shellShape = new THREE.CylinderGeometry(0.012, 0.012, 0.05, 8);
  function ejectShell() {
    const shell = new THREE.Mesh(shellShape, brass.clone());
    shell.position.copy(gun.localToWorld(new THREE.Vector3(0.06, 0.03, 0)));
    shell.rotation.set(Math.random() * 3, Math.random() * 3, 0);
    const right = new THREE.Vector3(1, 0, 0).applyEuler(camera.rotation);
    effects.push({ object: shell, life: 0.6, gravity: 9, speed: right.multiplyScalar(1.6).add(new THREE.Vector3(0, 1.6, 0)) });
    scene.add(shell);
  }
  let shopOpen = false, aiming = false, aim = 0, spin = 0, kills = 0, paid = 0, opening = 0;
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
      if (e.gravity) e.speed.y -= e.gravity * dt;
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
  let online = null, remoteState = null, remoteModel = null, lastNetworkSend = 0, lastWorldSend = 0, onlineStatus = 'Inte ansluten', pendingOnlineStart = false;
  const keys = new Set();

  const wallet = () => `<div class="strike-coins">🪙 ${inventory.coins} mynt</div>`;
  const back = '<button type="button" class="secondary" data-screen="main">← Tillbaka</button>';

  function showScreen(name, title = '', text = '') {
    const screens = {
      main: () => `<div class="strike-main">
        <header class="strike-header">
          <div class="strike-brand"><span class="strike-brand-mark">J</span><span>JULI<span>STRIKE</span></span></div>
          <div class="strike-header-right"><span class="strike-online"><i></i> ONLINE READY</span>${wallet()}</div>
        </header>
        <aside class="strike-nav">
          <div class="strike-nav-label">MENY</div>
          <button type="button" class="active" data-screen="play"><b>01</b> SPELA</button>
          <button type="button" data-screen="multiplayer"><b>02</b> SPELA ONLINE</button>
          <button type="button" data-screen="skins"><b>03</b> INVENTARIE</button>
          <button type="button" data-screen="cases"><b>03</b> CASES</button>
          <button type="button" data-screen="help"><b>04</b> TRÄNING</button>
          <div class="strike-nav-bottom"><span>JULIOS / FPS</span><small>VERSION 1.0</small></div>
        </aside>
        <section class="strike-feature">
          <div class="strike-feature-copy">
            <div class="strike-eyebrow"><i></i> TACTICAL COMBAT SIMULATOR</div>
            <h1>READY<br><em>FOR</em> COMBAT<span>.</span></h1>
            <p>Välj sida. Köp utrustning. Ta kontroll över området.</p>
            <button type="button" class="strike-play-button" data-screen="play"><span>▶</span> STARTA MATCH</button>
            <div class="strike-feature-meta"><span>5V5 TACTICAL</span><span>•</span><span>BOMB DEFUSAL</span><span>•</span><span>BOT MATCH</span></div>
          </div>
          <div class="strike-feature-art" aria-hidden="true"><div class="strike-art-glow"></div><div class="strike-art-soldier">✦</div><div class="strike-art-crosshair">+</div><div class="strike-art-caption">FIELD OPERATIVE / 001</div></div>
        </section>
        <footer class="strike-footer"><span>JULISTRike <b>TACTICAL DIVISION</b></span><span>© JULIOS STUDIOS</span><span>USE HEADPHONES FOR BEST EXPERIENCE</span></footer>
      </div>`,
      multiplayer: () => `<h2>JuliStrike Online</h2><p>Spela tillsammans i samma match. Skapa ett rum och skicka rumskoden till din kompis.</p>
        ${online ? `<div class="strike-online-room"><span>RUMSKOD</span><strong>${online.code}</strong><small id="strike-online-status">${onlineStatus}</small><div id="strike-online-players">Väntar på spelare…</div><button type="button" data-copy-room>Kopiera rumskod</button><button type="button" data-start-online>STARTA ONLINEMATCH</button><button type="button" class="secondary" data-leave-room>Lämna rummet</button></div>` : `<div class="strike-online-form"><label>Ditt spelarnamn</label><input data-player-name maxlength="18" placeholder="Spelarnamn" value="JuliOS Player"><button type="button" data-create-room>SKAPA PRIVAT RUM</button><div class="strike-online-separator">ELLER GÅ MED I ETT RUM</div><input data-room-code maxlength="8" placeholder="Skriv kompisens rumskod"><button type="button" data-join-room>GÅ MED</button><small id="strike-online-status">${onlineStatus}</small></div>`}
        ${back}`,
      play: () => `<h2>Välj svårighet</h2><p>Du och fyra botar mot fem botar. Först till ${WIN_SCORE} rundor.</p>
        <div class="strike-list">
          <button type="button" data-level="easy">Lätt</button>
          <button type="button" data-level="medium">Medel</button>
          <button type="button" data-level="hard">Svår</button>
        </div>${back}`,
      help: () => `<h2>Styrning</h2><p class="strike-help">WASD gå · Shift smyg · Mus sikta<br>Vänsterklick skjut · Högerklick sikta in<br>
        R ladda om (högst ${MAX_RELOADS} gånger per runda)<br>B köpmeny i början av rundan · 1–4 snabbköp<br>Håll E för att plantera bomben · Esc paus</p>${back}`,
      cases: () => `<h2>📦 JuliCase</h2>${wallet()}
        <div class="strike-reel"><div class="strike-strip"></div></div>
        <p class="strike-result">Du tjänar mynt när du spelar: 10 per utslagen, 25 per vunnen runda och 100 per vunnen match.</p>
        <button type="button" data-open-case ${inventory.coins < CASE_PRICE ? 'disabled' : ''}>Öppna (${CASE_PRICE} mynt)</button>
        <p class="strike-help">${Object.values(RARITIES).map(r => `<b style="color:${r.color}">${r.name} ${Math.round(r.chance * 100)} %</b>`).join(' · ')}</p>${back}`,
      skins: () => `<h2>Mina skins</h2><p>${inventory.skins.length} av ${SKINS.length}. Klicka för att använda.</p>
        <div class="strike-grid">${SKINS.filter(s => inventory.skins.includes(s.id)).map(s => `
          <button type="button" class="strike-item ${inventory.equipped[s.weapon] === s.id ? 'selected' : ''}" data-equip="${s.id}" style="--rarity:${RARITIES[s.rarity].color}">
            <i style="background:linear-gradient(135deg,${s.colors[0]},${s.colors[1]})"></i>${WEAPONS[s.weapon].name}<br><b>${s.name}</b></button>`).join('') || '<p>Inga ännu. Öppna ett case!</p>'}</div>${back}`,
      pause: () => `<h2>${title}</h2><p>${text}</p><div class="strike-list">
        <button type="button" data-resume>Fortsätt</button>
        <button type="button" class="secondary" data-quit>Lämna matchen</button></div>`,
      result: () => `<h2>${title}</h2><p>${text}</p>${wallet()}<button type="button" data-quit>Till startmenyn</button>`
    };
    menu.innerHTML = screens[name]();
    if (name === 'play') {
      menu.querySelectorAll('[data-level]').forEach(button => {
        button.addEventListener('click', event => {
          event.preventDefault();
          event.stopPropagation();
          startMatch(button.dataset.level);
        });
      });
    }
    menu.classList.remove('hidden');
  }

  function startMatch(level) {
    const button = menu.querySelector(`[data-level="${level}"]`);
    if (button) button.disabled = true;
    try {
      const nextMatch = createMatch(level);
      createModels(nextMatch);
      match = nextMatch;
      round = 0;
      kills = paid = 0;
      keys.clear();
      firing = aiming = scoped = false;
      menu.classList.add('hidden');
      hud.classList.remove('hidden');
      box.focus();
      lock();
      console.info('JuliStrike: match startad på nivån', level);
    } catch (error) {
      console.error('JuliStrike kunde inte starta matchen:', error);
      showScreen('play');
      const message = document.createElement('p');
      message.className = 'strike-error';
      message.textContent = 'Kunde inte starta matchen: ' + (error?.message || 'okänt fel');
      menu.append(message);
    }
  }

  const card = s => `<div class="strike-item" style="--rarity:${RARITIES[s.rarity].color}">
    <i style="background:linear-gradient(135deg,${s.colors[0]},${s.colors[1]})"></i>${WEAPONS[s.weapon].name}<br><b>${s.name}</b></div>`;

  function spinCase() {
    if (opening) return;
    const result = openCase(inventory);
    if (!result) return;
    save(inventory); // vinsten sparas direkt, även om fönstret stängs
    const strip = menu.querySelector('.strike-strip');
    const items = Array.from({ length: 30 }, () => SKINS[Math.floor(Math.random() * SKINS.length)]);
    items[25] = result.skin;
    strip.innerHTML = items.map(card).join('');
    strip.style.transition = 'none';
    strip.style.transform = 'translateX(0)';
    const reel = strip.parentElement, target = strip.children[25];
    const distance = target.offsetLeft + target.offsetWidth / 2 - reel.clientWidth / 2;
    strip.getBoundingClientRect();
    strip.style.transition = 'transform 3.5s cubic-bezier(.1,.7,.2,1)';
    strip.style.transform = `translateX(${-distance}px)`;
    menu.querySelectorAll('button').forEach(b => { b.disabled = true; });
    opening = setTimeout(() => {
      opening = 0;
      menu.querySelectorAll('button').forEach(b => { b.disabled = false; });
      menu.querySelector('[data-open-case]').disabled = inventory.coins < CASE_PRICE;
      menu.querySelector('.strike-coins').textContent = `🪙 ${inventory.coins} mynt`;
      menu.querySelector('.strike-result').innerHTML = `<b style="color:${RARITIES[result.skin.rarity].color}">${WEAPONS[result.skin.weapon].name} | ${result.skin.name}</b> ${result.duplicate ? '– den har du redan, du får 40 mynt tillbaka.' : '– ny i din samling!'}`;
      sound.beep();
    }, 3600);
  }

  // Köpmenyn
  function drawShop() {
    const you = match.fighters[0], shop = $('shop');
    shop.innerHTML = `<h2>Köp vapen</h2><p>$${match.money} · <span data-left></span> s kvar</p>
      <div class="strike-grid">${Object.entries(WEAPONS).map(([id, w], i) => `
        <button type="button" class="strike-item ${you.weapon === id ? 'selected' : ''}" data-buy="${id}" ${you.weapon !== id && match.money < w.price ? 'disabled' : ''}>
          <b>${i + 1}. ${w.name}</b><br>$${w.price}<br><small>Skada ${w.damage} · ${w.mag} skott</small></button>`).join('')}</div>
      <button type="button" data-shop-close>Klar (B)</button>`;
    shop.querySelector('[data-left]').textContent = Math.ceil(match.timer);
  }
  function openShop() {
    if (shopOpen || match.phase !== 'buy' || !match.fighters[0].alive) return;
    shopOpen = true;
    keys.clear();
    firing = aiming = false;
    drawShop();
    $('shop').classList.remove('hidden');
    document.exitPointerLock();
  }
  function closeShop() {
    shopOpen = false;
    $('shop').classList.add('hidden');
    lock();
  }
  $('shop').addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.buy) { if (buy(match, button.dataset.buy)) { sound.reload(); scoped = false; drawShop(); } }
    else closeShop();
  });

  function lock() {
    if (!document.fullscreenElement) box.requestFullscreen?.().catch(() => {});
    canvas.requestPointerLock?.()?.catch?.(() => {});
  }

  function startOnlineMatch() {
    if (!online || match) return;
    match = createMatch('medium');
    createModels(match);
    remoteModel = createSoldier('attack');
    remoteModel.visible = false;
    scene.add(remoteModel);
    round = 0;
    kills = paid = 0;
    menu.classList.add('hidden');
    hud.classList.remove('hidden');
    box.focus();
    lock();
  }

  function updateOnlineStatus(message) {
    onlineStatus = message;
    const status = menu.querySelector('#strike-online-status');
    if (status) status.textContent = message;
  }

  menu.addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (!button || button.disabled) return;
    const data = button.dataset;
    sound.resume();

    if (data.createRoom || data.joinRoom) {
      const playerName = menu.querySelector('[data-player-name]')?.value?.trim() || 'Spelare';
      const roomCode = data.joinRoom ? menu.querySelector('[data-room-code]')?.value?.trim() : undefined;
      if (data.joinRoom && !roomCode) return updateOnlineStatus('Skriv en rumskod först.');
      updateOnlineStatus('Ansluter till Supabase Realtime…');
      button.disabled = true;
      try {
        online = await connectRoom({
          code: roomCode,
          name: playerName,
          isHost: !data.joinRoom,
          onState: state => { remoteState = state; },
          onHit: hit => {
            if (!match || !hit || hit.attackerId === online?.id) return;
            const target = match.fighters.find(f => f.id === Number(hit.targetId) && !f.human);
            if (!target?.alive) return;
            target.health = Math.max(0, target.health - Math.max(1, Number(hit.damage) || 0));
            if (target.health <= 0) {
              target.alive = false;
              match.events.push('Kompis ⌖ Fiende ' + (target.id % 5 + 1));
            }
          },
          onShot: shot => {
            if (!match || !shot) return;
            const reach = wallDistance(Number(shot.x) || 0, Number(shot.z) || 0, Math.sin(Number(shot.yaw) || 0), Math.cos(Number(shot.yaw) || 0), 30);
            const from = new THREE.Vector3((Number(shot.x) || 0) + Math.sin(Number(shot.yaw) || 0) * 1.1, 1.25, (Number(shot.z) || 0) + Math.cos(Number(shot.yaw) || 0) * 1.1);
            const to = new THREE.Vector3((Number(shot.x) || 0) + Math.sin(Number(shot.yaw) || 0) * reach, 1.2, (Number(shot.z) || 0) + Math.cos(Number(shot.yaw) || 0) * reach);
            tracer(from, to);
          },
          onWorld: world => {
            if (!match || online?.isHost || !world) return;
            for (const state of world.fighters || []) {
              const fighter = match.fighters.find(item => item.id === state.id);
              if (fighter) Object.assign(fighter, state);
            }
            if (world.score) match.score = world.score;
            if (world.phase) match.phase = world.phase;
            if (Number.isFinite(world.timer)) match.timer = world.timer;
            if (world.bomb) match.bomb = world.bomb;
            if (Number.isFinite(world.money)) match.money = world.money;
            if (Number.isFinite(world.round)) match.round = world.round;
            if (Array.isArray(world.events)) match.events = world.events;
            if (world.winner) match.winner = world.winner;
            if (world.reason) match.reason = world.reason;
          },
          onStart: () => { if (online) startOnlineMatch(); else pendingOnlineStart = true; },
          onPresence: players => {
            if (players.length < 2) remoteState = null;
            const list = menu.querySelector('#strike-online-players');
            if (list) list.textContent = players.length + '/2 spelare anslutna' + (players.length > 1 ? ' · ' + players.map(player => player.name).join(' + ') : '');
            updateOnlineStatus(players.length > 1 ? 'Kompis ansluten! Ni kan starta.' : 'Rum öppet. Skicka koden till din kompis.');
          },
          onStatus: updateOnlineStatus
        });
        if (pendingOnlineStart) {
          pendingOnlineStart = false;
          startOnlineMatch();
        } else {
          showScreen('multiplayer');
          updateOnlineStatus('Rum öppet. Skicka koden till din kompis.');
        }
      } catch (error) {
        online = null;
        updateOnlineStatus(error?.message || 'Kunde inte ansluta. Försök igen.');
        button.disabled = false;
      }
      return;
    }
    if (data.startOnline && online) {
      online.start();
      startOnlineMatch();
      return;
    }
    if (data.copyRoom && online) {
      try { await navigator.clipboard.writeText(online.code); updateOnlineStatus('Rumskoden kopierades!'); }
      catch { updateOnlineStatus('Rumskod: ' + online.code); }
      return;
    }
    if (data.leaveRoom) {
      if (online) await online.leave();
      online = null; remoteState = null;
      if (remoteModel) scene.remove(remoteModel);
      remoteModel = null;
      updateOnlineStatus('Du har lämnat rummet.');
      return showScreen('multiplayer');
    }
    if (data.screen) return showScreen(data.screen);
    if ('openCase' in data) return spinCase();
    if (data.equip) {
      const chosen = SKINS.find(s => s.id === data.equip);
      if (inventory.equipped[chosen.weapon] === chosen.id) delete inventory.equipped[chosen.weapon];
      else inventory.equipped[chosen.weapon] = chosen.id;
      save(inventory);
      dress();
      return showScreen('skins');
    }
    if ('quit' in data) {
      match = null;
      if (online) { online.leave(); online = null; remoteState = null; }
      if (remoteModel) scene.remove(remoteModel);
      remoteModel = null;
      hud.classList.add('hidden');
      return showScreen('main');
    }
    if (data.level) return;
    menu.classList.add('hidden');
    hud.classList.remove('hidden');
    box.focus();
    lock();
  });
  canvas.addEventListener('click', () => { if (!locked) lock(); });

  const onLock = () => {
    locked = document.pointerLockElement === canvas;
    if (!locked && !shopOpen && match && match.phase !== 'over' && menu.classList.contains('hidden')) {
      keys.clear();
      firing = false;
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      aiming = scoped = false;
      showScreen('pause', 'Paus', 'Matchen väntar.');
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
    if (event.button === 2) {
      if (match.fighters[0].weapon === 'sniper') scoped = !scoped;
      else aiming = true;
    }
  };
  const onUp = event => { if (event.button === 2) aiming = false; else firing = false; };
  const onKey = event => {
    if (shopOpen && event.type === 'keydown') {
      event.preventDefault();
      event.stopPropagation();
      if (event.code === 'KeyB' || event.code === 'Escape') closeShop();
      else if (buy(match, Object.keys(WEAPONS)[Number(event.key) - 1])) { sound.reload(); drawShop(); }
      return;
    }
    if (!locked) return;
    // Spelet tar tangenterna så att inget annat i JuliOS reagerar.
    event.preventDefault();
    event.stopPropagation();
    if (event.type === 'keyup') { keys.delete(event.code); return; }
    keys.add(event.code);
    const you = match.fighters[0];
    const choice = Object.keys(WEAPONS)[Number(event.key) - 1];
    if (choice && you.alive && buy(match, choice)) scoped = false;
    if (event.code === 'KeyB') openShop();
    if (event.code === 'KeyR') reload(you);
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
    ejectShell();
    yaw += (Math.random() - 0.5) * (weapon.auto ? 0.012 : 0.004);
    kick = Math.min(1, kick + (weapon.auto ? 0.45 : 1));

    const moving = ['KeyW', 'KeyA', 'KeyS', 'KeyD'].some(k => keys.has(k));
    const spread = (scoped ? 0.001 : weapon.spread * (aiming ? 0.45 : 1) + spin) * (moving ? 2.5 : 1);
    spin = Math.min(0.035, spin + weapon.spread * 0.5);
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
      const hitDamage = weapon.damage * (head ? 4 : 1);
      damage(match, you, victim, hitDamage);
      if (online && !victim.human) online.sendHit({ targetId: victim.id, damage: hitDamage });
      $('cross').classList.add('hit');
      setTimeout(() => $('cross').classList.remove('hit'), 90);
    }
    if (online) online.sendShot({ x: you.x, z: you.z, yaw, weapon: you.weapon });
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
    if (remoteState && remoteState.alive !== false) {
      c.fillStyle = '#54e6d2';
      c.beginPath();
      c.arc(remoteState.x * s, remoteState.z * s, 3.5, 0, Math.PI * 2);
      c.fill();
    }
  }

  function drawHud() {
    const you = match.fighters[0], weapon = WEAPONS[you.weapon], bomb = match.bomb;
    const clock = bomb.planted ? `💣 ${Math.ceil(Math.max(0, bomb.fuse))}` : `${Math.ceil(Math.max(0, match.timer))} s`;
    $('top').textContent = `Ditt lag ${match.score.attack}  ·  ${clock}  ·  ${match.score.defend} Fiender   (först till ${WIN_SCORE})`;
    $('health').firstElementChild.style.width = `${Math.max(0, you.health)}%`;
    $('hurt').style.opacity = hurt;
    $('status').textContent = `❤ ${Math.ceil(you.health)}   $${match.money}   ${weapon.name}  ${you.reloading > 0 ? 'laddar om…' : `${you.ammo}/${weapon.mag}`}   ⟳ ${you.reloads}`;
    $('feed').textContent = match.events.slice(-4).join('\n');

    let message = '';
    if (match.phase === 'end') message = `${match.winner === 'attack' ? 'Ditt lag vann rundan' : 'Fienden vann rundan'}: ${match.reason}`;
    else if (!you.alive) message = 'Du är utslagen. Du tittar på ditt lag.';
    else if (bomb.progress > 0 && !bomb.planted) message = `Planterar… ${Math.min(100, Math.round(bomb.progress / 3 * 100))} %`;
    else if (!bomb.planted && siteAt(you.x, you.z)) message = 'Håll E för att plantera bomben';
    else if (bomb.planted) message = `Skydda bomben på ${bomb.site}!`;
    $('message').textContent = message;

    const shop = match.phase === 'buy' && you.alive ? `Tryck B för att köpa · start om ${Math.ceil(match.timer)} s` : '';
    if (shop !== shownBuy) $('buy').textContent = shownBuy = shop;
    $('hint').textContent = you.alive && you.ammo <= 0 && you.reloading <= 0 && you.reloads <= 0 ? 'Slut på ammunition!' : '';
    $('cross').style.visibility = aiming ? 'hidden' : 'visible';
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
    if (shopOpen) {
      if (match.phase !== 'buy') closeShop();
      else $('shop').querySelector('[data-left]').textContent = Math.ceil(match.timer);
    }

    if (menu.classList.contains('hidden')) {
      const you = match.fighters[0];
      moved = false;
      walk(dt);
      spin = Math.max(0, spin - dt * 0.09);
      if (firing && WEAPONS[you.weapon].auto) shoot();
      update(match, dt, { use: keys.has('KeyE'), simulateBots: !online || online.isHost });
      if (online?.isHost && time - lastWorldSend > 100) {
        online.sendWorld({
          fighters: match.fighters.filter(f => !f.human).map(f => ({
            id: f.id, x: f.x, z: f.z, yaw: f.yaw, health: f.health, alive: f.alive,
            weapon: f.weapon, ammo: f.ammo, cooldown: f.cooldown, reloading: f.reloading,
            shot: f.shot, reloads: f.reloads
          })),
          score: match.score, phase: match.phase, timer: match.timer, bomb: match.bomb,
          money: match.money, round: match.round, events: match.events.slice(-8),
          winner: match.winner, reason: match.reason
        });
        lastWorldSend = time;
      }
      if (match.round !== round) { // ny runda
        round = match.round;
        yaw = 0; pitch = 0; scoped = false; health = 100;
        holes.splice(0).forEach(hole => scene.remove(hole));
      }
      // Mynt för utslagna och vunna rundor
      const downed = match.events.filter(text => text.startsWith('Du ⌖')).length;
      if (downed > kills) { inventory.coins += (downed - kills) * 10; kills = downed; save(inventory); }
      const finished = match.phase === 'end' || match.phase === 'over';
      if (finished && match.round > paid) {
        paid = match.round;
        if (match.winner === 'attack') inventory.coins += match.phase === 'over' ? 125 : 25;
        save(inventory);
      }
      if (match.phase === 'over') {
        if (locked) document.exitPointerLock();
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        showScreen('result', match.winner === 'attack' ? 'Du vann matchen! 🏆' : 'Du förlorade matchen.', `${match.score.attack} – ${match.score.defend}`);
      }
    }

    const playing = menu.classList.contains('hidden');
    const step = playing ? dt : 0;
    if (online && match && playing && time - lastNetworkSend > 75) {
      const local = match.fighters[0];
      online.sendState({ x: local.x, z: local.z, yaw, weapon: local.weapon, health: local.health, alive: local.alive });
      lastNetworkSend = time;
    }
    if (remoteModel && remoteState && playing) {
      const blend = Math.min(1, dt * 13);
      remoteModel.position.x += (remoteState.x - remoteModel.position.x) * blend;
      remoteModel.position.z += (remoteState.z - remoteModel.position.z) * blend;
      remoteModel.rotation.y = Number(remoteState.yaw) || 0;
      remoteModel.visible = remoteState.alive !== false;
      remoteModel.userData.legs?.forEach((leg, index) => { leg.rotation.x = Math.sin(time * 0.009 + index * Math.PI) * 0.16; });
    } else if (remoteModel && !remoteState) remoteModel.visible = false;
    const you = match.fighters[0];
    const view = you.alive ? you : match.fighters.find(f => f.alive && f.team === 'attack') || you;
    recoil = Math.max(0, recoil - step * 0.25);
    kick = Math.max(0, kick - step * 7);
    flashTime -= step;
    bob += moved && playing ? dt * 11 : 0;
    camera.position.set(view.x, EYE + (moved ? Math.sin(bob) * 0.045 : 0), view.z);
    camera.rotation.set((you.alive ? pitch : 0) + recoil, view.human ? yaw : view.yaw + Math.PI, 0, 'YXZ');
    aim += ((aiming && you.reloading <= 0 ? 1 : 0) - aim) * Math.min(1, dt * 14);
    camera.fov = scoped ? 25 : 75 - aim * 20;
    camera.updateProjectionMatrix();

    // Vapnet gungar, rekylerar och sänks vid omladdning
    for (const [id, model] of Object.entries(weapons)) model.visible = id === you.weapon;
    gun.visible = you.alive && !scoped;
    const down = you.reloading > 0 ? Math.sin(Math.PI * (1 - you.reloading / WEAPONS[you.weapon].reload)) : 0;
    gun.position.set(0.22 * (1 - aim) + Math.cos(bob / 2) * (moved ? 0.012 : 0), -0.2 + aim * 0.08 - down * 0.22 + Math.abs(Math.sin(bob / 2)) * (moved ? 0.018 : 0), -0.55 + kick * 0.07);
    gun.rotation.set(kick * 0.09 - down * 0.7, 0.04 * (1 - aim), down * 0.5);
    const muzzle = weapons[you.weapon].userData.muzzle;
    flash.visible = flashTime > 0;
    flash.position.z = muzzle - 0.06;
    flash.rotation.z = Math.random() * 3;
    flash.scale.setScalar(0.7 + Math.random() * 0.6);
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
  showScreen('main');
  requestAnimationFrame(frame);
}
