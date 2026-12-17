// Spelets regler, karta och botar. Ingen grafik här.
export const CELL = 3;

// Banan "Hägring", ritad av Julius.
// # vägg, x låda, A/B bombplatser, T anfallarnas start, C försvararnas start
export const MAP = [
  '#################################',
  '#                               #',
  '#            CCCCC              #',
  '#            CCCCC        x     #',
  '#       x                       #',
  '#         ########  #####    ####',
  '#         ########  #####    ####',
  '#    #############  #####    ####',
  '#    #############  #####    ####',
  '#    #############  #####    ####',
  '#    #############  #####    ####',
  '#    #############  ##### x  ####',
  '#         ########  ##### x  ####',
  '# AAAAAA  ########  #####    ####',
  '# AAAAAA  ####      #####    ####',
  '# AxAAAA  ####      #####    ####',
  '# AAAAAA  ####      #####    ####',
  '# AAAAAA  ####      #####    ####',
  '# AAAAAA  ########  #####    ####',
  '#  x      ########  #####    ####',
  '#           ######  #####    ####',
  '#      x    ######  #####   x####',
  '#           ######  #####    ####',
  '#                   #####    ####',
  '##############  ##           ####',
  '##############  ##   x       ####',
  '##############  ##   ###     ####',
  '##############  ##   ###     ####',
  '##############  ##  x###     ####',
  '##############  ##   ###      ###',
  '##############  ##   ###x     ###',
  '#               ##   ###      ###',
  '#                #      ###   ###',
  '#                       ###   ###',
  '#   ################    ### x ###',
  '#   ################    ###   ###',
  '#   ####                  #  x###',
  '#   ####    xBBBBBBBBB    #   ###',
  '#   ####    BBBBBBBBBBx   #   ###',
  '#   ####    BBBBBBxBBB    #   ###',
  '#   ####    BBxBBBBBBB    #   ###',
  '#   ####  x BBBBBBBBBB    # x ###',
  '#   ####    BBBBBBBBBB    #   ###',
  '#   ####                  #   ###',
  '#   #######################   ###',
  '#   #######################   ###',
  '#        x   TTTTT    x         #',
  '#            TTTTT              #',
  '#################################'
];
export const W = MAP[0].length;
export const H = MAP.length;

// Platsnamn: [namn, x0, z0, x1, z1] i rutor
const ZONES = [
  ['T-bas', 9, 46, 21, 47],
  ['CT-bas', 9, 1, 22, 4],
  ['A', 1, 13, 9, 22],
  ['Gården', 1, 5, 9, 12],
  ['Kanalen', 18, 7, 19, 23],
  ['Fickan', 14, 24, 16, 31],
  ['Vänstra gången', 1, 30, 16, 33],
  ['Vänstra vägen', 1, 34, 5, 47],
  ['Ingång B', 18, 32, 25, 35],
  ['B', 8, 36, 25, 43],
  ['Mitten', 18, 24, 25, 31],
  ['Högra gången', 25, 5, 31, 27],
  ['Högra vägen', 27, 28, 31, 47],
  ['Övre gången', 1, 1, 31, 6],
  ['Baksidan', 8, 44, 26, 47]
];
export function zoneAt(x, z) {
  const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
  return ZONES.find(([, x0, z0, x1, z1]) => cx >= x0 && cx <= x1 && cz >= z0 && cz <= z1)?.[0] ?? '';
}

// slot: 1 huvudvapen, 2 pistol, 3 kniv, 4 granat
export const WEAPONS = {
  knife: { name: 'Kniv', slot: 3, price: 0, damage: 40, heavy: 70, range: 2.4, delay: 0.45, mag: 1, reload: 1, spread: 0, auto: false, kill: 450 },
  pistol: { name: 'Pistol', slot: 2, price: 0, damage: 28, delay: 0.22, mag: 12, reload: 1.4, spread: 0.014, auto: false },
  magnum: { name: 'Tung pistol', slot: 2, price: 700, damage: 55, delay: 0.45, mag: 7, reload: 1.8, spread: 0.018, auto: false },
  compact: { name: 'Mini-k-pist', slot: 1, price: 1050, damage: 20, delay: 0.065, mag: 25, reload: 1.7, spread: 0.033, auto: true },
  smg: { name: 'K-pist', slot: 1, price: 1400, damage: 24, delay: 0.075, mag: 30, reload: 2.0, spread: 0.028, auto: true },
  shotgun: { name: 'Hagelgevär', slot: 1, price: 1100, damage: 14, pellets: 8, delay: 0.85, mag: 7, reload: 2.8, spread: 0.055, auto: false },
  lmg: { name: 'Kulspruta', slot: 1, price: 5000, damage: 31, delay: 0.085, mag: 100, reload: 5.0, spread: 0.032, auto: true },
  carbine: { name: 'Lätt karbin', slot: 1, price: 2000, damage: 29, delay: 0.095, mag: 25, reload: 2.1, spread: 0.014, auto: true },
  rifle: { name: 'Automatgevär', slot: 1, price: 2700, damage: 34, delay: 0.1, mag: 30, reload: 2.3, spread: 0.012, auto: true },
  silenced: { name: 'Tyst karbin', slot: 1, price: 3100, damage: 32, delay: 0.1, mag: 25, reload: 2.4, spread: 0.008, auto: true, quiet: true },
  scout: { name: 'Lätt prickskytte', slot: 1, price: 1700, damage: 75, delay: 1.0, mag: 10, reload: 2.6, spread: 0.03, auto: false, scope: true },
  sniper: { name: 'Tungt prickskytte', slot: 1, price: 4500, damage: 115, delay: 1.3, mag: 5, reload: 3.0, spread: 0.045, auto: false, scope: true },
  he: { name: 'Spränggranat', slot: 4, price: 300, damage: 0, delay: 0.8, mag: 1, reload: 1, spread: 0, auto: false, nade: true },
  flash: { name: 'Ljusgranat', slot: 4, price: 200, damage: 0, delay: 0.8, mag: 1, reload: 1, spread: 0, auto: false, nade: true },
  smoke: { name: 'Rökgranat', slot: 4, price: 300, damage: 0, delay: 0.8, mag: 1, reload: 1, spread: 0, auto: false, nade: true }
};
export const NADES = ['he', 'flash', 'smoke'];
export const SMOKE_RADIUS = 3.2;

// Går siktlinjen genom ett rökmoln?
export function inSmoke(a, b, smokes) {
  const dx = b.x - a.x, dz = b.z - a.z, length = dx * dx + dz * dz || 1;
  return smokes.some(s => {
    const t = Math.max(0, Math.min(1, ((s.x - a.x) * dx + (s.z - a.z) * dz) / length));
    return Math.hypot(a.x + dx * t - s.x, a.z + dz * t - s.z) < SMOKE_RADIUS;
  });
}

export const LEVELS = {
  easy: { name: 'Lätt', reaction: 0.75, accuracy: 0.22, head: 0.06, turn: 4 },
  medium: { name: 'Medel', reaction: 0.48, accuracy: 0.34, head: 0.12, turn: 6 },
  hard: { name: 'Svår', reaction: 0.28, accuracy: 0.48, head: 0.2, turn: 9 }
};

export const cellAt = (x, z) => MAP[Math.floor(z / CELL)]?.[Math.floor(x / CELL)] ?? '#';
export const solid = (x, z) => '#x'.includes(cellAt(x, z));
export const siteAt = (x, z) => ('AB'.includes(cellAt(x, z)) ? cellAt(x, z) : null);
export const center = (cx, cz) => ({ x: (cx + 0.5) * CELL, z: (cz + 0.5) * CELL });

export function cells(letter) {
  const found = [];
  MAP.forEach((row, z) => [...row].forEach((c, x) => { if (c === letter) found.push(center(x, z)); }));
  return found;
}

// Flyttar en figur och stoppar den vid väggar (en axel i taget så man glider).
export function move(body, dx, dz, radius = 0.45) {
  const blocked = (x, z) => [-radius, radius].some(a => [-radius, radius].some(b => solid(x + a, z + b)));
  if (!blocked(body.x + dx, body.z)) body.x += dx;
  if (!blocked(body.x, body.z + dz)) body.z += dz;
}

// Hur långt man ser eller skjuter innan något är i vägen.
export function wallDistance(x, z, dirX, dirZ, max = 100) {
  for (let d = 0; d < max; d += 0.15) if (solid(x + dirX * d, z + dirZ * d)) return d;
  return max;
}

export function canSee(a, b) {
  const distance = Math.hypot(b.x - a.x, b.z - a.z);
  return distance < 0.1 || wallDistance(a.x, a.z, (b.x - a.x) / distance, (b.z - a.z) / distance, distance) >= distance;
}

// Kortaste vägen mellan två punkter (bredden-först-sökning i rutnätet).
export function findPath(from, to) {
  const key = (x, z) => z * W + x;
  const sx = Math.floor(from.x / CELL), sz = Math.floor(from.z / CELL);
  const tx = Math.floor(to.x / CELL), tz = Math.floor(to.z / CELL);
  const came = new Map([[key(sx, sz), null]]);
  const queue = [[sx, sz]];

  while (queue.length) {
    const [x, z] = queue.shift();
    if (x === tx && z === tz) {
      const path = [];
      for (let k = key(x, z); came.get(k) !== null; k = came.get(k)) path.unshift(center(k % W, Math.floor(k / W)));
      return path;
    }
    for (const [nx, nz] of [[x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]]) {
      const c = MAP[nz]?.[nx];
      if (!c || '#x'.includes(c) || came.has(key(nx, nz))) continue;
      came.set(key(nx, nz), key(x, z));
      queue.push([nx, nz]);
    }
  }
  return [];
}
