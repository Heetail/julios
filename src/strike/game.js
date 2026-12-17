// JuliStrike: binder ihop grafik, styrning, menyer och nätverk.
import * as THREE from 'three';
import { MAP, W, H, CELL, WEAPONS, NADES, SMOKE_RADIUS, LEVELS, move, wallDistance, siteAt, cells, zoneAt } from './world.js';
import { createMatch, update, act, leave, snapshot, equip, owns, WIN_SCORE } from './match.js';
import { createMaterials, createWorld, createSoldier, createViewWeapon, createFlash, applySkin, block } from './art.js';
import { createLighting, createPipeline, QUALITY } from './graphics.js';
import { createSound } from './sound.js';
import { load, save, openCase, SKINS, RARITIES, CASE_PRICE } from './inventory.js';
import * as screens from './menu.js';
import { silhouette } from './profiles.js';
import * as net from './net.js';

const EYE = 1.7;
const SETTINGS_KEY = 'julios-strike-settings';

function loadSettings() {
  const defaults = { quality: 'high', sensitivity: 1, volume: 0.6, name: '' };
  try { return { ...defaults, ...JSON.parse(localStorage.getItem(SETTINGS_KEY)) }; } catch { return defaults; }
}

export function startStrike(root) {
  root.innerHTML = `
    <div class="strike">
      <canvas class="strike-view"></canvas>
      <div class="strike-hud hidden">
        <div class="strike-top"><div class="t-team attack"></div><span class="t-attack"></span><b class="t-clock"></b><span class="t-defend"></span><div class="t-team defend"></div></div>
        <canvas class="strike-radar" width="${W * 8}" height="${H * 8}"></canvas>
        <div class="strike-zone"></div>
        <div class="strike-feed"></div>
        <div class="strike-cross"><i></i><i></i><i></i><i></i></div>
        <div class="strike-scope hidden"></div>
        <div class="strike-fog"></div>
        <div class="strike-hurt"></div>
        <div class="strike-blind"></div>
        <div class="strike-vitals"><div>✚ <b class="v-health"></b><u><s class="v-health-bar"></s></u></div><div>⛨ <b class="v-armor"></b><u><s class="v-armor-bar"></s></u></div></div>
        <div class="strike-money"></div>
        <div class="strike-kills"><span>Utslagna</span><b class="k-total">0</b><small class="k-round"></small></div>
        <div class="strike-killpop"></div>
        <div class="strike-ammo"><span class="a-art"></span><b class="a-count"></b><span class="a-name"></span><small class="a-reloads"></small></div>
        <div class="strike-slots"></div>
        <div class="strike-message"></div>
        <div class="strike-hint"></div>
        <div class="strike-board hidden"></div>
      </div>
      <div class="strike-shop hidden"></div>
      <div class="strike-menu"></div>
    </div>`;

  const $ = name => root.querySelector(`.strike-${name}`);
  const el = selector => root.querySelector(selector);
  const box = root.querySelector('.strike'), canvas = $('view'), menu = $('menu'), hud = $('hud'), shopBox = $('shop');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  } catch {
    menu.innerHTML = '<p>Datorn klarar inte 3D-grafiken.</p>';
    return;
  }

  const settings = loadSettings(), inventory = load(), sound = createSound();
  const saveSettings = () => { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* fullt */ } };
  sound.setVolume(settings.volume);

  // ---------- Scen ----------
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(75, 1, 0.05, 1500);
  camera.rotation.order = 'YXZ';
  const middle = new THREE.Vector3(W * CELL / 2, 0, H * CELL / 2);
  const sun = createLighting(renderer, scene, middle);
  createWorld(scene, MAP, CELL, createMaterials(W * CELL, H * CELL));
  const pipeline = createPipeline(renderer, scene, camera, sun);

  const bombModel = block(0, 0.15, 0, 0.5, 0.3, 0.35, new THREE.MeshStandardMaterial({ color: '#2d3326', roughness: 0.5 }), scene);
  const lamp = block(0, 0.6, 0, 0.16, 0.16, 0.16, new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 0.3, 0.2) }), bombModel, false);
  bombModel.visible = false;

  const gun = new THREE.Group();
  const weapons = Object.fromEntries(Object.keys(WEAPONS).map(id => [id, createViewWeapon(id)]));
  const flash = createFlash();
  const flashLight = new THREE.PointLight('#ffb347', 0, 9);
  const fill = new THREE.PointLight('#fff1dd', 0.35, 1.8);
  fill.position.set(-0.4, 0.3, -0.2);
  gun.add(...Object.values(weapons), flash, flashLight);
  gun.scale.setScalar(0.86);
  camera.add(gun, fill);
  scene.add(camera);
  const dress = () => Object.entries(weapons).forEach(([id, model]) => applySkin(model, SKINS.find(s => s.id === inventory.equipped[id])));
  dress();

  // Damm i luften
  const dustGeometry = new THREE.BufferGeometry();
  dustGeometry.setAttribute('position', new THREE.BufferAttribute(Float32Array.from({ length: 1800 }, (_, i) => Math.random() * [W * CELL, 7, H * CELL][i % 3]), 3));
  const dustCloud = new THREE.Points(dustGeometry, new THREE.PointsMaterial({ color: '#fff0cf', size: 0.025, transparent: true, opacity: 0.5, depthWrite: false }));
  scene.add(dustCloud);

  // Spårljus, träffmärken och hylsor
  const effects = [], holes = [];
  const holeMaterial = new THREE.MeshBasicMaterial({ color: '#241a10' });
  const brass = new THREE.MeshStandardMaterial({ color: '#d8a640', metalness: 0.95, roughness: 0.25 });
  const shellShape = new THREE.CylinderGeometry(0.011, 0.011, 0.045, 10);
  function tracer(from, to) {
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([from, to]), new THREE.LineBasicMaterial({ color: new THREE.Color(3, 2.5, 1.4), transparent: true, opacity: 0.6 }));
    scene.add(line);
    effects.push({ object: line, life: 0.06, own: true });
  }
  function particle(mesh, life, speed, gravity, own) {
    scene.add(mesh);
    effects.push({ object: mesh, life, speed, gravity, own });
  }
  function impact(point) {
    holes.push(block(point.x, point.y, point.z, 0.06, 0.06, 0.06, holeMaterial, scene, false));
    if (holes.length > 80) scene.remove(holes.shift());
    const dust = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffMap, color: '#c9b48c', transparent: true, depthWrite: false, opacity: 0.5 }));
    dust.position.copy(point);
    dust.scale.setScalar(0.12);
    scene.add(dust);
    effects.push({ object: dust, life: 0.55, total: 0.55, grow: 1.2, own: true });
    for (let i = 0; i < 9; i++) {
      const mesh = block(point.x, point.y, point.z, 0.035, 0.035, 0.035, new THREE.MeshBasicMaterial({ color: i < 2 ? new THREE.Color(4, 2.5, 1) : '#cdb58a' }), scene, false);
      particle(mesh, 0.3, new THREE.Vector3(Math.random() - 0.5, Math.random(), Math.random() - 0.5).multiplyScalar(3), 6, true);
    }
  }
  function ejectShell() {
    const shell = new THREE.Mesh(shellShape, brass);
    shell.position.copy(gun.localToWorld(new THREE.Vector3(0.05, 0.04, 0)));
    shell.rotation.set(Math.random() * 3, Math.random() * 3, 0);
    particle(shell, 0.7, new THREE.Vector3(1.6, 0, 0).applyEuler(camera.rotation).add(new THREE.Vector3(0, 1.6, 0)), 9, false);
  }
  function updateEffects(dt) {
    for (let i = effects.length - 1; i >= 0; i--) {
      const e = effects[i];
      e.life -= dt;
      if (e.grow) {
        e.object.scale.addScalar(e.grow * dt);
        e.object.material.opacity = Math.max(0, e.life / e.total) * 0.5;
      }
      if (e.speed) {
        e.speed.y -= (e.gravity || 0) * dt;
        e.object.position.addScaledVector(e.speed, dt);
      }
      if (e.life > 0) continue;
      scene.remove(e.object);
      if (e.own) { e.object.material.dispose(); if (e.object.isLine) e.object.geometry.dispose(); }
      effects.splice(i, 1);
    }
  }

  // Granater, explosioner och rök
  const nadeMeshes = [], clouds = new Map();
  const blastLight = new THREE.PointLight('#ffd9a0', 0, 26);
  scene.add(blastLight);
  const nadeShape = new THREE.SphereGeometry(0.09, 16, 12);
  const nadeMaterial = new THREE.MeshStandardMaterial({ color: '#3d4a2c', metalness: 0.4, roughness: 0.5 });
  const puff = document.createElement('canvas');
  puff.width = puff.height = 128;
  const pc = puff.getContext('2d'), fade = pc.createRadialGradient(64, 64, 8, 64, 64, 64);
  fade.addColorStop(0, '#ffffffff');
  fade.addColorStop(0.6, '#ffffffcc');
  fade.addColorStop(1, '#ffffff00');
  pc.fillStyle = fade;
  pc.fillRect(0, 0, 128, 128);
  const puffMap = new THREE.CanvasTexture(puff);
  function smokeCloud(x, z) {
    const cloud = new THREE.Group();
    cloud.position.set(x, 0, z);
    for (let i = 0; i < 46; i++) {
      const shade = 0.5 + Math.random() * 0.18;
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffMap, color: new THREE.Color(shade, shade, shade * 1.03), transparent: true, depthWrite: false }));
      const angle = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * SMOKE_RADIUS * 0.85;
      sprite.position.set(Math.cos(angle) * r, 0.5 + Math.random() * 2.3, Math.sin(angle) * r);
      sprite.scale.setScalar(2 + Math.random() * 1.2);
      cloud.add(sprite);
    }
    scene.add(cloud);
    return cloud;
  }
  function explosion(boom) {
    const dx = boom.x - camera.position.x, dz = boom.z - camera.position.z, distance = Math.hypot(dx, dz);
    sound.blast(boom.type, distance, (dx * Math.cos(camera.rotation.y) - dz * Math.sin(camera.rotation.y)) / (distance || 1) * 0.7);
    if (boom.type === 'smoke') return;
    blastLight.position.set(boom.x, boom.y + 0.6, boom.z);
    blastLight.intensity = boom.type === 'he' ? 120 : 200;
    if (boom.type !== 'he') return;
    for (let i = 0; i < 70; i++) {
      const fire = i < 35;
      const size = fire ? 0.12 : 0.07;
      const mesh = block(boom.x, boom.y, boom.z, size, size, size, new THREE.MeshBasicMaterial({ color: fire ? new THREE.Color(5, 2 + Math.random() * 2, 0.4) : '#6b5a40' }), scene, false);
      particle(mesh, 0.2 + Math.random() * 0.6, new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).multiplyScalar(11), 9, true);
    }
  }
  function clearNades() {
    nadeMeshes.splice(0).forEach(mesh => scene.remove(mesh));
    clouds.forEach(cloud => { scene.remove(cloud); cloud.children.forEach(s => s.material.dispose()); });
    clouds.clear();
  }
  function drawNades(dt) {
    const flying = match.nades || [], smokes = match.smokes || [];
    while (nadeMeshes.length < flying.length) {
      const mesh = new THREE.Mesh(nadeShape, nadeMaterial);
      mesh.castShadow = true;
      scene.add(mesh);
      nadeMeshes.push(mesh);
    }
    nadeMeshes.forEach((mesh, i) => {
      mesh.visible = i < flying.length;
      if (mesh.visible) mesh.position.set(flying[i].x, flying[i].y, flying[i].z);
    });
    for (const boom of match.booms || []) {
      if (boom.id > seenBoom) { seenBoom = boom.id; explosion(boom); }
    }
    blastLight.intensity = Math.max(0, blastLight.intensity - dt * 600);
    for (const smoke of smokes) if (!clouds.has(smoke.id)) clouds.set(smoke.id, smokeCloud(smoke.x, smoke.z));
    let inside = 0;
    for (const [id, cloud] of clouds) {
      const smoke = smokes.find(s => s.id === id);
      if (!smoke) {
        scene.remove(cloud);
        cloud.children.forEach(s => s.material.dispose());
        clouds.delete(id);
        continue;
      }
      const grown = Math.min(1, (15 - smoke.time) / 1.2), opacity = Math.min(1, smoke.time / 2.5);
      cloud.scale.setScalar(0.3 + grown * 0.7);
      cloud.children.forEach((s, i) => { s.material.opacity = opacity * 0.95; s.material.rotation += dt * (i % 2 ? 0.12 : -0.1); });
      const away = Math.hypot(camera.position.x - smoke.x, camera.position.z - smoke.z);
      inside = Math.max(inside, Math.min(1, (SMOKE_RADIUS - away) / 1.2) * grown * opacity);
    }
    $('fog').style.opacity = Math.max(0, inside) * 0.96;
  }

  // Soldaten som står i startmenyn
  const hero = createSoldier('defend');
  scene.add(hero);

  // ---------- Tillstånd ----------
  // mode: 'solo', 'host' eller 'guest'. match är null i menyerna.
  let match = null, mode = null, myId = 0, link = null, lobby = null;
  let tab = 'play', level = 'medium', status = '', opening = 0;
  let yaw = 0, pitch = 0, round = 0, firing = false, scoped = false, aiming = false, locked = false, shopOpen = false;
  let cooldown = 0, recoil = 0, kick = 0, spin = 0, aim = 0, bob = 0, stride = 0, moved = false, flashTime = 0;
  let health = 100, hurt = 0, beep = 0, reloading = false, planted = false, sendTimer = 0, snapTimer = 0;
  let paidKills = 0, paidRound = 0, resultShown = false, models = [], shopKey = '', seenBoom = 0, previous = null, held = '', stab = false, roundStart = 0, shownKills = 0, velX = 0, velZ = 0, burst = 0, lastShot = 0, jumpPending = false;
  const keys = new Set();
  const me = () => match?.fighters[myId];
  const perform = action => {
    if (mode === 'guest') link.send({ t: 'act', action });
    else act(match, me(), action);
  };

  // ---------- Menyer ----------
  const menuOpen = () => !menu.classList.contains('hidden');
  function show(html, solid = false) {
    menu.innerHTML = html;
    menu.classList.toggle('solid', solid);
    menu.classList.remove('hidden');
  }
  const showMain = next => {
    tab = next || tab;
    show(screens.mainMenu(tab, { inventory, settings, level, status }));
  };
  const showLobby = () => show(screens.lobbyScreen({ isHost: lobby.isHost, code: lobby.code, players: lobby.players, me: lobby.me, level }));
  const showPause = () => show(screens.dialog('Meny', mode === 'solo' ? 'Matchen är pausad.' : 'Matchen fortsätter medan du är här.',
    '<button type="button" class="s-primary" data-resume>Fortsätt</button><button type="button" class="s-ghost" data-quit>Lämna matchen</button>'));

  function quit(message = '') {
    link?.close();
    link = lobby = match = null;
    mode = null;
    status = message;
    shopOpen = false;
    shopBox.classList.add('hidden');
    hud.classList.add('hidden');
    models.forEach(m => scene.remove(m));
    models = [];
    bombModel.visible = false;
    clearNades();
    if (locked) document.exitPointerLock();
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    showMain();
  }

  function lock() {
    if (!document.fullscreenElement) box.requestFullscreen?.().catch(() => {});
    canvas.requestPointerLock?.()?.catch?.(() => {});
  }

  function begin(newMatch, newMode, id) {
    match = newMatch;
    mode = newMode;
    myId = id;
    hero.visible = false;
    models.forEach(m => scene.remove(m));
    models = match.fighters.map(f => {
      const model = createSoldier(f.team);
      model.rotation.order = 'YXZ';
      Object.assign(model.userData, { x: f.x, z: f.z, walk: 0, fallen: 0, shot: 0 });
      model.position.set(f.x, 0, f.z);
      scene.add(model);
      return model;
    });
    round = paidKills = paidRound = seenBoom = roundStart = shownKills = 0;
    previous = null;
    clearNades();
    resultShown = false;
    menu.classList.add('hidden');
    hud.classList.remove('hidden');
    box.focus();
  }

  // ---------- Nätverk ----------
  const playerName = () => (settings.name || '').trim().slice(0, 12) || 'Spelare';
  const cleanName = value => String(value || '').replace(/\s+/g, ' ').trim().slice(0, 12) || 'Vän';

  function sendLobby() {
    lobby.players.filter(p => p.id !== 'host').forEach(p => link.send(p.id, { t: 'lobby', players: lobby.players, you: p.id, code: lobby.code }));
    showLobby();
  }

  function hostRoom() {
    status = 'Skapar rum…';
    showMain();
    const fewest = () => {
      const attack = lobby.players.filter(p => p.team === 'attack').length;
      const defend = lobby.players.filter(p => p.team === 'defend').length;
      return attack <= defend ? 'attack' : 'defend';
    };
    link = net.host({
      onJoin(id) {
        if (match) return link.send(id, { t: 'busy' });
        lobby.players.push({ id, name: 'Vän', team: fewest() });
        sendLobby();
      },
      onData(id, data) {
        const player = lobby?.players.find(p => p.id === id);
        if (!player || !data) return;
        if (data.t === 'hello') player.name = cleanName(data.name);
        if (data.t === 'team' && ['attack', 'defend'].includes(data.team) && lobby.players.filter(p => p.team === data.team).length < 5) player.team = data.team;
        if (data.t === 'act' && match && player.slot !== undefined) {
          act(match, match.fighters[player.slot], data.action);
          return;
        }
        if (!match) sendLobby();
      },
      onLeave(id) {
        if (!lobby) return;
        const player = lobby.players.find(p => p.id === id);
        lobby.players = lobby.players.filter(p => p !== player);
        if (match && player?.slot !== undefined) leave(match, match.fighters[player.slot]);
        else if (!match) sendLobby();
      },
      onError(message) { quit(message); }
    });
    lobby = { isHost: true, code: link.code, me: 'host', players: [{ id: 'host', name: playerName(), team: 'attack' }] };
    showLobby();
  }

  function joinRoom(code) {
    if (code.trim().length !== 6) { status = 'Koden har sex tecken.'; return showMain(); }
    status = 'Ansluter…';
    showMain();
    mode = 'guest';
    link = net.join(code, {
      onOpen() { link.send({ t: 'hello', name: playerName() }); },
      onData(data) {
        if (data.t === 'busy') return quit('Matchen har redan startat.');
        if (data.t === 'lobby') {
          lobby = { isHost: false, code: data.code, me: data.you, players: data.players };
          showLobby();
        }
        if (data.t === 'start') {
          begin({ ...data.state, level: LEVELS.medium }, 'guest', data.you);
          show(screens.dialog('Matchen börjar', 'Klicka för att gå in i spelet.', '<button type="button" class="s-primary" data-resume>Spela</button>'));
        }
        if (data.t === 'state' && match) {
          const before = match.round;
          const old = me();
          Object.assign(match, data.state);
          const now = me();
          // Din egen position bestämmer du själv, utom när en ny runda börjar.
          if (match.round === before && old?.alive && now.alive && match.phase !== 'buy') { now.x = old.x; now.z = old.z; }
        }
      },
      onClose() { quit('Värden lämnade matchen.'); },
      onError(message) { quit(message); }
    });
  }

  function startOnline() {
    const teams = lobby.players.map(p => p.team);
    const oneVsOne = lobby.players.length === 2 && teams.includes('attack') && teams.includes('defend');
    const match_ = createMatch(level, lobby.players.map(p => ({ team: p.team, name: p.name })), Math.random, oneVsOne ? 1 : 5);
    lobby.players.forEach((p, i) => { p.slot = match_.players[i]; });
    begin(match_, 'host', lobby.players[0].slot);
    lobby.players.slice(1).forEach(p => link.send(p.id, { t: 'start', you: p.slot, state: snapshot(match) }));
    lock();
  }

  // ---------- Cases ----------
  function spinCase() {
    if (opening) return;
    const result = openCase(inventory);
    if (!result) return;
    save(inventory); // vinsten sparas direkt
    const strip = menu.querySelector('.strike-strip');
    const items = Array.from({ length: 34 }, () => SKINS[Math.floor(Math.random() * SKINS.length)]);
    items[29] = result.skin;
    strip.innerHTML = items.map(screens.reelCard).join('');
    const reel = strip.parentElement, target = strip.children[29];
    const distance = target.offsetLeft + target.offsetWidth / 2 - reel.clientWidth / 2;
    strip.getBoundingClientRect();
    strip.style.transition = 'transform 4s cubic-bezier(.08,.7,.15,1)';
    strip.style.transform = `translateX(${-distance}px)`;
    menu.querySelectorAll('button').forEach(b => { b.disabled = true; });
    let ticks = 0;
    const ticking = setInterval(() => { if (++ticks < 18) sound.step(); }, 160);
    opening = setTimeout(() => {
      clearInterval(ticking);
      opening = 0;
      menu.querySelectorAll('button').forEach(b => { b.disabled = false; });
      const open = menu.querySelector('[data-open-case]');
      if (!open) return;
      open.disabled = inventory.coins < CASE_PRICE;
      menu.querySelector('.strike-coins').textContent = `🪙 ${inventory.coins} mynt`;
      menu.querySelector('.strike-result').innerHTML = `<b style="color:${RARITIES[result.skin.rarity].color}">${WEAPONS[result.skin.weapon].name} | ${result.skin.name}</b> ${result.duplicate ? '– den har du redan, du får 40 mynt tillbaka.' : '– ny i din samling!'}`;
      sound.beep();
    }, 4100);
  }

  menu.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || button.disabled) return;
    const data = button.dataset;
    sound.resume();

    if (data.tab) { status = ''; return showMain(data.tab); }
    if (data.botlevel) { level = data.botlevel; return lobby ? showLobby() : showMain(); }
    if (data.solo) {
      const match_ = createMatch(level, [{ team: data.solo, name: playerName() === 'Spelare' ? 'Du' : playerName() }], Math.random, data.format === '1v1' ? 1 : 5);
      begin(match_, 'solo', match_.players[0]);
      return lock();
    }
    if ('host' in data) return hostRoom();
    if ('join' in data) return joinRoom(el('[data-code]').value);
    if (data.team) {
      if (lobby.isHost) {
        if (lobby.players.filter(p => p.team === data.team).length < 5) lobby.players[0].team = data.team;
        return sendLobby();
      }
      return link.send({ t: 'team', team: data.team });
    }
    if ('start' in data) return startOnline();
    if ('quit' in data) return quit();
    if ('resume' in data) {
      menu.classList.add('hidden');
      box.focus();
      return lock();
    }
    if ('openCase' in data) return spinCase();
    if (data.equip) {
      const chosen = SKINS.find(s => s.id === data.equip);
      if (inventory.equipped[chosen.weapon] === chosen.id) delete inventory.equipped[chosen.weapon];
      else inventory.equipped[chosen.weapon] = chosen.id;
      save(inventory);
      dress();
      return showMain();
    }
    if (data.quality) {
      settings.quality = data.quality;
      saveSettings();
      pipeline.setQuality(settings.quality);
      return showMain();
    }
  });
  menu.addEventListener('input', event => {
    const input = event.target;
    if ('name' in input.dataset) settings.name = input.value;
    else if (input.dataset.setting) settings[input.dataset.setting] = Number(input.value);
    else return;
    sound.setVolume(settings.volume);
    saveSettings();
  });

  // ---------- Köpmeny ----------
  function drawShop() {
    const you = me();
    const key = `${you.money} ${you.primary} ${you.secondary} ${you.armor > 0} ${NADES.map(id => you.nades[id])}`;
    if (key !== shopKey) {
      shopKey = key;
      shopBox.innerHTML = screens.shop(you, match.timer);
    }
    shopBox.querySelector('[data-left]').textContent = `${Math.max(0, Math.ceil(match.timer))} s`;
  }
  function openShop() {
    if (shopOpen || match.phase !== 'buy' || !me().alive) return;
    shopOpen = true;
    shopKey = '';
    keys.clear();
    firing = aiming = scoped = false;
    drawShop();
    shopBox.classList.remove('hidden');
    document.exitPointerLock();
  }
  function closeShop() {
    shopOpen = false;
    shopBox.classList.add('hidden');
    lock();
  }
  function purchase(item) {
    const you = me(), before = you.money, owned = item !== 'armor' && owns(you, item);
    perform({ type: 'buy', item });
    if (owned) switchTo(item);
    if (mode === 'guest' || you.money !== before) sound.reload();
  }
  shopBox.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || button.disabled) return;
    if (button.dataset.buy) purchase(button.dataset.buy);
    else closeShop();
  });

  // ---------- Styrning ----------
  function switchTo(id) {
    const you = me();
    if (!id || !you.alive || you.weapon === id || !owns(you, id)) return;
    previous = you.weapon;
    if (mode === 'guest') link.send({ t: 'act', action: { type: 'equip', item: id } });
    equip(you, id);
    cooldown = 0.3;
    scoped = aiming = false;
  }
  // Det man har på sig, i samma ordning som siffertangenterna.
  const carried = you => [you.primary, you.secondary, 'knife', ...NADES.filter(id => you.nades[id] > 0)].filter(Boolean);
  function selectSlot(slot) {
    const list = carried(me()).filter(id => WEAPONS[id].slot === slot);
    switchTo(list[(list.indexOf(me().weapon) + 1) % list.length]);
  }
  function cycle(direction) {
    const list = carried(me());
    switchTo(list[(list.indexOf(me().weapon) + direction + list.length) % list.length]);
  }
  const onLock = () => {
    locked = document.pointerLockElement === canvas;
    if (!locked && !shopOpen && match && match.phase !== 'over' && !menuOpen()) {
      keys.clear();
      firing = aiming = scoped = false;
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      showPause();
    }
  };
  const onMouse = event => {
    if (!locked) return;
    const speed = (scoped ? 0.0007 : 0.0022 * (1 - aim * 0.35)) * settings.sensitivity;
    yaw -= event.movementX * speed;
    pitch = Math.max(-1.4, Math.min(1.4, pitch - event.movementY * speed));
  };
  const onDown = event => {
    if (!locked) return;
    event.preventDefault();
    const gun_ = WEAPONS[me().weapon];
    if (event.button === 0) { firing = true; shoot(); }
    if (event.button === 2) {
      if (gun_.nade || me().weapon === 'knife') shoot(true);
      else if (gun_.scope) scoped = !scoped;
      else aiming = true;
    }
  };
  const onUp = event => { if (event.button === 2) aiming = false; else firing = false; };
  const onWheel = event => {
    if (!locked) return;
    event.preventDefault();
    cycle(event.deltaY > 0 ? 1 : -1);
  };
  const onKey = event => {
    if (shopOpen && event.type === 'keydown') {
      event.preventDefault();
      event.stopPropagation();
      if (event.code === 'KeyB' || event.code === 'Escape') closeShop();
      else if (screens.SHOP_KEYS[event.key]) purchase(screens.SHOP_KEYS[event.key]);
      return;
    }
    if (!locked) return;
    // Spelet tar tangenterna så att inget annat i JuliOS reagerar.
    event.preventDefault();
    event.stopPropagation();
    if (event.type === 'keyup') { keys.delete(event.code); return; }
    keys.add(event.code);
    if (/^Digit[1-4]$/.test(event.code)) selectSlot(Number(event.code.slice(5)));
    if (event.code === 'KeyQ' && previous) switchTo(previous);
    if (event.code === 'KeyG') selectSlot(4);
    if (event.code === 'Space' && !event.repeat) jumpPending = true;
    if (event.code === 'KeyB') openShop();
    if (event.code === 'KeyR') perform({ type: 'reload' });
  };
  const listeners = [['pointerlockchange', onLock], ['mousemove', onMouse], ['mousedown', onDown], ['mouseup', onUp], ['keydown', onKey], ['keyup', onKey], ['wheel', onWheel]];
  listeners.forEach(([name, handler]) => document.addEventListener(name, handler, { capture: true, passive: false }));
  canvas.addEventListener('click', () => { if (match && !locked && !menuOpen()) lock(); });
  box.addEventListener('contextmenu', event => event.preventDefault());

  // Avstånd längs skottet till en låda runt en figur (eller null om det missar).
  const ray = new THREE.Ray(), bounds = new THREE.Box3(), point = new THREE.Vector3();
  function hitBox(origin, dir, x, y, z, half, halfHeight) {
    bounds.min.set(x - half, y - halfHeight, z - half);
    bounds.max.set(x + half, y + halfHeight, z + half);
    ray.set(origin, dir);
    return ray.intersectBox(bounds, point) ? point.distanceTo(origin) : null;
  }

  function shoot(heavy = false) {
    const you = me(), weapon = WEAPONS[you.weapon];
    if (!you.alive || you.ammo <= 0 || cooldown > 0 || you.reloading > 0 || !['live', 'planted'].includes(match.phase)) return;
    const knife = you.weapon === 'knife';
    cooldown = weapon.delay * (knife && heavy ? 2 : 1);

    const aimDir = new THREE.Vector3(0, 0, -1).applyEuler(camera.rotation);
    if (weapon.nade) {
      kick = 1;
      sound.swing();
      perform({ type: 'shot', dir: aimDir.toArray(), heavy });
      return;
    }
    const base = weapon.scope ? (scoped ? 0.001 : weapon.spread) : weapon.pellets ? weapon.spread : weapon.spread * (aiming ? 0.45 : 1) + spin;
    // I rörelse och i luften träffar man sämre.
    const running = Math.min(1, Math.hypot(velX, velZ) / 5);
    const air = you.jumpHeight > 0.05 ? 0.09 : 0;
    const spread = knife ? 0 : base + (weapon.pellets ? running * 0.015 : running * 0.05) + air;
    if (performance.now() - lastShot > 320) burst = 0;
    lastShot = performance.now();
    burst++;
    spin = Math.min(0.035, spin + weapon.spread * 0.5);

    // Hagel skjuter flera kulor, allt annat en.
    const hits = new Map();
    let end = null;
    for (let pellet = 0; pellet < (weapon.pellets || 1); pellet++) {
      const dir = aimDir.clone();
      dir.x += (Math.random() - 0.5) * spread * 2;
      dir.y += (Math.random() - 0.5) * spread * 2;
      dir.z += (Math.random() - 0.5) * spread * 2;
      dir.normalize();

      const flat = Math.hypot(dir.x, dir.z) || 1;
      let best = wallDistance(you.x, you.z, dir.x / flat, dir.z / flat) / flat;
      if (knife) best = Math.min(best, weapon.range);
      let victim = null, head = false;
      for (const f of match.fighters) {
        if (!f.alive || f.team === you.team) continue;
        const headHit = hitBox(camera.position, dir, f.x, 1.7 + (f.jumpHeight || 0), f.z, 0.2, 0.19);
        const bodyHit = hitBox(camera.position, dir, f.x, 0.76 + (f.jumpHeight || 0), f.z, knife ? 0.55 : 0.36, 0.75);
        for (const [distance, isHead] of [[headHit, true], [bodyHit, false]]) {
          if (distance !== null && distance < best) { best = distance; victim = f; head = isHead; }
        }
      }
      if (victim) {
        const hit = hits.get(victim) || { count: 0, head: false };
        hits.set(victim, { count: hit.count + 1, head: hit.head || head });
      }
      if (knife) continue;
      end = camera.position.clone().addScaledVector(dir, Math.min(best, 80));
      if (!victim && end.y < 0) end.lerpVectors(camera.position, end, camera.position.y / (camera.position.y - end.y));
      tracer(gun.localToWorld(new THREE.Vector3(0, 0.02, weapons[you.weapon].userData.muzzle)), end);
      if (!victim && end.y < 4.2 && best < 80) impact(end.addScaledVector(dir, -0.04));
    }

    if (knife) sound.swing();
    else {
      sound.shot(you.weapon);
      flashTime = weapon.quiet ? 0 : 0.05;
      ejectShell();
    }
    const [victim, hit] = [...hits].sort((a, b) => b[1].count - a[1].count)[0] || [null, { head: false, count: 0 }];
    if (victim) {
      sound.hit(hit.head);
      el('.strike-cross').classList.add('hit');
      setTimeout(() => el('.strike-cross')?.classList.remove('hit'), 100);
    }
    stab = heavy;
    perform({ type: 'shot', target: victim?.id ?? -1, head: hit.head, pellets: hit.count, heavy });
    if (mode === 'guest' && !knife) you.ammo--; // visas direkt, värden bekräftar strax

    kick = Math.min(1, kick + (weapon.auto ? 0.45 : 1));
    if (knife) return;
    recoil = Math.min(0.16, recoil + (weapon.scope ? 0.08 : weapon.pellets || you.weapon === 'magnum' ? 0.05 : burst < 9 ? 0.016 : 0.003));
    yaw += weapon.auto && burst > 6 ? Math.sin((burst - 6) * 0.45) * 0.011 : (Math.random() - 0.5) * 0.004;
    if (weapon.scope) scoped = false;
  }

  // Simulering och nät går på en egen klocka, så att vännerna inte fryser om fönstret göms.
  let lastTick = performance.now();
  function tick() {
    const now = performance.now();
    const dt = Math.min(0.1, (now - lastTick) / 1000);
    lastTick = now;
    if (!match) return;
    if (mode === 'solo' && menuOpen()) return; // paus

    const you = me(), playing = !menuOpen() && !shopOpen;
    cooldown = Math.max(0, cooldown - dt);
    spin = Math.max(0, spin - dt * 0.09);
    moved = false;
    let wishX = 0, wishZ = 0;
    if (playing && you.alive && match.phase !== 'buy') {
      const forward = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
      const side = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
      const length = Math.hypot(forward, side);
      if (length) {
        const sneaking = keys.has('ShiftLeft') || scoped || aiming;
        const speed = sneaking ? 2.8 : you.weapon === 'knife' ? 6.8 : you.weapon === 'lmg' || WEAPONS[you.weapon].scope ? 4.4 : 5.2;
        wishX = (-Math.sin(yaw) * forward + Math.cos(yaw) * side) * speed / length;
        wishZ = (-Math.cos(yaw) * forward - Math.sin(yaw) * side) * speed / length;
        if (!sneaking) stride += dt;
        if (stride > 0.36) { sound.step(); stride = 0; }
      }
      // Man får upp och tappar fart gradvis, ungefär som i riktiga skjutspel.
      const grip = Math.min(1, dt * (wishX || wishZ ? 11 : 14));
      velX += (wishX - velX) * grip;
      velZ += (wishZ - velZ) * grip;
      const before = { x: you.x, z: you.z };
      move(you, velX * dt, velZ * dt);
      moved = Math.hypot(you.x - before.x, you.z - before.z) > 0.6 * dt;
    } else velX = velZ = 0;
    if (playing && firing && WEAPONS[you.weapon].auto) shoot();

    // Figurernas riktning räknas med spelets vinkel (0 = mot positivt z).
    const action = { type: 'move', x: you.x, z: you.z, yaw: yaw + Math.PI, use: playing && keys.has('KeyE'), jump: playing && jumpPending, round: match.round };
    if (mode === 'guest') {
      sendTimer -= dt;
      if (sendTimer <= 0) { sendTimer = 0.09; link.send({ t: 'act', action }); jumpPending = false; }
    } else {
      act(match, you, action);
      jumpPending = false;
      update(match, dt);
      snapTimer -= dt;
      if (mode === 'host' && snapTimer <= 0) { snapTimer = 0.07 * Math.max(1, link.guests); link.broadcast({ t: 'state', state: snapshot(match) }); }
    }
  }
  const clock = setInterval(tick, 1000 / 60);

  function rewards() {
    const you = me();
    if (you.kills > paidKills) { inventory.coins += (you.kills - paidKills) * 5; paidKills = you.kills; save(inventory); }
    if ((match.phase === 'end' || match.phase === 'over') && match.round > paidRound) {
      paidRound = match.round;
      if (match.winner === you.team) inventory.coins += match.phase === 'over' ? 50 : 10;
      save(inventory);
    }
  }

  function drawRadar() {
    const radar = $('radar'), c = radar.getContext('2d'), s = 8 / CELL;
    c.clearRect(0, 0, radar.width, radar.height);
    MAP.forEach((row, z) => [...row].forEach((v, x) => {
      c.fillStyle = v === '#' ? '#0b0d10dd' : v === 'x' ? '#4a3018cc' : 'AB'.includes(v) ? '#c4533c88' : '#ffffff26';
      c.fillRect(x * 8, z * 8, 8, 8);
    }));
    c.font = 'bold 14px sans-serif';
    c.fillStyle = '#fff';
    for (const letter of 'AB') {
      const spot = cells(letter)[5];
      c.fillText(letter, spot.x * s - 4, spot.z * s + 5);
    }
    const you = me();
    for (const f of match.fighters) {
      // Fiender syns bara när de skjuter.
      if (!f.alive || (f.team !== you.team && !f.shot)) continue;
      c.fillStyle = f === you ? '#fff' : f.team === you.team ? (f.human ? '#5dff9b' : '#ffd23e') : '#ff4545';
      c.beginPath();
      c.arc(f.x * s, f.z * s, f === you ? 4.5 : 3.5, 0, Math.PI * 2);
      c.fill();
    }
    c.fillStyle = '#c8ccd2bb';
    for (const smoke of match.smokes || []) {
      c.beginPath();
      c.arc(smoke.x * s, smoke.z * s, SMOKE_RADIUS * s, 0, Math.PI * 2);
      c.fill();
    }
  }

  function drawHud() {
    const you = me(), weapon = WEAPONS[you.weapon], bomb = match.bomb;
    const seconds = Math.ceil(Math.max(0, bomb.planted ? bomb.fuse : match.timer));
    el('.t-attack').textContent = match.score.attack;
    el('.t-defend').textContent = match.score.defend;
    for (const team of ['attack', 'defend']) {
      el(`.t-team.${team}`).innerHTML = match.fighters.filter(f => f.team === team)
        .map(f => `<i class="${f.alive ? '' : 'down'} ${f === you ? 'me' : ''}" title="${screens.escape(f.name)}">${screens.escape(f.name.slice(0, 2))}</i>`).join('');
    }
    $('zone').textContent = zoneAt(you.x, you.z);
    el('.v-health-bar').style.width = `${Math.max(0, you.health)}%`;
    el('.v-armor-bar').style.width = `${you.armor}%`;
    if (el('.a-art').dataset.weapon !== you.weapon) {
      el('.a-art').dataset.weapon = you.weapon;
      el('.a-art').innerHTML = silhouette(you.weapon);
    }
    el('.t-clock').textContent = bomb.planted ? `💣 ${seconds}` : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    el('.v-health').textContent = Math.ceil(you.health);
    el('.v-armor').textContent = Math.ceil(you.armor);
    $('money').textContent = `$${you.money}`;
    el('.k-total').textContent = you.kills;
    el('.k-round').textContent = '☠'.repeat(Math.max(0, you.kills - roundStart));
    if (you.kills > shownKills) { // stor ruta mitt på skärmen när man slår ut någon
      shownKills = you.kills;
      const pop = $('killpop');
      const count = you.kills - roundStart;
      pop.textContent = `☠ ${['UTSLAGEN', 'DUBBEL', 'TRIPPEL', 'FYRA I RAD', 'HELA LAGET!'][Math.max(0, Math.min(4, count - 1))]}`;
      pop.classList.remove('show');
      void pop.offsetWidth; // startar om animationen
      pop.classList.add('show');
    }
    el('.a-count').textContent = you.weapon === 'knife' || weapon.nade ? '' : you.reloading > 0 ? '…' : `${you.ammo} / ${weapon.mag}`;
    const slots = `${carried(you).join()}|${you.weapon}|${you.alive}`;
    if ($('slots').dataset.key !== slots) {
      $('slots').dataset.key = slots;
      $('slots').innerHTML = you.alive ? carried(you).map(id => `<div class="${id === you.weapon ? 'active' : ''}"><kbd>${WEAPONS[id].slot}</kbd><span>${WEAPONS[id].name}</span>${silhouette(id)}</div>`).join('') : '';
    }
    el('.a-name').textContent = weapon.name;
    el('.a-reloads').textContent = you.weapon === 'knife' || weapon.nade ? '' : `Omladdningar kvar: ${you.reloads}`;
    $('feed').innerHTML = match.events.slice(-5).map(text => `<div class="${text.startsWith(`${you.name} ⌖`) ? 'mine' : ''}">${screens.escape(text)}</div>`).join('');
    $('hurt').style.opacity = hurt;

    let message = '';
    const defending = you.team === 'defend';
    if (match.phase === 'end') message = `${match.winner === you.team ? 'RUNDAN VUNNEN' : 'RUNDAN FÖRLORAD'}\n${match.reason}`;
    else if (!you.alive) message = 'Du är utslagen. Du tittar på ditt lag.';
    else if (match.phase === 'buy') message = `Tryck B för att köpa · start om ${seconds} s`;
    else if (you.blind > 1) message = '';
    else if (!bomb.planted && bomb.progress > 0 && !defending) message = `Planterar… ${Math.min(100, Math.round(bomb.progress / 3 * 100))} %`;
    else if (!bomb.planted && !defending && siteAt(you.x, you.z)) message = 'Håll E för att plantera bomben';
    else if (bomb.planted && defending) message = bomb.defuse > 0 ? `Desarmerar… ${Math.round(bomb.defuse / 7 * 100)} %` : `Bomben ligger på ${bomb.site}. Håll E vid den för att desarmera.`;
    else if (bomb.planted) message = `Skydda bomben på ${bomb.site}!`;
    $('message').textContent = message;
    $('hint').textContent = you.alive && you.ammo <= 0 && you.reloading <= 0 && you.reloads <= 0 ? 'SLUT PÅ AMMUNITION' : '';
    const cross = el('.strike-cross');
    cross.style.visibility = you.alive ? 'visible' : 'hidden';
    cross.style.setProperty('--gap', `${4 + (weapon.spread + spin) * 300 + (moved ? 5 : 0)}px`);
    $('scope').classList.toggle('hidden', !scoped);
    const board = $('board');
    board.classList.toggle('hidden', !keys.has('Tab'));
    if (keys.has('Tab')) board.innerHTML = screens.scoreboard(match, myId);
    drawRadar();
  }

  // ---------- Bild för bild ----------
  let last = 0, orbit = 0, shownSize = '';
  function frame(time) {
    // Fönstret har stängts: städa undan allt.
    if (!root.isConnected) {
      clearInterval(clock);
      listeners.forEach(([name, handler]) => document.removeEventListener(name, handler, true));
      link?.close();
      if (locked) document.exitPointerLock();
      renderer.dispose();
      renderer.forceContextLoss();
      sound.close();
      return;
    }
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (time - last) / 1000 || 0);
    last = time;

    const width = box.clientWidth, height = box.clientHeight;
    if (!width || !height) return; // minimerat
    if (shownSize !== `${width}x${height}`) {
      shownSize = `${width}x${height}`;
      pipeline.resize(width, height);
    }
    const dustPosition = dustGeometry.attributes.position;
    for (let i = 0; i < dustPosition.count; i++) dustPosition.setX(i, (dustPosition.getX(i) + dt * 0.25) % (W * CELL));
    dustPosition.needsUpdate = true;

    if (!match) {
      // Kameran flyger runt kartan bakom menyn.
      orbit += dt * 0.35;
      gun.visible = false;
      camera.fov = 45;
      // står i mitten av banan och tittar längs gången
      const bx = 19 * CELL, bz = 22.5 * CELL;
      camera.position.set(bx + Math.sin(orbit * 0.4) * 0.15, 1.55, bz);
      camera.lookAt(bx, 1.3, bz - 10);
      hero.visible = true;
      hero.position.set(bx + 0.95, 0, bz - 3.6);
      hero.rotation.y = -0.45 + Math.sin(orbit) * 0.06;
      camera.updateProjectionMatrix();
      pipeline.render();
      return;
    }

    if (shopOpen) {
      if (match.phase !== 'buy') closeShop();
      else drawShop();
    }
    if (match.round !== round) { // ny runda
      round = match.round;
      yaw = me().team === 'attack' ? Math.PI : 0;
      pitch = 0;
      scoped = false;
      health = 100;
      roundStart = shownKills = me().kills;
      holes.splice(0).forEach(hole => scene.remove(hole));
    }
    rewards();
    if (match.phase === 'over' && !resultShown) {
      resultShown = true;
      shopOpen = false;
      shopBox.classList.add('hidden');
      show(screens.dialog(match.winner === me().team ? 'Du vann matchen! 🏆' : 'Du förlorade matchen.', `${match.score.attack} – ${match.score.defend}`,
        '<button type="button" class="s-primary" data-quit>Till startmenyn</button>'));
      if (locked) document.exitPointerLock();
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      if (mode === 'host') link.broadcast({ t: 'state', state: snapshot(match) });
    }

    const step = mode === 'solo' && menuOpen() ? 0 : dt;
    const you = me();
    const view = you.alive ? you : match.fighters.find(f => f.alive && f.team === you.team) || you;
    recoil = Math.max(0, recoil - step * 0.25);
    kick = Math.max(0, kick - step * 7);
    flashTime -= step;
    bob += moved ? step * 11 : 0;
    aim += ((aiming && you.reloading <= 0 ? 1 : 0) - aim) * Math.min(1, step * 14);
    camera.position.set(view.x, EYE + (view.jumpHeight || 0) + (moved ? Math.sin(bob) * 0.04 : 0), view.z);
    camera.rotation.set((you.alive ? pitch : 0) + recoil, view === you ? yaw : view.yaw + Math.PI, 0);
    camera.fov = scoped ? 25 : 75 - aim * 20;
    camera.updateProjectionMatrix();

    if (you.weapon !== held) { held = you.weapon; kick = 0; flashTime = 0; }
    for (const [id, model] of Object.entries(weapons)) model.visible = id === you.weapon;
    gun.visible = you.alive && !scoped;
    const down = you.reloading > 0 ? Math.sin(Math.PI * Math.max(0, Math.min(1, 1 - you.reloading / WEAPONS[you.weapon].reload))) : 0;
    const sway = performance.now() / 900;
    gun.position.set(0.2 * (1 - aim) + Math.cos(bob / 2) * (moved ? 0.012 : 0) + Math.sin(sway) * 0.002,
      -0.19 + aim * 0.07 - down * 0.22 + Math.abs(Math.sin(bob / 2)) * (moved ? 0.018 : 0) + Math.cos(sway * 1.3) * 0.002,
      -0.5 + kick * 0.07);
    gun.rotation.set(kick * 0.09 - down * 0.7, 0.05 * (1 - aim), down * 0.5);
    if (you.weapon === 'knife') { // hugg i sidled, stöt framåt
      gun.position.x -= stab ? 0.08 * kick : 0.22 * Math.sin(kick * Math.PI);
      gun.position.z -= kick * (stab ? 0.32 : 0.14);
      gun.rotation.set(0.35, 0.3 - (stab ? 0 : kick * 0.9), -0.25);
      gun.position.x += 0.02; gun.position.y -= 0.025; gun.position.z -= 0.1;
    } else if (WEAPONS[you.weapon].nade) {
      gun.position.z -= kick * 0.35;
      gun.position.y += kick * 0.08;
    }
    const muzzle = weapons[you.weapon].userData.muzzle;
    flash.visible = flashTime > 0;
    flash.position.set(0, 0.022, muzzle - 0.05);
    flash.rotation.z = Math.random() * 3;
    flash.scale.setScalar(0.7 + Math.random() * 0.6);
    flashLight.position.z = muzzle;
    flashLight.intensity = flashTime > 0 ? 7 : 0;
    if (you.reloading > 0 && !reloading) sound.reload();
    reloading = you.reloading > 0;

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
      if (travelled > 0.005 && travelled < 1) { data.walk += travelled * 3.2; data.moving = 0.15; }
      data.moving = Math.max(0, (data.moving || 0) - step);
      // Andra hörs när de springer, och från rätt håll.
      data.pace = data.pace ?? 0;
      if (step > 0) data.pace += ((travelled < 1 ? travelled / step : 0) - data.pace) * Math.min(1, step * 6);
      data.stride = (data.stride || 0) + (travelled < 1 ? travelled : 0);
      if (f !== you && f !== view && f.alive && data.pace > 3.8 && data.stride > 1.9) {
        data.stride = 0;
        const dx = f.x - camera.position.x, dz = f.z - camera.position.z, distance = Math.hypot(dx, dz);
        if (distance < 22) sound.step(distance, (dx * Math.cos(camera.rotation.y) - dz * Math.sin(camera.rotation.y)) / (distance || 1) * 0.85);
      }
      data.x = f.x;
      data.z = f.z;
      data.fallen = f.alive ? 0 : Math.min(1, data.fallen + step * 3);
      data.legs.forEach(({ hip, knee }, n) => {
        const swing = data.moving ? Math.sin(data.walk + n * Math.PI) : 0;
        hip.rotation.x = swing * 0.55;
        knee.rotation.x = Math.max(0, -swing) * 0.9;
      });
      model.visible = !(f === view && f.alive) && !(f === you && !f.alive) && !(f.alive && Math.hypot(f.x - view.x, f.z - view.z) < 0.9); // inte mitt i kameran
      if (data.type !== f.weapon && WEAPONS[f.weapon]) data.hold(f.weapon);
      // jämnare rörelse mellan paketen från nätet
      const smooth = travelled < 4 && model.position.distanceTo(point.set(f.x, model.position.y, f.z)) < 4 ? Math.min(1, dt * 12) : 1;
      model.position.set(model.position.x + (f.x - model.position.x) * smooth, (f.jumpHeight || 0) + data.fallen * 0.2, model.position.z + (f.z - model.position.z) * smooth);
      model.rotation.set(-data.fallen * Math.PI / 2, f.yaw, 0);

      // Andras skott syns och hörs från rätt håll
      if (f !== you && f.shot > data.shot) {
        const dx = f.x - camera.position.x, dz = f.z - camera.position.z, distance = Math.hypot(dx, dz);
        const right = (dx * Math.cos(camera.rotation.y) - dz * Math.sin(camera.rotation.y)) / (distance || 1);
        if (f.weapon === 'knife') { sound.swing(distance, right * 0.8); data.shot = f.shot; return; }
        sound.shot(f.weapon, distance, f === view ? 0 : right * 0.8);
        const from = new THREE.Vector3(f.x + Math.sin(f.yaw) * 1.1, 1.26, f.z + Math.cos(f.yaw) * 1.1);
        const reach = wallDistance(f.x, f.z, Math.sin(f.yaw), Math.cos(f.yaw), 30);
        tracer(from, new THREE.Vector3(f.x + Math.sin(f.yaw) * reach, 1.2 + (Math.random() - 0.5) * 0.4, f.z + Math.cos(f.yaw) * reach));
      }
      data.shot = f.shot || 0;
    });
    bombModel.visible = match.bomb.planted;
    bombModel.position.set(match.bomb.x, 0.15, match.bomb.z);
    lamp.visible = beep > 0.08;
    drawNades(step);
    updateEffects(step);
    $('blind').style.opacity = view.alive ? Math.min(1, (view.blind || 0) / 1.3) : 0;

    drawHud();
    pipeline.render();
  }

  pipeline.setQuality(QUALITY[settings.quality] ? settings.quality : 'high');
  showMain('play');
  requestAnimationFrame(frame);
}
