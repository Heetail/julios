
import './style.css';
import { initUpdateNotice } from './update.js';
import { initTerminal } from './terminal.js';
import { renderAppStore, wireAppStoreEvents } from './appstore.js';

const app = document.querySelector('#app');

const DOWNLOAD_URL = 'https://github.com/Heetail/julios/releases/latest/download/JuliOS-Setup.exe';

const icons = {
  files: '📁',
  notes: '📝',
  calculator: '🧮',
  browser: '🌐',
  settings: '⚙️',
  about: '💜',
  calendar: '📅',
  todo: '✅',
  gallery: '🖼️',
  store: '🛍️',
  strike: '🎯'
};

const defaults = {
  theme: 'dark',
  wallpaper: 'aurora',
  username: 'JuliOS User',
  accent: 'purple'
};

const accents = {
  purple: '#9b70ed',
  blue: '#4595ed',
  green: '#36b982',
  pink: '#ed69ad'
};

function readJSON(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[char]));
}

const savedFiles = readJSON('julios-files', []);

const state = {
  windows: [],
  active: null,
  startOpen: false,
  settings: { ...defaults, ...readJSON('julios-settings', {}) },
  notes: localStorage.getItem('julios-notes') || '',
  files: Array.isArray(savedFiles)
    ? savedFiles.map((item, index) =>
        typeof item === 'string'
          ? { id: `old-${index}`, name: item, type: 'file', parent: null, content: '' }
          : item
      )
    : [],
  events: readJSON('julios-events', []),
  tasks: readJSON('julios-tasks', []),
  images: readJSON('julios-images', []),
  folder: null,
  browserUrl: 'https://example.com'
};

let topZ = 10;

const apps = [
  { id: 'files', name: 'Filer', icon: icons.files },
  { id: 'notes', name: 'Anteckningar', icon: icons.notes },
  { id: 'calculator', name: 'Miniräknare', icon: icons.calculator },
  { id: 'browser', name: 'Webbläsare', icon: icons.browser },
  { id: 'settings', name: 'Inställningar', icon: icons.settings },
  { id: 'about', name: 'Om JuliOS', icon: icons.about },
  { id: 'calendar', name: 'Kalender', icon: icons.calendar },
  { id: 'todo', name: 'Att göra', icon: icons.todo },
  { id: 'gallery', name: 'Galleri', icon: icons.gallery },
  { id: 'store', name: 'App Store', icon: icons.store },
  { id: 'strike', name: 'JuliStrike', icon: icons.strike }
];

function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    toast('Det finns inte tillräckligt med lagringsutrymme!');
    return false;
  }
}

function saveFiles() {
  save('julios-files', state.files);
}

function saveEvents() {
  save('julios-events', state.events);
}

function saveTasks() {
  save('julios-tasks', state.tasks);
}

function saveImages() {
  save('julios-images', state.images);
}

function saveSettings() {
  localStorage.setItem('julios-settings', JSON.stringify(state.settings));
  document.body.dataset.theme = state.settings.theme;
  document.body.dataset.wallpaper = state.settings.wallpaper;
  document.documentElement.style.setProperty(
    '--accent',
    accents[state.settings.accent] || accents.purple
  );
}

saveSettings();

function toast(message) {
  const element = document.querySelector('#toast');
  if (!element) return;

  element.textContent = message;
  element.classList.add('show');

  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => element.classList.remove('show'), 2200);
}

function renderShell() {
  app.innerHTML = `
    <main class="desktop">
      <div class="desktop-top">
        <div class="brand">
          <img class="brand-mark" src="./icon.svg" alt=""> JuliOS
        </div>
        <div class="top-right">
          <span id="date-time"></span>
          <button class="top-power" id="close-all">⏻</button>
        </div>
      </div>

      <section class="desktop-icons">
        ${apps.map(a => `
          <button class="desktop-icon" data-open="${a.id}">
            <span>${a.icon}</span>
            <small>${a.name}</small>
          </button>
        `).join('')}
      </section>

      <div id="window-layer"></div>

      <div class="dock-wrap">
        <nav class="dock">
          ${apps.map(a => `
            <button class="dock-app" data-open="${a.id}" title="${a.name}">
              ${a.icon}
            </button>
          `).join('')}
          <span class="dock-separator"></span>
          <button class="dock-app" id="start-button">☰</button>
        </nav>
      </div>

      <div id="start-menu" class="start-menu hidden">
        <div class="start-heading">JuliOS <span>Appar</span></div>
        <div class="start-grid">
          ${apps.map(a => `
            <button data-open="${a.id}">
              <b>${a.icon}</b>
              <span>${a.name}</span>
            </button>
          `).join('')}
        </div>
        <div class="start-footer">
          <span>Inloggad som ${escapeHtml(state.settings.username)}</span>
          <button id="start-settings">⚙</button>
        </div>
      </div>

      <div id="toast" class="toast"></div>
    </main>
  `;

  updateClock();

  if (window.juliosClock) clearInterval(window.juliosClock);
  window.juliosClock = setInterval(updateClock, 1000);

  app.querySelectorAll('[data-open]').forEach(button => {
    button.addEventListener('click', () => openApp(button.dataset.open));
  });

  document.querySelector('#start-button').addEventListener('click', () => toggleStart());

  document.querySelector('#start-settings').addEventListener('click', () => {
    toggleStart(false);
    openApp('settings');
  });

  document.querySelector('#close-all').addEventListener('click', () => {
    if (document.querySelector('.window.dirty') && !confirm('Det finns osparade ändringar. Stäng alla ändå?')) return;

    state.windows = [];
    state.active = null;
    renderWindows();
  });
}

function updateClock() {
  const element = document.querySelector('#date-time');

  if (element) {
    element.textContent = new Intl.DateTimeFormat('sv-SE', {
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit'
    }).format(new Date());
  }
}

function toggleStart(force) {
  state.startOpen = typeof force === 'boolean' ? force : !state.startOpen;
  document.querySelector('#start-menu')
    ?.classList.toggle('hidden', !state.startOpen);
}

function openApp(id) {
  toggleStart(false);

  const existing = state.windows.find(w => w.id === id);

  if (existing) {
    existing.minimized = false;
    renderWindows();
    focusWindow(id);
    return;
  }

  state.windows.push({
    id,
    title: apps.find(a => a.id === id)?.name || id,
    minimized: false,
    maximized: false
  });

  state.active = id;
  renderWindows();
}

// Varje fil får ett eget redigeringsfönster.
function openFile(fileId) {
  const item = state.files.find(file => file.id === fileId);
  if (!item) return;

  const id = `file:${fileId}`;
  const existing = state.windows.find(w => w.id === id);

  if (existing) existing.minimized = false;
  else state.windows.push({ id, title: item.name, minimized: false, maximized: false });

  state.active = id;
  renderWindows();
  document.querySelector(`[data-window="${id}"] textarea`)?.focus();
}

function isDirty(id) {
  return document.querySelector(`[data-window="${id}"]`)?.classList.contains('dirty');
}

function closeWindow(id) {
  if (isDirty(id) && !confirm('Filen har osparade ändringar. Stäng ändå?')) return;

  state.windows = state.windows.filter(w => w.id !== id);
  state.active = [...state.windows].reverse().find(w => !w.minimized)?.id || null;
  renderWindows();
}

function minimizeWindow(id) {
  const win = state.windows.find(w => w.id === id);
  if (win) win.minimized = true;

  state.active = [...state.windows].reverse().find(w => !w.minimized)?.id || null;
  renderWindows();
}

function focusWindow(id) {
  state.active = id;
  const target = document.querySelector(`[data-window="${id}"]`);
  if (target && !target.classList.contains('active')) target.style.zIndex = ++topZ;

  document.querySelectorAll('.window').forEach(element => {
    element.classList.toggle('active', element === target);
  });
}

function maximizeWindow(id) {
  const win = state.windows.find(w => w.id === id);
  const element = document.querySelector(`[data-window="${id}"]`);

  if (!win || !element) return;

  win.maximized = !win.maximized;
  element.classList.toggle('maximized', win.maximized);
}

function makeDraggable(element) {
  const bar = element.querySelector('[data-drag]');
  let startX, startY, originalX, originalY;

  bar.addEventListener('pointerdown', event => {
    if (event.target.closest('button') || element.classList.contains('maximized')) return;

    const rect = element.getBoundingClientRect();

    startX = event.clientX;
    startY = event.clientY;
    originalX = rect.left;
    originalY = rect.top;

    bar.setPointerCapture(event.pointerId);

    const move = ev => {
      element.style.left = `${Math.max(5, originalX + ev.clientX - startX)}px`;
      element.style.top = `${Math.max(40, originalY + ev.clientY - startY)}px`;
      element.style.transform = 'none';
    };

    const stop = () => {
      bar.removeEventListener('pointermove', move);
      bar.removeEventListener('pointerup', stop);
      bar.removeEventListener('pointercancel', stop);
    };

    bar.addEventListener('pointermove', move);
    bar.addEventListener('pointerup', stop);
    bar.addEventListener('pointercancel', stop);
  });
}

// Skapar nya fönster, tar bort stängda och gömmer minimerade.
// Fönster som redan finns ritas inte om, så innehållet ligger kvar.
function renderWindows() {
  const layer = document.querySelector('#window-layer');
  if (!layer) return;

  layer.querySelectorAll('.window').forEach(element => {
    if (!state.windows.some(w => w.id === element.dataset.window)) element.remove();
  });

  state.windows.forEach((w, index) => {
    const element = layer.querySelector(`[data-window="${w.id}"]`) || createWindow(layer, w, index);
    element.classList.toggle('hidden', w.minimized);
  });

  if (state.active) focusWindow(state.active);
}

function createWindow(layer, w, index) {
  layer.insertAdjacentHTML('beforeend', `
    <section class="window" data-window="${w.id}" style="--window-index:${index}">
      <header class="window-titlebar" data-drag="${w.id}">
        <div class="window-title">
          <span>${w.id.startsWith('file:') ? '📄' : icons[w.id] || '📦'}</span>${escapeHtml(w.title)}
        </div>
        <div class="window-controls">
          <button data-min aria-label="Minimera">−</button>
          <button data-max aria-label="Maximera">□</button>
          <button data-close aria-label="Stäng">×</button>
        </div>
      </header>
      <div class="window-content">${renderApp(w.id)}</div>
    </section>`);

  const element = layer.lastElementChild;
  element.querySelector('[data-min]').addEventListener('click', () => minimizeWindow(w.id));
  element.querySelector('[data-max]').addEventListener('click', () => maximizeWindow(w.id));
  element.querySelector('[data-close]').addEventListener('click', () => closeWindow(w.id));
  element.addEventListener('pointerdown', () => focusWindow(w.id));
  makeDraggable(element);
  wireAppEvents(element);
  return element;
}

// Ritar om innehållet i ett enda fönster.
function refreshApp(id) {
  const element = document.querySelector(`[data-window="${id}"]`);
  if (!element) return;
  element.querySelector('.window-content').innerHTML = renderApp(id);
  wireAppEvents(element);
}

function renderApp(id) {
  if (id.startsWith('file:')) return renderEditor(id.slice(5));

  if (id === 'notes') {
    return `
      <div class="app-pad">
        <div class="app-intro">
          <h2>Anteckningar</h2>
          <p>Dina anteckningar sparas automatiskt.</p>
        </div>
        <textarea id="notes-area" placeholder="Skriv något...">${escapeHtml(state.notes)}</textarea>
        <div class="subtle-line">Autosparning är aktiverad</div>
      </div>
    `;
  }

  if (id === 'files') return renderFiles();

  if (id === 'calculator') {
    return `
      <div class="calculator">
        <div class="calc-display" id="calc-display">0</div>
        <div class="calc-grid">
          ${['C','⌫','÷','×','7','8','9','−','4','5','6','+','1','2','3','=','0','.']
            .map(k => `
              <button class="calc-key ${['÷','×','−','+','='].includes(k) ? 'operator' : ''}"
                data-key="${k}">${k}</button>
            `).join('')}
        </div>
      </div>
    `;
  }

  if (id === 'browser') {
    return `
      <div class="app-pad">
        <div class="app-intro">
          <h2>Webbläsare</h2>
          <p>Skriv en webbadress.</p>
        </div>
        <form id="browser-form" class="browser-form">
          <input id="browser-url" value="${escapeHtml(state.browserUrl)}" placeholder="https://example.com">
          <button type="submit">Gå</button>
          <button type="button" id="browser-external">Ny flik ↗</button>
        </form>
        <iframe id="browser-frame" title="Webbläsarfönster" src="about:blank"
          style="width:100%;height:380px;border:1px solid rgba(150,150,180,.3);border-radius:12px;background:white;margin-top:12px">
        </iframe>
        <p class="hint">Vissa webbplatser blockerar inbäddning. Då kan du använda Ny flik.</p>
      </div>
    `;
  }

  if (id === 'settings') return renderSettings();
  if (id === 'calendar') return renderCalendar();
  if (id === 'todo') return renderTodo();
  if (id === 'gallery') return renderGallery();
  if (id === 'store') return renderAppStore();
  if (id === 'strike') return '<div class="strike-root" tabindex="-1">Laddar spelet…</div>';

  return `
    <div class="about-screen">
      <img class="about-logo" src="./icon.svg" alt="JuliOS">
      <h2>JuliOS</h2>
      <p>Version <span class="app-version">${escapeHtml(document.body.dataset.version || '1.3.0')}</span></p>
      <p>Ett litet skrivbord. Stora möjligheter.</p>
      <div class="about-tag">Made for your desktop ✦</div>
    </div>
  `;
}

function renderEditor(fileId) {
  const item = state.files.find(file => file.id === fileId);

  return `
    <div class="editor">
      <div class="editor-bar">
        <button type="button" class="settings-action editor-save">Spara</button>
        <span class="editor-status">Sparad</span>
      </div>
      <textarea class="editor-text" spellcheck="false" placeholder="Skriv något...">${escapeHtml(item?.content || '')}</textarea>
    </div>
  `;
}

function wireEditor(element) {
  const fileId = element.dataset.window.slice(5);
  const text = element.querySelector('.editor-text');
  const status = element.querySelector('.editor-status');

  const setDirty = dirty => {
    element.classList.toggle('dirty', dirty);
    status.textContent = dirty ? '● Inte sparad' : 'Sparad';
  };

  const saveFile = () => {
    const item = state.files.find(file => file.id === fileId);
    if (!item) return;

    const previous = item.content;
    item.content = text.value;

    if (save('julios-files', state.files)) setDirty(false);
    else item.content = previous;
  };

  text.addEventListener('input', () => {
    const item = state.files.find(file => file.id === fileId);
    setDirty(text.value !== (item?.content || ''));
  });

  element.querySelector('.editor-save').addEventListener('click', saveFile);

  element.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      saveFile();
    }
  });
}

function renderFiles() {
  const folder = state.folder;
  const entries = state.files.filter(item => item.parent === folder);

  return `
    <div class="app-pad">
      <div class="app-intro">
        <h2>Filer</h2>
        <p>Skapa mappar och filer i JuliOS.</p>
      </div>
      <div class="file-add">
        ${folder ? '<button id="folder-up" type="button">← Tillbaka</button>' : ''}
        <input id="new-item-name" placeholder="Namn på fil eller mapp..." maxlength="60">
        <button id="create-folder" type="button">＋ Mapp</button>
        <button id="create-file" type="button">＋ Fil</button>
      </div>
      <div class="file-list">
        ${entries.length ? entries.map(item => `
          <div class="file-row">
            <button class="file-open" data-file-open="${item.id}" type="button">
              ${item.type === 'folder' ? '📁' : '📄'} ${escapeHtml(item.name)}
            </button>
            <button data-file-delete="${item.id}" type="button">Ta bort</button>
          </div>
        `).join('') : '<div class="empty-state">Mappen är tom. Skapa något ovan!</div>'}
      </div>
      <p class="hint">Detta är en lokal filhanterare i JuliOS, separat från Windows mappar.</p>
    </div>
  `;
}

function renderCalendar() {
  const events = [...state.events].sort((a, b) => a.date.localeCompare(b.date));

  return `
    <div class="app-pad">
      <div class="app-intro">
        <h2>📅 Kalender</h2>
        <p>Planera dina dagar och spara viktiga händelser.</p>
      </div>

      <form id="event-form" class="new-app-form">
        <input id="event-title" placeholder="Vad händer?" maxlength="60" required>
        <input id="event-date" type="date" required>
        <button type="submit">＋ Lägg till</button>
      </form>

      <h3 class="app-subheading">Händelser</h3>

      <div class="new-app-list">
        ${state.events.length ? events.map(event => `
          <div class="new-app-item">
            <div>
              <b>${escapeHtml(event.title)}</b>
              <small>${escapeHtml(event.date)}</small>
            </div>
            <button data-delete-event="${event.id}" type="button">×</button>
          </div>
        `).join('') : '<p class="empty-state">Inga händelser ännu.</p>'}
      </div>
    </div>
  `;
}

function renderTodo() {
  return `
    <div class="app-pad">
      <div class="app-intro">
        <h2>✅ Att göra</h2>
        <p>Håll koll på allt du behöver göra.</p>
      </div>

      <form id="task-form" class="new-app-form">
        <input id="task-title" placeholder="Skriv en uppgift..." maxlength="100" required>
        <button type="submit">＋ Lägg till</button>
      </form>

      <div class="new-app-list">
        ${state.tasks.length ? state.tasks.map(task => `
          <div class="new-app-item ${task.done ? 'task-done' : ''}">
            <label>
              <input type="checkbox" data-toggle-task="${task.id}" ${task.done ? 'checked' : ''}>
              <span>${escapeHtml(task.title)}</span>
            </label>
            <button data-delete-task="${task.id}" type="button">×</button>
          </div>
        `).join('') : '<p class="empty-state">Du har inga uppgifter ännu.</p>'}
      </div>

      <p class="hint">${state.tasks.filter(task => task.done).length} av ${state.tasks.length} uppgifter klara.</p>
    </div>
  `;
}

function renderGallery() {
  return `
    <div class="app-pad">
      <div class="app-intro">
        <h2>🖼️ Galleri</h2>
        <p>Dina bilder samlade på ett ställe.</p>
      </div>

      <label class="gallery-upload">
        <span>＋ Ladda upp bilder</span>
        <input id="gallery-upload" type="file" accept="image/*" multiple hidden>
      </label>

      <div class="gallery-grid">
        ${state.images.length ? state.images.map(image => `
          <div class="gallery-item">
            <img src="${image.data}" alt="${escapeHtml(image.name)}">
            <div>
              <small>${escapeHtml(image.name)}</small>
              <button data-delete-image="${image.id}" type="button">Ta bort</button>
            </div>
          </div>
        `).join('') : '<p class="empty-state">Ladda upp din första bild!</p>'}
      </div>

      <p class="hint">Bilder på högst 1,5 MB per bild sparas lokalt i JuliOS.</p>
    </div>
  `;
}

function renderSettings() {
  return `
    <div class="app-pad">
      <div class="app-intro">
        <h2>Inställningar</h2>
        <p>Kontrollpanelen för JuliOS.</p>
      </div>

      <div class="settings-section">
        <div class="settings-section-title">Personlig profil</div>
        <div class="settings-card">
          <b>👤 Användarnamn</b>
          <p>Välj vad du vill kallas.</p>
          <input class="settings-input" id="username-input"
            maxlength="25" value="${escapeHtml(state.settings.username)}">
          <button class="settings-action" id="save-username">Spara profil</button>
        </div>
      </div>

      <div class="settings-section">
        <div class="settings-section-title">Utseende</div>

        <div class="settings-card">
          <div class="settings-card-header">
            <b>🌓 Färgtema</b>
            <select id="theme-select">
              <option value="dark" ${state.settings.theme === 'dark' ? 'selected' : ''}>Mörkt</option>
              <option value="light" ${state.settings.theme === 'light' ? 'selected' : ''}>Ljust</option>
            </select>
          </div>
        </div>

        <div class="settings-card">
          <div class="settings-card-header">
            <b>🌌 Bakgrund</b>
            <select id="wallpaper-select">
              <option value="aurora" ${state.settings.wallpaper === 'aurora' ? 'selected' : ''}>Lila norrsken</option>
              <option value="ocean" ${state.settings.wallpaper === 'ocean' ? 'selected' : ''}>Blå ocean</option>
              <option value="sunset" ${state.settings.wallpaper === 'sunset' ? 'selected' : ''}>Solnedgång</option>
              <option value="forest" ${state.settings.wallpaper === 'forest' ? 'selected' : ''}>Grön skog</option>
            </select>
          </div>
        </div>

        <div class="settings-card">
          <b>🎨 Accentfärg</b>
          <div class="accent-colors">
            ${Object.entries(accents).map(([name, color]) => `
              <button class="accent-color ${state.settings.accent === name ? 'selected' : ''}"
                data-accent="${name}" style="background:${color}" type="button"></button>
            `).join('')}
          </div>
        </div>
      </div>

      <div class="settings-section">
        <div class="settings-section-title">System</div>
        <div class="settings-card">
          <button class="danger-button" id="reset-os">Återställ JuliOS</button>
          <p>Tar bort lokala anteckningar, filer och inställningar.</p>
        </div>
      </div>
    </div>
  `;
}

function normalizeUrl(value) {
  let url = value.trim();
  if (!url) throw new Error('Skriv en webbadress först.');
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;

  const parsed = new URL(url);
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Ogiltig webbadress.');
  }
  return parsed.href;
}

function wireAppEvents(layer) {
  const strike = layer.querySelector('.strike-root');
  if (strike) {
    import('./strike/game.js')
      .then(game => game.startStrike(strike))
      .catch(error => {
        console.error('JuliStrike kunde inte laddas:', error);
        strike.innerHTML = `<div class="strike-error-panel">
          <h2>JuliStrike kunde inte starta</h2>
          <p>${String(error?.message || error)}</p>
          <p>Stäng spelet och öppna det igen. Om felet fortsätter behöver vi feltexten ovan.</p>
        </div>`;
      });
  }

  if (layer.querySelector('.editor')) wireEditor(layer);

  if (layer.querySelector('.app-store')) {
    wireAppStoreEvents(layer, () => refreshApp('store'));
  }

  const notes = layer.querySelector('#notes-area');

  if (notes) {
    notes.addEventListener('input', () => {
      state.notes = notes.value;
      localStorage.setItem('julios-notes', state.notes);
    });
  }

  function createItem(type) {
    const input = layer.querySelector('#new-item-name');
    const name = input.value.trim();

    if (!name) return toast('Skriv ett namn först.');

    const duplicate = state.files.some(item =>
      item.parent === state.folder && item.name.toLowerCase() === name.toLowerCase()
    );

    if (duplicate) return toast('Namnet används redan.');

    state.files.push({
      id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name,
      type,
      parent: state.folder,
      content: ''
    });

    saveFiles();
    refreshApp('files');
  }

  layer.querySelector('#create-folder')?.addEventListener('click', () => createItem('folder'));
  layer.querySelector('#create-file')?.addEventListener('click', () => createItem('file'));

  layer.querySelector('#folder-up')?.addEventListener('click', () => {
    const folder = state.files.find(item => item.id === state.folder);
    state.folder = folder?.parent ?? null;
    refreshApp('files');
  });

  layer.querySelectorAll('[data-file-open]').forEach(button => {
    button.addEventListener('click', () => {
      const item = state.files.find(file => file.id === button.dataset.fileOpen);
      if (!item) return;

      if (item.type === 'folder') {
        state.folder = item.id;
        refreshApp('files');
      } else {
        openFile(item.id);
      }
    });
  });

  layer.querySelectorAll('[data-file-delete]').forEach(button => {
    button.addEventListener('click', () => {
      const id = button.dataset.fileDelete;
      const remove = new Set([id]);

      let changed = true;
      while (changed) {
        changed = false;
        state.files.forEach(item => {
          if (remove.has(item.parent) && !remove.has(item.id)) {
            remove.add(item.id);
            changed = true;
          }
        });
      }

      const unsaved = [...remove].some(fileId => isDirty(`file:${fileId}`));
      if (unsaved && !confirm('Det finns osparade ändringar. Ta bort ändå?')) return;

      state.files = state.files.filter(item => !remove.has(item.id));
      state.windows = state.windows.filter(w => !remove.has(w.id.slice(5)));
      if (!state.windows.some(w => w.id === state.active)) state.active = null;
      renderWindows();
      if (remove.has(state.folder)) state.folder = null;

      saveFiles();
      refreshApp('files');
    });
  });

  const display = layer.querySelector('#calc-display');

  if (display) {
    let expression = '';

    layer.querySelectorAll('[data-key]').forEach(button => {
      button.addEventListener('click', () => {
        const key = button.dataset.key;

        if (key === 'C') expression = '';
        else if (key === '⌫') expression = expression.slice(0, -1);
        else if (key === '=') {
          try {
            const safe = expression
              .replaceAll('×', '*')
              .replaceAll('÷', '/')
              .replaceAll('−', '-');

            if (!safe || !/^[0-9+\-*/().\s]+$/.test(safe)) throw new Error();

            const result = Function(`"use strict"; return (${safe})`)();
            if (!Number.isFinite(result)) throw new Error();

            expression = String(Number(result.toFixed(8)));
          } catch {
            expression = '';
            display.textContent = 'Ogiltigt uttryck';
            return;
          }
        } else expression += key;

        display.textContent = expression
          ? expression.replaceAll('*', '×').replaceAll('/', '÷').replaceAll('-', '−')
          : '0';
      });
    });
  }

  const browserForm = layer.querySelector('#browser-form');
  const browserInput = layer.querySelector('#browser-url');
  const browserFrame = layer.querySelector('#browser-frame');

  function navigate(external = false) {
    try {
      const url = normalizeUrl(browserInput.value);
      state.browserUrl = url;

      if (external) {
        window.open(url, '_blank', 'noopener,noreferrer');
      } else {
        browserFrame.src = url;
      }
    } catch (error) {
      toast(error.message);
    }
  }

  browserForm?.addEventListener('submit', event => {
    event.preventDefault();
    navigate();
  });

  layer.querySelector('#browser-external')?.addEventListener('click', () => navigate(true));

  layer.querySelector('#theme-select')?.addEventListener('change', event => {
    state.settings.theme = event.target.value;
    saveSettings();
  });

  layer.querySelector('#wallpaper-select')?.addEventListener('change', event => {
    state.settings.wallpaper = event.target.value;
    saveSettings();
  });

  layer.querySelectorAll('[data-accent]').forEach(button => {
    button.addEventListener('click', () => {
      state.settings.accent = button.dataset.accent;
      saveSettings();

      layer.querySelectorAll('[data-accent]').forEach(item => {
        item.classList.toggle('selected', item.dataset.accent === state.settings.accent);
      });

      toast('Accentfärgen har ändrats!');
    });
  });

  layer.querySelector('#save-username')?.addEventListener('click', () => {
    const username = layer.querySelector('#username-input').value.trim();

    if (!username) return toast('Skriv ett användarnamn först.');

    state.settings.username = username.slice(0, 25);
    saveSettings();

    const footer = document.querySelector('.start-footer span');
    if (footer) footer.textContent = `Inloggad som ${state.settings.username}`;

    toast('Profilen har sparats!');
  });

  layer.querySelector('#reset-os')?.addEventListener('click', () => {
    if (!confirm('Vill du återställa JuliOS?')) return;

    [
      'julios-notes',
      'julios-files',
      'julios-settings',
      'julios-events',
      'julios-tasks',
      'julios-images',
      'julios-strike',
      'julios-strike-settings'
    ].forEach(key => localStorage.removeItem(key));

    location.reload();
  });

  // Kalender
  layer.querySelector('#event-form')?.addEventListener('submit', event => {
    event.preventDefault();

    const title = layer.querySelector('#event-title').value.trim();
    const date = layer.querySelector('#event-date').value;

    if (!title || !date) return;

    state.events.push({
      id: `event-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title,
      date
    });

    if (save('julios-events', state.events)) {
      refreshApp('calendar');
      toast('Händelsen har sparats!');
    }
  });

  layer.querySelectorAll('[data-delete-event]').forEach(button => {
    button.addEventListener('click', () => {
      state.events = state.events.filter(item =>
        item.id !== button.dataset.deleteEvent
      );
      saveEvents();
      refreshApp('calendar');
    });
  });

  // Att göra
  layer.querySelector('#task-form')?.addEventListener('submit', event => {
    event.preventDefault();

    const title = layer.querySelector('#task-title').value.trim();
    if (!title) return;

    state.tasks.push({
      id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title,
      done: false
    });

    if (save('julios-tasks', state.tasks)) {
      refreshApp('todo');
      toast('Uppgiften har lagts till!');
    }
  });

  layer.querySelectorAll('[data-toggle-task]').forEach(input => {
    input.addEventListener('change', () => {
      const task = state.tasks.find(item =>
        item.id === input.dataset.toggleTask
      );

      if (task) task.done = input.checked;

      saveTasks();
      refreshApp('todo');
    });
  });

  layer.querySelectorAll('[data-delete-task]').forEach(button => {
    button.addEventListener('click', () => {
      state.tasks = state.tasks.filter(item =>
        item.id !== button.dataset.deleteTask
      );

      saveTasks();
      refreshApp('todo');
    });
  });

  // Galleri
  layer.querySelector('#gallery-upload')?.addEventListener('change', event => {
    const files = Array.from(event.target.files || []);
    const validFiles = files.filter(file =>
      file.type.startsWith('image/') && file.size <= 1500000
    );

    if (files.length !== validFiles.length) {
      toast('Vissa bilder var för stora eller hade fel filtyp. Max 1,5 MB.');
    }

    validFiles.forEach(file => {
      const reader = new FileReader();

      reader.onload = () => {
        const image = {
          id: `image-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          name: file.name,
          data: reader.result
        };

        state.images.push(image);

        if (save('julios-images', state.images)) {
          refreshApp('gallery');
          toast('Bilden har lagts till!');
        } else {
          state.images = state.images.filter(item => item.id !== image.id);
        }
      };

      reader.readAsDataURL(file);
    });

    event.target.value = '';
  });

  layer.querySelectorAll('[data-delete-image]').forEach(button => {
    button.addEventListener('click', () => {
      state.images = state.images.filter(item =>
        item.id !== button.dataset.deleteImage
      );

      saveImages();
      refreshApp('gallery');
      toast('Bilden har tagits bort!');
    });
  });
}

function onGlobalKey(event) {
  if (event.key === 'Escape' && state.startOpen) toggleStart(false);

  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'e') {
    event.preventDefault();
    openApp('files');
  }
}


// Varna om fliken stängs med osparade ändringar.
window.addEventListener('beforeunload', event => {
  if (document.querySelector('.window.dirty')) event.preventDefault();
});

// Temabyte från terminalen.
window.addEventListener('julios-theme', event => {
  state.settings.theme = event.detail;
  saveSettings();
  refreshApp('settings');
});

// Hemsidan visar bara nedladdningen. JuliOS startar i datorappen
// (och med "npm run dev", så att du kan utveckla i webbläsaren).
function renderDownloadPage() {
  app.innerHTML = `
    <main class="desktop">
      <div class="about-screen">
        <img class="about-logo" src="./icon.svg" alt="JuliOS">
        <h2>JuliOS</h2>
        <p>Ett litet skrivbord. Stora möjligheter.</p>
        <a class="install-button download-big" href="${DOWNLOAD_URL}">⬇ Ladda ned JuliOS för Windows</a>
        <p>Öppna filen när den har laddats ned och följ stegen.</p>
      </div>
    </main>
  `;
}

if (import.meta.env.PROD && !navigator.userAgent.includes('Electron')) {
  renderDownloadPage();
} else {
  document.addEventListener('keydown', onGlobalKey);
  renderShell();
  initTerminal();
  openApp('about');
  initUpdateNotice();
}

// Service worker används bara i produktionsversionen.
if ('serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    });
  } else {
    navigator.serviceWorker.getRegistrations().then(registrations => {
      registrations.forEach(registration => registration.unregister());
    });
  }
}
