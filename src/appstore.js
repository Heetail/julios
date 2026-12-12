
const catalog = [
  {
    id: 'clock',
    name: 'Klocka',
    icon: '🕒',
    category: 'Produktivitet',
    description: 'Visa aktuell tid och datum.'
  },
  {
    id: 'stopwatch',
    name: 'Stoppur',
    icon: '⏱️',
    category: 'Produktivitet',
    description: 'Mät tid med ett eget stoppur.'
  },
  {
    id: 'colors',
    name: 'Färgstudio',
    icon: '🎨',
    category: 'Kreativitet',
    description: 'Utforska färger och färgkoder.'
  },
  {
    id: 'systeminfo',
    name: 'Systeminfo',
    icon: '💻',
    category: 'System',
    description: 'Visa information om JuliOS.'
  }
];

let installed = JSON.parse(
  localStorage.getItem('julios-installed-apps') || '[]'
);

installed = [...new Set(
  installed.filter(id => catalog.some(app => app.id === id))
)];

let search = '';
let category = 'Alla';
let activeMiniApp = null;
let stopwatchElapsed = 0;
let stopwatchStarted = 0;
let stopwatchRunning = false;
let stopwatchInterval = null;

function saveInstalled() {
  localStorage.setItem('julios-installed-apps', JSON.stringify(installed));
}

function escapeStore(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[char]));
}

export function renderAppStore() {
  const categories = ['Alla', 'Produktivitet', 'Kreativitet', 'System'];

  const filtered = catalog.filter(item => {
    const matchesSearch =
      `${item.name} ${item.description} ${item.category}`
        .toLowerCase().includes(search.toLowerCase());

    return matchesSearch &&
      (category === 'Alla' || item.category === category);
  });

  return `
    <div class="app-pad app-store">
      <div class="app-intro">
        <h2>🛍️ App Store</h2>
        <p>Upptäck och installera nya appar till JuliOS.</p>
      </div>

      <div class="store-banner">
        <div>
          <span>JULIOS STORE</span>
          <h2>Upptäck nya appar.</h2>
          <p>Gör ditt skrivbord ännu bättre.</p>
        </div>
        <div class="store-banner-icon">🛍️</div>
      </div>

      <input
        id="store-search"
        class="store-search"
        placeholder="🔍 Sök efter appar..."
        value="${escapeStore(search)}"
      >

      <div class="store-categories">
        ${categories.map(item => `
          <button type="button"
            class="store-category ${category === item ? 'selected' : ''}"
            data-store-category="${item}">
            ${item}
          </button>
        `).join('')}
      </div>

      <div class="store-app-grid">
        ${filtered.length ? filtered.map(item => {
          const isInstalled = installed.includes(item.id);

          return `
            <article class="store-card">
              <div class="store-card-icon">${item.icon}</div>
              <h3>${item.name}</h3>
              <p>${item.description}</p>
              <small>${item.category}</small>

              <div class="store-card-actions">
                ${isInstalled ? `
                  <button type="button"
                    class="store-open"
                    data-store-open="${item.id}">
                    Öppna
                  </button>
                  <button type="button"
                    class="store-remove"
                    data-store-remove="${item.id}">
                    Avinstallera
                  </button>
                ` : `
                  <button type="button"
                    class="store-install"
                    data-store-install="${item.id}">
                    ＋ Installera
                  </button>
                `}
              </div>
            </article>
          `;
        }).join('') : `
          <p class="empty-state">Inga appar hittades.</p>
        `}
      </div>

      <div class="store-installed">
        <b>Installerade appar: ${installed.length} / ${catalog.length}</b>
      </div>

      <div id="store-mini-panel">
        ${renderMiniApp()}
      </div>
    </div>
  `;
}

function renderMiniApp() {
  if (!activeMiniApp) return '';

  const item = catalog.find(app => app.id === activeMiniApp);
  if (!item) return '';

  let content = '';

  if (item.id === 'clock') {
    content = `
      <div class="store-mini-clock" id="store-clock"></div>
      <p id="store-clock-date"></p>
    `;
  }

  if (item.id === 'stopwatch') {
    content = `
      <div class="store-mini-clock" id="store-stopwatch">00:00.0</div>
      <button type="button" id="store-stopwatch-toggle">
        ${stopwatchRunning ? 'Pausa' : 'Starta'}
      </button>
      <button type="button" id="store-stopwatch-reset">Nollställ</button>
    `;
  }

  if (item.id === 'colors') {
    const colors = [
      '#9b70ed', '#4595ed', '#36b982', '#ed69ad',
      '#ff875e', '#e7bf53', '#42c9ca', '#29243b'
    ];

    content = `
      <div class="store-color-grid">
        ${colors.map(color => `
          <button type="button"
            class="store-color"
            data-store-color="${color}"
            style="background:${color}"
            title="${color}"></button>
        `).join('')}
      </div>
      <p id="store-color-result">Välj en färg.</p>
    `;
  }

  if (item.id === 'systeminfo') {
    const settings = JSON.parse(
      localStorage.getItem('julios-settings') || '{}'
    );

    content = `
      <p><b>System:</b> JuliOS</p>
      <p><b>Version:</b> 1.3.0</p>
      <p><b>Tema:</b> ${escapeStore(settings.theme || 'dark')}</p>
      <p><b>Språk:</b> ${escapeStore(navigator.language)}</p>
      <p><b>Skärm:</b> ${screen.width} × ${screen.height}</p>
    `;
  }

  return `
    <div class="store-mini-panel">
      <div class="store-mini-heading">
        <h3>${item.icon} ${item.name}</h3>
        <button type="button" id="store-mini-close">×</button>
      </div>
      <div class="store-mini-content">${content}</div>
    </div>
  `;
}

export function wireAppStoreEvents(layer, refresh) {
  const searchInput = layer.querySelector('#store-search');

  searchInput?.addEventListener('input', event => {
    search = event.target.value;

    const cursor = event.target.selectionStart;
    refresh();

    const nextInput = layer.querySelector('#store-search');
    nextInput?.focus();
    nextInput?.setSelectionRange(cursor, cursor);
  });

  layer.querySelectorAll('[data-store-category]').forEach(button => {
    button.addEventListener('click', () => {
      category = button.dataset.storeCategory;
      refresh();
    });
  });

  layer.querySelectorAll('[data-store-install]').forEach(button => {
    button.addEventListener('click', () => {
      const id = button.dataset.storeInstall;

      if (!installed.includes(id)) {
        installed.push(id);
        saveInstalled();
        refresh();
      }
    });
  });

  layer.querySelectorAll('[data-store-remove]').forEach(button => {
    button.addEventListener('click', () => {
      const id = button.dataset.storeRemove;

      installed = installed.filter(item => item !== id);

      if (activeMiniApp === id) {
        closeStopwatch();
        activeMiniApp = null;
      }

      saveInstalled();
      refresh();
    });
  });

  layer.querySelectorAll('[data-store-open]').forEach(button => {
    button.addEventListener('click', () => {
      const id = button.dataset.storeOpen;
      if (!installed.includes(id)) return;

      closeStopwatch();
      activeMiniApp = id;
      refresh();
    });
  });

  layer.querySelector('#store-mini-close')?.addEventListener('click', () => {
    closeStopwatch();
    activeMiniApp = null;
    refresh();
  });

  startMiniApp(layer, refresh);
}

// Kopplar in den öppna miniappen varje gång App Store ritas om.
function startMiniApp(layer, refresh) {
  closeStopwatch();

  if (activeMiniApp === 'clock') {
    updateClock(layer);
    window.storeClockInterval = setInterval(() => updateClock(layer), 1000);
  }

  if (activeMiniApp === 'stopwatch') {
    updateStopwatch(layer);
    window.storeStopwatchInterval = setInterval(() => updateStopwatch(layer), 100);
    connectStopwatch(layer, refresh);
  }

  if (activeMiniApp === 'colors') connectColors(layer);
}

function updateClock(layer) {
  const clock = layer.querySelector('#store-clock');
  const date = layer.querySelector('#store-clock-date');

  if (clock) clock.textContent = new Date().toLocaleTimeString('sv-SE');
  if (date) {
    date.textContent = new Date().toLocaleDateString('sv-SE', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
  }
}

function updateStopwatch(layer) {
  const display = layer.querySelector('#store-stopwatch');
  if (!display) return;

  const elapsed = stopwatchElapsed +
    (stopwatchRunning ? Date.now() - stopwatchStarted : 0);

  const minutes = Math.floor(elapsed / 60000);
  const seconds = Math.floor(elapsed / 1000) % 60;
  const tenths = Math.floor(elapsed / 100) % 10;

  display.textContent =
    `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${tenths}`;
}

function connectStopwatch(layer, refresh) {
  layer.querySelector('#store-stopwatch-toggle')?.addEventListener('click', () => {
    if (stopwatchRunning) {
      stopwatchElapsed += Date.now() - stopwatchStarted;
      stopwatchRunning = false;
    } else {
      stopwatchStarted = Date.now();
      stopwatchRunning = true;
    }

    refresh();
  });

  layer.querySelector('#store-stopwatch-reset')?.addEventListener('click', () => {
    stopwatchElapsed = 0;
    stopwatchStarted = stopwatchRunning ? Date.now() : 0;
    updateStopwatch(layer);
  });
}

function connectColors(layer) {
  layer.querySelectorAll('[data-store-color]').forEach(button => {
    button.addEventListener('click', async () => {
      const color = button.dataset.storeColor;
      const result = layer.querySelector('#store-color-result');

      try {
        await navigator.clipboard.writeText(color);
        result.textContent = `${color} kopierad!`;
      } catch {
        result.textContent = color;
      }
    });
  });
}

function closeStopwatch() {
  clearInterval(window.storeClockInterval);
  clearInterval(window.storeStopwatchInterval);
}
