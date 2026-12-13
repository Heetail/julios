// Startmeny, lobby, köpmeny, cases och inställningar.
import { WEAPONS } from './world.js';
import { MONEY, ARMOR_PRICE, GRENADE_PRICE, WIN_SCORE, MAX_RELOADS } from './match.js';
import { SKINS, RARITIES, CASE_PRICE } from './inventory.js';
import { QUALITY } from './graphics.js';
import { silhouette } from './profiles.js';

export const escape = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const levels = selected => `<div class="s-segment">${[['easy', 'Lätt'], ['medium', 'Medel'], ['hard', 'Svår']]
  .map(([id, name]) => `<button type="button" data-botlevel="${id}" class="${selected === id ? 'selected' : ''}">${name}</button>`).join('')}</div>`;

const skinCard = (s, extra = '') => `<div class="s-skin" style="--rarity:${RARITIES[s.rarity].color}">
  <span style="color:${s.colors[0]}">${silhouette(s.weapon)}</span><small>${WEAPONS[s.weapon].name}</small><b>${s.name}</b>${extra}</div>`;
export const reelCard = s => skinCard(s);

const NAV = [['play', '▶', 'Spela'], ['friends', '👥', 'Med vänner'], ['cases', '📦', 'Cases'], ['skins', '🎨', 'Skins'], ['settings', '⚙', 'Inställningar'], ['help', '⌨', 'Styrning']];

export function mainMenu(tab, ui) {
  const { inventory, settings, level, status } = ui;
  const pages = {
    play: () => `<h2>Mot botar</h2><p>Du och fyra botar mot fem botar. Först till ${WIN_SCORE} rundor.</p>
      <label>Svårighet</label>${levels(level)}
      <label>Din sida</label><div class="s-cards">
        <button type="button" class="s-card attack" data-solo="attack"><b>Anfall</b><span>Plantera bomben</span></button>
        <button type="button" class="s-card defend" data-solo="defend"><b>Försvar</b><span>Stoppa och desarmera</span></button></div>`,
    friends: () => `<h2>Spela med vänner</h2><p>En skapar ett rum och skickar koden. Upp till tio spelare, botar fyller resten.<br>Dela koden bara med folk du känner.</p>
      <label>Ditt namn</label><input class="s-input" data-name maxlength="12" value="${escape(settings.name)}" placeholder="Namn">
      <div class="s-row"><button type="button" class="s-primary" data-host>Skapa rum</button></div>
      <label>Eller gå med i en väns rum</label>
      <div class="s-row"><input class="s-input s-code" data-code maxlength="6" placeholder="KOD"><button type="button" class="s-primary" data-join>Gå med</button></div>
      <p class="s-status">${escape(status)}</p>`,
    cases: () => `<h2>JuliCase</h2>
      <div class="strike-reel"><div class="strike-strip"></div></div>
      <p class="strike-result">Tjäna mynt: 5 per utslagen, 10 per vunnen runda och 40 per vunnen match.</p>
      <button type="button" class="s-primary" data-open-case ${inventory.coins < CASE_PRICE ? 'disabled' : ''}>Öppna för ${CASE_PRICE} mynt</button>
      <p class="s-odds">${Object.values(RARITIES).map(r => `<b style="color:${r.color}">${r.name} ${Math.round(r.chance * 100)} %</b>`).join(' · ')}</p>`,
    skins: () => `<h2>Mina skins</h2><p>${inventory.skins.length} av ${SKINS.length}. Klicka för att använda.</p>
      <div class="s-grid">${SKINS.filter(s => inventory.skins.includes(s.id)).map(s => `<button type="button" data-equip="${s.id}" class="${inventory.equipped[s.weapon] === s.id ? 'selected' : ''}">${skinCard(s)}</button>`).join('') || '<p>Inga ännu. Öppna ett case!</p>'}</div>`,
    settings: () => `<h2>Inställningar</h2>
      <label>Grafik</label><div class="s-segment">${Object.entries(QUALITY).map(([id, q]) => `<button type="button" data-quality="${id}" class="${settings.quality === id ? 'selected' : ''}">${q.name}</button>`).join('')}</div>
      <p>Laggar det? Välj Medel eller Låg.</p>
      <label>Muskänslighet</label><input type="range" data-setting="sensitivity" min="0.3" max="2.5" step="0.1" value="${settings.sensitivity}">
      <label>Ljudvolym</label><input type="range" data-setting="volume" min="0" max="1" step="0.05" value="${settings.volume}">`,
    help: () => `<h2>Styrning</h2><table class="s-keys">${[['WASD', 'Gå'], ['Mellanslag', 'Hoppa'], ['Shift', 'Smyg'], ['Vänsterklick', 'Skjut / använd utrustning'], ['Högerklick', 'Sikta'], ['1 / 2 / 3 (match)', 'Välj vapen / kniv / granat'], ['G', 'Kasta granat'], ['R', `Ladda om (${MAX_RELOADS} gånger per runda)`], ['B', 'Köpmeny'], ['1–6 (köpfas)', 'Snabbköp vapen, skyddsväst eller granat'], ['E (håll)', 'Plantera eller desarmera'], ['Tab (håll)', 'Poängtavla'], ['Esc', 'Meny']]
      .map(([key, text]) => `<tr><th>${key}</th><td>${text}</td></tr>`).join('')}</table>`
  };
  return `<div class="s-main">
    <nav class="s-nav"><div class="strike-logo">JULI<span>STRIKE</span></div>
      ${NAV.map(([id, icon, name]) => `<button type="button" data-tab="${id}" class="${tab === id ? 'selected' : ''}"><i>${icon}</i><span>${name}</span></button>`).join('')}
      <div class="strike-coins">🪙 ${inventory.coins} mynt</div></nav>
    <section class="s-page"><div class="s-panel">${pages[tab]()}</div></section></div>`;
}

export function lobbyScreen({ isHost, code, players, me, level }) {
  const side = team => players.filter(p => p.team === team)
    .map(p => `<li>${escape(p.name)}${p.id === me ? ' <em>(du)</em>' : ''}</li>`).join('') + '<li class="bot">Botar fyller resten</li>';
  return `<div class="s-dialog wide"><h2>Rum</h2><div class="s-roomcode">${escape(code)}</div>
    <p>Skicka koden till dina vänner. Välj samma lag för att spela tillsammans, eller olika lag för att mötas.</p>
    <div class="s-cards">
      <button type="button" class="s-card attack" data-team="attack"><b>Anfall</b><ul>${side('attack')}</ul></button>
      <button type="button" class="s-card defend" data-team="defend"><b>Försvar</b><ul>${side('defend')}</ul></button></div>
    ${isHost ? `<label>Botarnas svårighet</label>${levels(level)}<button type="button" class="s-primary" data-start>Starta matchen</button>` : '<p class="s-status">Väntar på att värden startar…</p>'}
    <button type="button" class="s-ghost" data-quit>Lämna rummet</button></div>`;
}

export const dialog = (title, text, buttons) => `<div class="s-dialog"><h2>${escape(title)}</h2><p>${escape(text)}</p>${buttons}</div>`;

export function shop(you, timeLeft) {
  const stat = (name, value) => `<span class="s-stat"><i>${name}</i><u><s style="width:${Math.round(value * 100)}%"></s></u></span>`;
  const card = (id, key, name, price, art, stats, owned) => `
    <button type="button" class="s-item ${owned ? 'owned' : ''}" data-buy="${id}" ${!owned && you.money < price ? 'disabled' : ''}>
      <kbd>${key}</kbd><span class="s-art">${art}</span><b>${name}</b><em>${owned ? 'Ägs' : `$${price}`}</em>${stats}</button>`;
  const weapon = (id, key) => {
    const w = WEAPONS[id];
    return card(id, key, w.name, w.price, silhouette(id),
      stat('Skada', Math.min(1, w.damage / 115)) + stat('Eldtakt', Math.min(1, 0.075 / w.delay)) + stat('Magasin', w.mag / 30), you.weapon === id);
  };
  const columns = [
    ['Pistoler', weapon('pistol', 1)],
    ['K-pistar', weapon('smg', 2)],
    ['Gevär', weapon('rifle', 3) + weapon('sniper', 4)],
    ['Utrustning', card('armor', 5, 'Skyddsväst', ARMOR_PRICE, '<span class="s-vest">⛨</span>', stat('Skydd', 0.35), you.armor > 0) +
      card('grenade', 6, 'Splittergranat', GRENADE_PRICE, '<span class="s-vest">◉</span>', stat('Sprängradie', 0.8), you.grenades > 0)]
  ];
  return `<div class="s-shop">
    <header><div><h2>Köpmeny</h2><p>Vinst $${MONEY.win} · Förlust $${MONEY.loss} · Utslagen $${MONEY.kill}</p></div>
      <div class="s-money">$${you.money}<small data-left>${Math.ceil(timeLeft)} s</small></div></header>
    <div class="s-items">${columns.map(([name, items]) => `<div class="s-column"><h3>${name}</h3>${items}</div>`).join('')}</div>
    <button type="button" class="s-primary" data-shop-close>Stäng (B)</button></div>`;
}

export function scoreboard(match, myId) {
  const rows = team => match.fighters.filter(f => f.team === team).sort((a, b) => b.kills - a.kills)
    .map(f => `<tr class="${f.id === myId ? 'me' : ''} ${f.alive ? '' : 'down'}"><td>${escape(f.name)}</td><td>${f.kills}</td><td>${f.deaths}</td></tr>`).join('');
  return ['attack', 'defend'].map(team => `<table class="${team}"><caption>${team === 'attack' ? 'Anfall' : 'Försvar'} · ${match.score[team]}</caption>
    <tr><th>Spelare</th><th>Utslagna</th><th>Ute</th></tr>${rows(team)}</table>`).join('');
}
