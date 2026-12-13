// Matchens regler: rundor, lag, pengar, bomb och botar. Körs hos den som är värd.
import { WEAPONS, NADES, LEVELS, CELL, MAP, cells, siteAt, solid, move, canSee, inSmoke, findPath } from './world.js';

export const WIN_SCORE = 8;
export const MAX_RELOADS = 3;
export const ARMOR_PRICE = 650;
export const MONEY = { start: 800, kill: 150, win: 2000, loss: 1200, plant: 200, max: 9000 };

const pick = (list, random) => list[Math.floor(random() * list.length)];
const pay = (f, amount) => { f.money = Math.min(MONEY.max, f.money + amount); };

// players: [{ team, name }] för riktiga spelare. Resten av platserna blir botar.
export function createMatch(level = 'medium', players = [{ team: 'attack', name: 'Du' }], random = Math.random) {
  const match = { level: LEVELS[level], random, score: { attack: 0, defend: 0 }, round: 0, fighters: [], events: [], booms: [], boomId: 0 };
  for (let i = 0; i < 10; i++) {
    const team = i < 5 ? 'attack' : 'defend';
    match.fighters.push({ id: i, team, human: false, name: `Bot ${i + 1}`, money: MONEY.start, kills: 0, deaths: 0, weapon: 'pistol', primary: null, secondary: 'pistol', armor: 0 });
  }
  const ids = players.map(player => {
    const f = match.fighters.find(x => x.team === player.team && !x.human);
    if (!f) return null;
    Object.assign(f, { human: true, name: player.name });
    return f.id;
  });
  match.players = ids;
  newRound(match);
  return match;
}

export function newRound(match) {
  match.round++;
  match.phase = 'buy';
  match.timer = 15;
  match.bomb = { planted: false, x: 0, z: 0, fuse: 35, progress: 0, defuse: 0, site: null };
  match.target = pick(['A', 'B'], match.random);
  match.alert = null;
  match.nades = [];
  match.smokes = [];

  const spawns = { attack: cells('T'), defend: cells('C') };
  const used = { attack: 0, defend: 0 };
  const guards = ['A', 'B', 'A', 'B', 'A'];

  match.fighters.forEach(f => {
    const survived = f.alive;
    Object.assign(f, spawns[f.team][used[f.team]]);
    f.alive = true;
    f.health = 100;
    if (!survived) { f.primary = null; f.secondary = 'pistol'; f.armor = 0; f.nades = { he: 0, flash: 0, smoke: 0 }; }
    if (!f.human) {
      // Botar har ingen kassa: de får bättre vapen efter de första rundorna.
      if (match.round >= 3) f.primary = pick([null, 'compact', 'smg', 'shotgun', 'carbine', 'rifle', 'rifle', 'silenced', 'scout'], match.random);
      f.nades = { he: 0, flash: 0, smoke: 0 };
      if (match.round >= 2 && match.random() < 0.3) f.nades[match.random() < 0.6 ? 'he' : 'flash'] = 1;
      f.guard = pick(cells(guards[used[f.team]]), match.random);
    }
    used[f.team]++;
    f.weapon = f.primary || f.secondary;
    f.stash = {}; // ammunition för vapnen man inte håller i
    Object.assign(f, { jumpHeight: 0, jumpVelocity: 0, blind: 0, ammo: WEAPONS[f.weapon].mag, cooldown: 0, reloading: 0, reloads: MAX_RELOADS, seen: 0, shot: 0, use: false, path: [], think: 0, yaw: f.team === 'attack' ? Math.PI : 0 });
  });
}

export const owns = (f, id) => id === 'knife' || f.primary === id || f.secondary === id || f.nades[id] > 0;

// Byt vapen. Magasinet sparas för varje vapen.
export function equip(f, id) {
  if (!f.alive || f.weapon === id || !Object.hasOwn(WEAPONS, id) || !owns(f, id)) return false;
  f.stash[f.weapon] = { ammo: f.ammo, reloads: f.reloads };
  const kept = f.stash[id] ?? { ammo: WEAPONS[id].mag, reloads: MAX_RELOADS };
  Object.assign(f, { weapon: id, ammo: kept.ammo, reloads: kept.reloads, reloading: 0, cooldown: 0.3 });
  return true;
}

export function buy(match, f, id) {
  if (match.phase !== 'buy' || !f.alive) return false;
  if (id === 'armor') {
    if (f.armor > 0 || f.money < ARMOR_PRICE) return false;
    f.money -= ARMOR_PRICE;
    f.armor = 100;
    return true;
  }
  if (!Object.hasOwn(WEAPONS, id) || owns(f, id)) return false;
  const item = WEAPONS[id];
  if (f.money < item.price) return false;
  f.money -= item.price;
  if (item.nade) {
    f.nades[id] = 1;
    return true;
  }
  f[item.slot === 1 ? 'primary' : 'secondary'] = id;
  delete f.stash[id];
  equip(f, id);
  f.cooldown = 0;
  return true;
}

// Riktiga spelare får bara ladda om tre gånger per runda.
export function reload(f) {
  if (!f.alive || f.reloading > 0 || f.ammo >= WEAPONS[f.weapon].mag) return false;
  if (f.human) {
    if (f.reloads <= 0) return false;
    f.reloads--;
  }
  f.reloading = WEAPONS[f.weapon].reload;
  return true;
}

const fighting = match => match.phase === 'live' || match.phase === 'planted';

export function damage(match, attacker, target, amount) {
  if (!target.alive || !fighting(match)) return;
  if (target.armor > 0) {
    amount *= 0.65;
    target.armor = Math.max(0, target.armor - amount * 0.6);
  }
  target.health -= amount;
  if (target.health > 0) return;
  target.health = 0;
  target.alive = false;
  target.deaths++;
  if (attacker !== target) {
    attacker.kills++;
    pay(attacker, WEAPONS[attacker.weapon].kill ?? MONEY.kill);
  }
  match.events.push(`${attacker.name} ⌖ ${target.name}`);
  if (match.events.length > 6) match.events.shift();
}

// Något en spelare gör. Allt kontrolleras, eftersom det kan komma från nätet.
export function act(match, f, action) {
  if (!f || !action || typeof action !== 'object') return false;
  if (action.type === 'move') {
    const { x, z, yaw, use } = action;
    if (![x, z, yaw].every(Number.isFinite)) return false;
    f.yaw = yaw;
    f.use = Boolean(use);
    if (f.alive && match.phase !== 'buy' && action.round === match.round && Math.hypot(x - f.x, z - f.z) < 4 && !solid(x, z)) {
      f.x = x;
      f.z = z;
      if (action.jump === true && fighting(match) && f.jumpHeight <= 0) f.jumpVelocity = 5.2;
    }
    return true;
  }
  if (action.type === 'buy') return buy(match, f, action.item);
  if (action.type === 'reload') return reload(f);
  if (action.type === 'equip') return equip(f, action.item);
  if (action.type === 'shot') {
    const gun = WEAPONS[f.weapon];
    if (!f.alive || !fighting(match) || f.ammo <= 0 || f.reloading > 0 || f.cooldown > gun.delay * 0.6) return false;
    if (gun.nade) {
      const d = action.dir;
      if (!Array.isArray(d) || d.length !== 3 || !d.every(Number.isFinite)) return false;
      const length = Math.hypot(...d) || 1, speed = action.heavy ? 9 : 18;
      throwNade(match, f, d[0] / length * speed, d[1] / length * speed + 2.5, d[2] / length * speed);
      return true;
    }
    if (f.weapon !== 'knife') f.ammo--;
    f.cooldown = gun.delay * (f.weapon === 'knife' && action.heavy ? 2 : 1);
    f.shot = 0.12;
    const target = match.fighters[action.target];
    if (target && target.team !== f.team) {
      let amount = gun.damage * (action.head ? 4 : 1);
      if (f.weapon === 'knife') {
        if (Math.hypot(target.x - f.x, target.z - f.z) > gun.range + 1) return true;
        const behind = Math.cos(target.yaw - Math.atan2(target.x - f.x, target.z - f.z)) > 0.5;
        amount = behind ? 200 : action.heavy ? gun.heavy : gun.damage;
      } else if (gun.pellets) {
        const hits = Math.floor(Number(action.pellets));
        amount = gun.damage * (hits > 0 ? Math.min(gun.pellets, hits) : 0);
      }
      damage(match, f, target, amount);
    }
    return true;
  }
  return false;
}

function throwNade(match, f, vx, vy, vz) {
  const type = f.weapon;
  f.nades[type] = 0;
  delete f.stash[type];
  match.nades.push({ type, owner: f.id, x: f.x, y: 1.6 + f.jumpHeight, z: f.z, vx, vy, vz, fuse: type === 'smoke' ? 2.2 : 1.7 });
  equip(f, f.primary || f.secondary);
  f.cooldown = 0.5;
  f.shot = 0;
}

// Är punkten inne i en vägg eller låda?
const blocked = (x, y, z) => solid(x, z) && y < (MAP[Math.floor(z / CELL)]?.[Math.floor(x / CELL)] === 'x' ? 2.5 : 4);

function explode(match, nade) {
  const owner = match.fighters[nade.owner];
  match.booms.push({ id: ++match.boomId, type: nade.type, x: nade.x, y: nade.y, z: nade.z });
  if (match.booms.length > 8) match.booms.shift();
  if (nade.type === 'smoke') {
    match.smokes.push({ id: match.boomId, x: nade.x, z: nade.z, time: 15 });
    return;
  }
  for (const f of match.fighters) {
    if (!f.alive) continue;
    const dx = nade.x - f.x, dz = nade.z - f.z, distance = Math.hypot(dx, dz);
    if (!canSee(f, nade)) continue;
    if (nade.type === 'he') {
      // Ingen skada på lagkamrater, men man kan skada sig själv.
      if (distance < 9 && (f === owner || f.team !== owner.team)) damage(match, owner, f, 95 * (1 - distance / 9));
    } else if (distance < 30 && !inSmoke(f, nade, match.smokes)) {
      const facing = distance < 1 ? 1 : Math.cos(f.yaw - Math.atan2(dx, dz));
      f.blind = Math.max(f.blind, (facing > 0.3 ? 3.2 : facing > -0.3 ? 1.6 : 0.5) * (1 - distance / 45));
    }
  }
}

export function updateNades(match, dt) {
  match.smokes = match.smokes.filter(s => (s.time -= dt) > 0);
  match.nades = match.nades.filter(n => {
    n.fuse -= dt;
    n.vy -= 12 * dt;
    const bounce = 0.5;
    if (blocked(n.x + n.vx * dt, n.y, n.z)) n.vx *= -bounce; else n.x += n.vx * dt;
    if (blocked(n.x, n.y, n.z + n.vz * dt)) n.vz *= -bounce; else n.z += n.vz * dt;
    n.y += n.vy * dt;
    if (n.y < 0.1) {
      n.y = 0.1;
      n.vy = Math.abs(n.vy) * 0.4;
      n.vx *= 0.7;
      n.vz *= 0.7;
    }
    if (n.fuse > 0) return true;
    explode(match, n);
    return false;
  });
}

// En spelare som lämnar ersätts av en bot.
export function leave(match, f) {
  if (!f) return;
  f.human = false;
  f.use = false;
  f.name = `Bot ${f.id + 1}`;
  f.guard = pick(cells('A'), match.random);
  f.path = [];
  f.think = 0;
}

function endRound(match, winner, reason) {
  match.score[winner]++;
  match.fighters.forEach(f => pay(f, f.team === winner ? MONEY.win : MONEY.loss));
  match.phase = match.score[winner] >= WIN_SCORE ? 'over' : 'end';
  match.timer = 5;
  match.winner = winner;
  match.reason = reason;
}

function updateBot(match, bot, dt) {
  const enemies = match.fighters.filter(f => f.alive && f.team !== bot.team);
  const distance = f => Math.hypot(f.x - bot.x, f.z - bot.z);
  const target = bot.blind > 0 ? null : enemies.filter(f => distance(f) < 45 && canSee(bot, f) && !inSmoke(bot, f, match.smokes)).sort((a, b) => distance(a) - distance(b))[0];
  const gun = WEAPONS[bot.weapon];

  if (target) {
    bot.yaw = Math.atan2(target.x - bot.x, target.z - bot.z);
    bot.seen += dt;
    if (bot.team === 'defend') match.alert = { x: target.x, z: target.z };
    // Ibland kastar en bot sin granat först.
    const nade = NADES.find(id => bot.nades[id] > 0);
    if (nade && bot.seen >= 0.2 && distance(target) > 9 && distance(target) < 22) {
      const time = distance(target) / 14, held = bot.weapon;
      equip(bot, nade);
      throwNade(match, bot, (target.x - bot.x) / time, 6 * time - 1.4 / time, (target.z - bot.z) / time);
      equip(bot, held);
      return;
    }
    if (bot.seen >= match.level.reaction * (bot.team === 'defend' ? 0.6 : 1) && bot.cooldown <= 0 && bot.reloading <= 0 && bot.ammo > 0) {
      bot.ammo--;
      bot.cooldown = gun.delay * 2.2;
      bot.shot = 0.12;
      const chance = match.level.accuracy * Math.max(0.25, 1 - distance(target) / 60);
      const edge = bot.team === 'defend' ? 1.45 : 1; // försvararen står beredd
      const power = gun.pellets ? gun.pellets * Math.max(0, 1 - distance(target) / 22) : match.random() < 0.12 ? 2.5 : 0.8;
      if (match.random() < chance * edge) damage(match, bot, target, gun.damage * power);
    }
    return; // står still och skjuter
  }
  bot.seen = Math.max(0, bot.seen - dt);

  let goal = bot.guard;
  if (match.bomb.planted) goal = match.bomb;
  else if (bot.team === 'defend' && match.alert) goal = match.alert; // hjälp till där fienden syns
  else if (bot.team === 'attack') goal = cells(match.target)[bot.id % 5];

  bot.think -= dt;
  if (bot.think <= 0) {
    bot.path = findPath(bot, goal);
    bot.think = 1 + match.random();
  }
  const next = bot.path[0] ?? goal;
  const dx = next.x - bot.x, dz = next.z - bot.z, left = Math.hypot(dx, dz);
  if (left < 0.4) { bot.path.shift(); return; }
  const step = Math.min(left, 4.2 * dt);
  bot.yaw = Math.atan2(dx, dz);
  move(bot, dx / left * step, dz / left * step);
}

export function update(match, dt) {
  if (match.phase === 'over') return;
  match.timer -= dt;

  if (match.phase === 'buy') {
    if (match.timer <= 0) { match.phase = 'live'; match.timer = 115; }
    return;
  }
  updateNades(match, dt);
  if (match.phase === 'end') {
    if (match.timer <= 0) newRound(match);
    return;
  }

  for (const f of match.fighters) {
    if (!f.alive) continue;
    f.cooldown -= dt;
    f.blind = Math.max(0, f.blind - dt);
    if (f.jumpVelocity !== 0 || f.jumpHeight > 0) {
      f.jumpHeight = Math.max(0, f.jumpHeight + f.jumpVelocity * dt);
      f.jumpVelocity = f.jumpHeight > 0 ? f.jumpVelocity - 14 * dt : 0;
    }
    f.shot = Math.max(0, f.shot - dt);
    if (f.reloading > 0) {
      f.reloading -= dt;
      if (f.reloading <= 0) f.ammo = WEAPONS[f.weapon].mag;
    } else if (f.ammo <= 0) {
      reload(f);
    }
    if (!f.human) updateBot(match, f, dt);
  }

  const bomb = match.bomb;
  const alive = team => match.fighters.filter(f => f.alive && f.team === team);

  if (!bomb.planted) {
    // Spelare planterar med E. Finns ingen spelare kvar i anfallet gör en bot det.
    const attackers = alive('attack');
    const humans = attackers.filter(f => f.human);
    const planter = humans.length ? humans.find(f => f.use && siteAt(f.x, f.z)) : attackers.find(f => siteAt(f.x, f.z));
    bomb.progress = planter ? bomb.progress + dt : 0;
    if (bomb.progress >= 3) {
      Object.assign(bomb, { planted: true, x: planter.x, z: planter.z, site: siteAt(planter.x, planter.z) });
      match.phase = 'planted';
      pay(planter, MONEY.plant);
      match.events.push(`Bomben är planterad på ${bomb.site}!`);
    }
  } else {
    bomb.fuse -= dt;
    const near = f => Math.hypot(f.x - bomb.x, f.z - bomb.z) < 1.8;
    const defuser = alive('defend').find(f => near(f) && (f.human ? f.use : f.seen === 0));
    bomb.defuse = defuser ? bomb.defuse + dt : 0;
  }

  if (bomb.defuse >= 7) endRound(match, 'defend', 'Bomben desarmerades');
  else if (bomb.planted && bomb.fuse <= 0) endRound(match, 'attack', 'Bomben sprängdes');
  else if (!alive('defend').length) endRound(match, 'attack', 'Försvaret är utslaget');
  else if (!alive('attack').length && !bomb.planted) endRound(match, 'defend', 'Anfallet är utslaget');
  else if (!bomb.planted && match.timer <= 0) endRound(match, 'defend', 'Tiden tog slut');
}

// Det som skickas till vännerna över nätet.
export function snapshot(match) {
  const fighters = match.fighters.map(({ path, guard, think, ...f }) => f);
  const { phase, timer, score, round, bomb, events, winner, reason, nades, smokes, booms } = match;
  return { phase, timer, score, round, bomb, events, winner, reason, nades, smokes, booms, fighters };
}
