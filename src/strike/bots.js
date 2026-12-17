// Botarnas sinnen och beteende. De vet bara det de själva ser, hör eller får höra av laget.
import { WEAPONS, NADES, CELL, cells, move, canSee, inSmoke, findPath, center } from './world.js';
import { buy, equip, damage, throwNade } from './match.js';

const pick = (list, random) => list[Math.floor(random() * list.length)];
const angleTo = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
const turnDiff = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

// Ställen försvaret brukar hålla (rutor), och hållen de tittar mot.
const HOLDS = {
  A: [[3, 15], [6, 17], [4, 19], [7, 14]],
  B: [[13, 38], [20, 39], [16, 41], [19, 37]],
  mid: [[19, 22], [19, 18], [21, 24]]
};
const ENTRIES = {
  A: [[5, 23], [15, 23], [2, 21]],
  B: [[19, 34], [24, 36], [10, 33]],
  mid: [[19, 28], [26, 30], [16, 30]]
};

// ---------- Inköp ----------
export function botBuy(match, bot) {
  const random = match.random, money = () => bot.money;
  const armor = () => { if (bot.armor <= 0) buy(match, bot, 'armor'); };
  if (match.round === 1) {
    if (random() < 0.55) armor();
    else if (random() < 0.5) buy(match, bot, 'magnum');
    else buy(match, bot, pick(['flash', 'he'], random));
    return;
  }
  if (!bot.primary) {
    if (money() >= 5400 && random() < 0.25) buy(match, bot, 'sniper');
    else if (money() >= 3300) buy(match, bot, bot.team === 'attack' ? pick(['rifle', 'rifle', 'rifle', 'carbine'], random) : pick(['silenced', 'carbine', 'rifle'], random));
    else if (money() >= 2100 && (bot.lossStreak >= 2 || random() < 0.45)) buy(match, bot, pick(['smg', 'compact', 'shotgun', 'scout', 'carbine'], random));
    else if (money() >= 1500 && random() < 0.25) buy(match, bot, 'magnum'); // annars sparar den
    if (!bot.primary) return;
  }
  if (money() >= 650) armor();
  if (money() >= 500 && random() < 0.6) buy(match, bot, pick(['he', 'flash'], random));
  if (money() >= 1200 && random() < 0.3) buy(match, bot, 'smoke');
}

// Ställer om botens minne och plan inför en ny runda.
export function resetBot(match, bot, slot) {
  const random = match.random;
  const site = bot.team === 'attack' ? match.target : ['A', 'B', 'A', 'B', 'mid'][(slot + match.round) % 5];
  let route;
  if (bot.team === 'attack') { // en mellanstation på vägen till bombplatsen, så att inte alla går exakt samma väg
    const path = findPath(bot, cells(site)[Math.floor(cells(site).length / 2)]);
    route = path.length > 6 ? [path[Math.floor(path.length * (0.3 + random() * 0.4))]] : [];
  } else route = [pick(HOLDS[site], random)];
  bot.ai = {
    site, route: route.map(r => Array.isArray(r) ? center(r[0], r[1]) : r), step: 0, memory: null, seen: 0, target: -1, lost: 0,
    path: [], think: 0, burst: 0, pause: 0, strafe: 0, wait: bot.team === 'attack' ? random() * 4 : 0,
    look: bot.yaw, lookTime: 0, sneak: random() < 0.25
  };
}

// Ser boten figuren? Bara framåt (cirka 120 grader), inte genom väggar eller rök.
export function sees(match, bot, enemy) {
  if (bot.blind > 0.3) return false;
  const distance = Math.hypot(enemy.x - bot.x, enemy.z - bot.z);
  if (distance > 48) return false;
  const off = Math.abs(turnDiff(bot.yaw, angleTo(bot, enemy)));
  if (distance > 2.5 && off > 1.05) return false;
  return canSee(bot, enemy) && !inSmoke(bot, enemy, match.smokes);
}

// Ungefärlig plats: ju längre bort, desto sämre gissning.
function remember(match, bot, spot, certainty) {
  const vague = certainty === 'seen' ? 0 : Math.min(7, 1 + Math.hypot(spot.x - bot.x, spot.z - bot.z) * 0.18);
  bot.ai.memory = { x: spot.x + (match.random() - 0.5) * vague, z: spot.z + (match.random() - 0.5) * vague, age: 0, certainty };
}

function listen(match, bot, enemies) {
  for (const enemy of enemies) {
    const distance = Math.hypot(enemy.x - bot.x, enemy.z - bot.z);
    const shot = enemy.shot > 0 && enemy.weapon !== 'knife' && distance < (WEAPONS[enemy.weapon].quiet ? 9 : 34);
    const steps = enemy.pace > 4 && distance < 11; // den som smyger hörs inte
    if (!shot && !steps) continue;
    const known = bot.ai.memory;
    if (!known || known.age > 1.2) remember(match, bot, enemy, 'heard');
  }
}

// Laget ropar ut vad de ser, men det tar en stund och blir inte exakt.
function callOut(match, bot, enemy) {
  for (const mate of match.fighters) {
    if (mate === bot || mate.human || !mate.alive || mate.team !== bot.team) continue;
    if (match.random() < 0.85 && (!mate.ai.memory || mate.ai.memory.age > 2)) remember(match, mate, enemy, 'told'); // radion når hela laget
  }
}

function turn(bot, wanted, dt, speed) {
  const diff = turnDiff(bot.yaw, wanted);
  bot.yaw += Math.sign(diff) * Math.min(Math.abs(diff), speed * dt);
  return Math.abs(turnDiff(bot.yaw, wanted));
}

function walk(match, bot, goal, dt, speed) {
  const ai = bot.ai;
  if (Math.hypot(goal.x - bot.x, goal.z - bot.z) < 0.8) return true;
  ai.think -= dt;
  if (ai.think <= 0 || !ai.path.length) {
    ai.path = findPath(bot, goal);
    ai.think = 1.5 + match.random();
  }
  const next = ai.path[0] ?? goal;
  const dx = next.x - bot.x, dz = next.z - bot.z, left = Math.hypot(dx, dz);
  if (left < 0.45) { ai.path.shift(); return false; }
  const step = Math.min(left, speed * dt);
  move(bot, dx / left * step, dz / left * step);
  turn(bot, Math.atan2(dx, dz), dt, 6);
  return false;
}

// Står vakt: tittar mot ett håll och sveper lugnt med blicken.
function watch(match, bot, toward, dt) {
  const ai = bot.ai;
  ai.lookTime -= dt;
  if (ai.lookTime <= 0) {
    ai.lookTime = 1.2 + match.random() * 2.5;
    ai.look = angleTo(bot, toward) + (match.random() - 0.5) * 0.9;
  }
  turn(bot, ai.look, dt, 2.5);
}

function fight(match, bot, enemy, dt) {
  const ai = bot.ai, gun = WEAPONS[bot.weapon];
  const distance = Math.hypot(enemy.x - bot.x, enemy.z - bot.z);
  const off = turn(bot, angleTo(bot, enemy), dt, match.level.turn);
  ai.seen += dt;
  ai.lost = 0;

  const nade = NADES.find(id => id !== 'smoke' && bot.nades[id] > 0);
  if (nade && ai.seen > 0.25 && ai.seen < 0.35 && distance > 9 && distance < 22 && match.random() < 0.35) {
    const time = distance / 14, held = bot.weapon;
    equip(bot, nade);
    throwNade(match, bot, (enemy.x - bot.x) / time, 6 * time - 1.4 / time, (enemy.z - bot.z) / time);
    equip(bot, held);
    return;
  }

  // Sidsteg mellan salvorna, som en riktig spelare.
  if (ai.pause > 0) {
    ai.pause -= dt;
    if (distance > 4) move(bot, Math.cos(bot.yaw) * ai.strafe * 2.6 * dt, -Math.sin(bot.yaw) * ai.strafe * 2.6 * dt);
    return;
  }
  // Den som står still och vaktar en vinkel hinner skjuta först.
  const holding = bot.team === 'defend' && bot.pace < 1;
  if (ai.seen < match.level.reaction * (holding ? 0.55 : 1) || off > 0.3 || bot.cooldown > 0 || bot.reloading > 0 || bot.ammo <= 0) return;

  bot.ammo--;
  bot.cooldown = gun.delay * (gun.auto ? 1.6 : 1.9);
  bot.shot = 0.12;
  if (ai.burst <= 0) ai.burst = gun.auto ? 3 + Math.floor(match.random() * 4) : 1 + Math.floor(match.random() * 3);
  if (--ai.burst <= 0) {
    ai.pause = 0.2 + match.random() * 0.35;
    ai.strafe = pick([-1, 0, 1], match.random);
  }
  // Träffchansen ökar ju längre den siktat, och minskar på håll och mot rörliga mål.
  let chance = match.level.accuracy * (0.45 + Math.min(1, ai.seen) * 0.75) * Math.max(0.25, 1 - distance / 60);
  if (enemy.pace > 3) chance *= 0.65;
  if (gun.scope) chance *= 1.5;
  if (holding) chance *= 1.6;
  const power = gun.pellets ? gun.pellets * Math.max(0, 1 - distance / 22) : match.random() < match.level.head ? 3 : 0.85;
  if (match.random() < chance) damage(match, bot, enemy, gun.damage * power);
}

export function updateBot(match, bot, dt) {
  const ai = bot.ai;
  if (ai.memory) {
    ai.memory.age += dt;
    if (ai.memory.age > 9) ai.memory = null;
  }
  const enemies = match.fighters.filter(f => f.alive && f.team !== bot.team);
  listen(match, bot, enemies);

  // Blir man träffad vänder man sig mot skytten.
  if (bot.hitBy !== undefined) {
    const attacker = match.fighters[bot.hitBy];
    if (attacker?.alive) remember(match, bot, attacker, 'heard');
    bot.hitBy = undefined;
    ai.lookTime = 0;
  }

  const visible = enemies.filter(e => sees(match, bot, e))
    .sort((a, b) => Math.hypot(a.x - bot.x, a.z - bot.z) - Math.hypot(b.x - bot.x, b.z - bot.z));
  const target = visible.find(e => e.id === ai.target) || visible[0];
  if (target) {
    if (ai.target !== target.id) { ai.target = target.id; ai.seen = 0; callOut(match, bot, target); }
    remember(match, bot, target, 'seen');
    return fight(match, bot, target, dt);
  }
  ai.lost += dt;
  if (ai.lost > 1.5) { ai.target = -1; ai.seen = 0; }
  ai.pause = 0;
  if (bot.reloading <= 0 && bot.ammo < WEAPONS[bot.weapon].mag * 0.35 && ai.lost > 2) bot.ammo = 0; // laddar om i lugn och ro

  const speed = ai.sneak ? 3.2 : 4.5;
  const bomb = match.bomb;

  // Nyss sett eller hört något: sikta dit en stund.
  if (ai.memory && ai.memory.age < 1.4) return turn(bot, angleTo(bot, ai.memory), dt, 5);

  if (bomb.planted) {
    const near = Math.hypot(bomb.x - bot.x, bomb.z - bot.z);
    if (bot.team === 'defend') return walk(match, bot, bomb, dt, 4.6);
    if (near > 9) return walk(match, bot, bomb, dt, speed);
    return watch(match, bot, center(19, 28), dt);
  }

  if (ai.memory) { // kolla upp det, om det inte är för långt från det man ska hålla
    const far = Math.hypot(ai.memory.x - bot.x, ai.memory.z - bot.z);
    if (bot.team === 'attack' ? far < 16 : far < 55) {
      if (walk(match, bot, ai.memory, dt, speed)) ai.memory = null;
      return;
    }
  }

  if (bot.team === 'attack') {
    if (ai.wait > 0) { ai.wait -= dt; return watch(match, bot, ai.route[0] ?? cells(ai.site === 'mid' ? 'A' : ai.site)[0], dt); }
    if (ai.step < ai.route.length && ai.route[ai.step]) {
      if (walk(match, bot, ai.route[ai.step], dt, speed)) {
        ai.step++;
        ai.wait = match.random() < 0.5 ? 0.5 + match.random() * 2.5 : 0; // stannar och kikar
      }
      return;
    }
    const spots = cells(match.target);
    if (walk(match, bot, spots[bot.id % spots.length], dt, speed)) watch(match, bot, cells('C')[2], dt);
    return;
  }

  // Försvaret håller sin plats och tittar dit anfallet brukar komma.
  if (walk(match, bot, ai.route[0], dt, 4.4)) {
    // Växlar mellan ingångarna till sin plats.
    ai.entry ??= 0;
    if (ai.lookTime <= 0) ai.entry = Math.floor(match.random() * 3);
    watch(match, bot, center(...ENTRIES[ai.site][ai.entry]), dt);
  }
}
