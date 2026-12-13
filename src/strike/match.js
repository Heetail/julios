// Matchens regler: rundor, lag, pengar, bomb och botar. Körs hos den som är värd.
import { WEAPONS, LEVELS, cells, siteAt, solid, move, canSee, findPath } from './world.js';

export const WIN_SCORE = 8;
export const MAX_RELOADS = 3;
export const ARMOR_PRICE = 650;
export const MONEY = { start: 800, kill: 150, win: 2000, loss: 1200, plant: 200, max: 9000 };

const pick = (list, random) => list[Math.floor(random() * list.length)];
const pay = (f, amount) => { f.money = Math.min(MONEY.max, f.money + amount); };

// players: [{ team, name }] för riktiga spelare. Resten av platserna blir botar.
export function createMatch(level = 'medium', players = [{ team: 'attack', name: 'Du' }], random = Math.random) {
  const match = { level: LEVELS[level], random, score: { attack: 0, defend: 0 }, round: 0, fighters: [], events: [] };
  for (let i = 0; i < 10; i++) {
    const team = i < 5 ? 'attack' : 'defend';
    match.fighters.push({ id: i, team, human: false, name: `Bot ${i + 1}`, money: MONEY.start, kills: 0, deaths: 0, weapon: 'pistol', armor: 0 });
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

  const spawns = { attack: cells('T'), defend: cells('C') };
  const used = { attack: 0, defend: 0 };
  const guards = ['A', 'B', 'A', 'B', 'A'];

  match.fighters.forEach(f => {
    const survived = f.alive;
    Object.assign(f, spawns[f.team][used[f.team]]);
    f.alive = true;
    f.health = 100;
    if (!survived) { f.weapon = 'pistol'; f.armor = 0; }
    if (!f.human) {
      // Botar har ingen kassa: de får bättre vapen efter de första rundorna.
      if (match.round >= 3) f.weapon = pick(['pistol', 'smg', 'smg', 'rifle', 'rifle'], match.random);
      f.guard = pick(cells(guards[used[f.team]]), match.random);
    }
    used[f.team]++;
    Object.assign(f, { ammo: WEAPONS[f.weapon].mag, cooldown: 0, reloading: 0, reloads: MAX_RELOADS, seen: 0, shot: 0, use: false, path: [], think: 0, yaw: f.team === 'attack' ? Math.PI : 0 });
  });
}

export function buy(match, f, id) {
  if (match.phase !== 'buy' || !f.alive) return false;
  if (id === 'armor') {
    if (f.armor > 0 || f.money < ARMOR_PRICE) return false;
    f.money -= ARMOR_PRICE;
    f.armor = 100;
    return true;
  }
  const item = WEAPONS[id];
  if (!Object.hasOwn(WEAPONS, id) || f.weapon === id || f.money < item.price) return false;
  f.money -= item.price;
  Object.assign(f, { weapon: id, ammo: item.mag, reloading: 0, reloads: MAX_RELOADS });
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
  attacker.kills++;
  pay(attacker, MONEY.kill);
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
    }
    return true;
  }
  if (action.type === 'buy') return buy(match, f, action.item);
  if (action.type === 'reload') return reload(f);
  if (action.type === 'shot') {
    if (!f.alive || !fighting(match) || f.ammo <= 0 || f.reloading > 0 || f.cooldown > WEAPONS[f.weapon].delay * 0.6) return false;
    f.ammo--;
    f.cooldown = WEAPONS[f.weapon].delay;
    f.shot = 0.12;
    const target = match.fighters[action.target];
    if (target && target.team !== f.team) damage(match, f, target, WEAPONS[f.weapon].damage * (action.head ? 4 : 1));
    return true;
  }
  return false;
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
  const target = enemies.filter(f => distance(f) < 45 && canSee(bot, f)).sort((a, b) => distance(a) - distance(b))[0];
  const gun = WEAPONS[bot.weapon];

  if (target) {
    bot.yaw = Math.atan2(target.x - bot.x, target.z - bot.z);
    bot.seen += dt;
    if (bot.team === 'defend') match.alert = { x: target.x, z: target.z };
    if (bot.seen >= match.level.reaction * (bot.team === 'defend' ? 0.6 : 1) && bot.cooldown <= 0 && bot.reloading <= 0 && bot.ammo > 0) {
      bot.ammo--;
      bot.cooldown = gun.delay * 2.2;
      bot.shot = 0.12;
      const chance = match.level.accuracy * Math.max(0.25, 1 - distance(target) / 60);
      const edge = bot.team === 'defend' ? 1.45 : 1; // försvararen står beredd
      if (match.random() < chance * edge) damage(match, bot, target, gun.damage * (match.random() < 0.12 ? 2.5 : 0.8));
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
  if (match.phase === 'end') {
    if (match.timer <= 0) newRound(match);
    return;
  }

  for (const f of match.fighters) {
    if (!f.alive) continue;
    f.cooldown -= dt;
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
  const { phase, timer, score, round, bomb, events, winner, reason } = match;
  return { phase, timer, score, round, bomb, events, winner, reason, fighters };
}
