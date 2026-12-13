// Mynt, cases och utseenden (skins). Allt tjänas genom att spela.
export const CASE_PRICE = 100;

export const RARITIES = {
  common: { name: 'Vanlig', color: '#7d9cc0', chance: 0.60 },
  rare: { name: 'Sällsynt', color: '#4b69ff', chance: 0.27 },
  epic: { name: 'Episk', color: '#c34bff', chance: 0.10 },
  legendary: { name: 'Legendarisk', color: '#ffc83d', chance: 0.03 }
};

const skin = (weapon, name, rarity, colors) => ({ id: `${weapon}-${name}`, weapon, name, rarity, colors });
export const SKINS = [
  skin('pistol', 'Öken', 'common', ['#c2a46f', '#8c7448']),
  skin('smg', 'Skog', 'common', ['#56703d', '#2f3d24']),
  skin('rifle', 'Betong', 'common', ['#8d9195', '#53575c']),
  skin('sniper', 'Lera', 'common', ['#8a5d43', '#53372a']),
  skin('pistol', 'Havet', 'rare', ['#1f8fbf', '#0d3f6b']),
  skin('smg', 'Neon', 'rare', ['#19e6c1', '#1b1b3a']),
  skin('rifle', 'Lava', 'epic', ['#ff5a1f', '#3a0d0d']),
  skin('sniper', 'Norrsken', 'epic', ['#7c4dff', '#2ee6a8']),
  skin('rifle', 'JuliOS', 'legendary', ['#b57bff', '#8ff0e0']),
  skin('sniper', 'Guld', 'legendary', ['#ffd45a', '#a8740f']),
  skin('magnum', 'Rost', 'common', ['#9a5b34', '#4d4a47']),
  skin('shotgun', 'Is', 'rare', ['#cfefff', '#3b7ea8']),
  skin('knife', 'Damast', 'epic', ['#aeb6c2', '#2b3038']),
  skin('knife', 'Solnedgång', 'legendary', ['#ff4fa3', '#ffd23e'])
];

export function load(storage = localStorage) {
  try {
    const saved = JSON.parse(storage.getItem('julios-strike'));
    if (saved) return { coins: saved.coins || 0, skins: saved.skins || [], equipped: saved.equipped || {} };
  } catch { /* börja om */ }
  return { coins: 300, skins: [], equipped: {} };
}

export function save(inventory, storage = localStorage) {
  try { storage.setItem('julios-strike', JSON.stringify(inventory)); } catch { /* fullt */ }
}

export function roll(random = Math.random) {
  let value = random(), rarity = 'common';
  for (const [id, r] of Object.entries(RARITIES)) {
    if (value < r.chance) { rarity = id; break; }
    value -= r.chance;
  }
  const options = SKINS.filter(s => s.rarity === rarity);
  return options[Math.floor(random() * options.length)];
}

// Öppnar ett case. Får man något man redan har får man tillbaka 40 mynt.
export function openCase(inventory, random = Math.random) {
  if (inventory.coins < CASE_PRICE) return null;
  inventory.coins -= CASE_PRICE;
  const won = roll(random);
  const duplicate = inventory.skins.includes(won.id);
  if (duplicate) inventory.coins += 40;
  else inventory.skins.push(won.id);
  return { skin: won, duplicate };
}
