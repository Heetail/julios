// En match: rundor, lag, pengar, bomb och botarnas beslut.
import { WEAPONS, LEVELS, cells, siteAt, move, canSee, findPath } from './world.js';

export const WIN_SCORE = 8;
export const MAX_RELOADS = 3;

// Du får bara ladda om tre gånger per runda. Botarna har ingen gräns.
export function reload(f) {
  if (!f.alive || f.reloading > 0 || f.ammo >= WEAPONS[f.weapon].mag) return false;
  if (f.human) {
    if (f.reloads <= 0) return false;
    f.reloads--;
  }
  f.reloading = WEAPONS[f.weapon].reload;
  return true;
}
const pick = (list, random) => list[Math.floor(random() * list.length)];

export function createMatch(level = 'medium', random = Math.random) {
  const match = {
    level: LEVELS[level], random,
    score: { attack: 0, defend: 0 }, money: 800, round: 0,
    fighters: [], events: []
  };

  for (let i = 0; i < 10; i++) {
    match.fighters.push({ id: i, team: i < 5 ? 'attack' : 'defend', human: i === 0, weapon: 'pistol' });
  }
  newRound(match);
  return match;
}

export function newRound(match) {
  match.round++;
  match.phase = 'buy';
  match.timer = 15;
  match.bomb = { planted: false, x: 0, z: 0, fuse: 35, progress: 0, defuse: 0, site: null };
  match.target = pick(['A', 'B'], match.random);

  const spawns = { attack: cells('T'), defend: cells('C') };
  const used = { attack: 0, defend: 0 };
  const guards = ['A', 'B', 'A', 'B', 'A'];

  match.fighters.forEach(f => {
    const survived = f.alive;
    Object.assign(f, spawns[f.team][used[f.team]]);
    f.alive = true;
    f.health = 100;
    if (!survived) f.weapon = 'pistol';
    if (!f.human) {
      // Botar köper bättre vapen efter de första rundorna.
      f.weapon = match.round < 3 ? 'pistol' : pick(['smg', 'rifle', 'rifle'], match.random);
      f.guard = pick(cells(guards[used[f.team]]), match.random);
    }
    used[f.team]++;
    Object.assign(f, { ammo: WEAPONS[f.weapon].mag, cooldown: 0, reloading: 0, reloads: MAX_RELOADS, seen: 0, path: [], think: 0, yaw: f.team === 'attack' ? 0 : Math.PI });
  });
}

export function buy(match, id) {
  const you = match.fighters[0], item = WEAPONS[id];
  if (match.phase !== 'buy' || !item || you.weapon === id || match.money < item.price) return false;
  match.money -= item.price;
  you.weapon = id;
  you.ammo = item.mag;
  you.reloading = 0;
  you.reloads = MAX_RELOADS;
  return true;
}

export function damage(match, attacker, target, amount) {
  if (!target.alive || match.phase !== 'live' && match.phase !== 'planted') return;
  target.health -= amount;
  if (target.health > 0) return;
  target.health = 0;
  target.alive = false;
  if (attacker.human) match.money = Math.min(16000, match.money + 300);
  const name = f => (f.human ? 'Du' : `${f.team === 'attack' ? 'Lagkamrat' : 'Fiende'} ${f.id % 5 + 1}`);
  match.events.push(`${name(attacker)} ⌖ ${name(target)}`);
}

function endRound(match, winner, reason) {
  match.score[winner]++;
  match.money = Math.min(16000, match.money + (winner === 'attack' ? 3000 : 1900));
  match.phase = match.score[winner] >= WIN_SCORE ? 'over' : 'end';
  match.timer = 4;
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
    if (bot.seen >= match.level.reaction && bot.cooldown <= 0 && bot.reloading <= 0) {
      bot.ammo--;
      bot.cooldown = gun.delay * 2.2;
      bot.shot = 0.06;
      const chance = match.level.accuracy * Math.max(0.25, 1 - distance(target) / 60);
      if (match.random() < chance) damage(match, bot, target, gun.damage * (match.random() < 0.12 ? 2.5 : 0.8));
    }
    return; // står still och skjuter
  }
  bot.seen = Math.max(0, bot.seen - dt);

  let goal = bot.guard;
  if (match.bomb.planted) goal = match.bomb;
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

// input: { use: true } när spelaren håller in E
export function update(match, dt, input = {}) {
  if (match.phase === 'over') return;
  match.timer -= dt;

  if (match.phase === 'buy') {
    if (match.timer <= 0) { match.phase = 'live'; match.timer = 100; }
    return;
  }
  if (match.phase === 'end') {
    if (match.timer <= 0) newRound(match);
    return;
  }

  for (const f of match.fighters) {
    if (!f.human && input.simulateBots === false) continue;
    if (!f.alive) continue;
    f.cooldown -= dt;
    f.shot = Math.max(0, (f.shot || 0) - dt);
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
    // Spelaren planterar med E. Är spelaren ute planterar en bot.
    const you = match.fighters[0];
    const planter = you.alive ? (input.use && siteAt(you.x, you.z) ? you : null)
      : alive('attack').find(f => siteAt(f.x, f.z));
    bomb.progress = planter ? bomb.progress + dt : 0;
    if (bomb.progress >= 3) {
      Object.assign(bomb, { planted: true, x: planter.x, z: planter.z, site: siteAt(planter.x, planter.z) });
      match.phase = 'planted';
      if (planter.human) match.money = Math.min(16000, match.money + 300);
      match.events.push(`Bomben är planterad på ${bomb.site}!`);
    }
  } else {
    bomb.fuse -= dt;
    const defuser = alive('defend').find(f => Math.hypot(f.x - bomb.x, f.z - bomb.z) < 1.8 && f.seen === 0);
    bomb.defuse = defuser ? bomb.defuse + dt : 0;
  }

  if (bomb.defuse >= 7) endRound(match, 'defend', 'Bomben desarmerades');
  else if (bomb.planted && bomb.fuse <= 0) endRound(match, 'attack', 'Bomben sprängdes');
  else if (!alive('defend').length) endRound(match, 'attack', 'Alla fiender är utslagna');
  else if (!alive('attack').length && !bomb.planted) endRound(match, 'defend', 'Ditt lag är utslaget');
  else if (!bomb.planted && match.timer <= 0) endRound(match, 'defend', 'Tiden tog slut');
}
