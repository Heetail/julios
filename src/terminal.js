
export function initTerminal() {
  const apps = [
    ['files', 'Filer'],
    ['notes', 'Anteckningar'],
    ['calculator', 'Miniräknare'],
    ['browser', 'Webbläsare'],
    ['settings', 'Inställningar'],
    ['calendar', 'Kalender'],
    ['todo', 'Att göra'],
    ['gallery', 'Galleri'],
    ['store', 'App Store'],
    ['strike', 'JuliStrike'],
    ['about', 'Om JuliOS']
  ];

  const style = document.createElement('style');
  style.textContent = `
    .terminal-window {
      position: fixed;
      z-index: 9999;
      width: min(680px, calc(100vw - 30px));
      height: min(440px, calc(100vh - 100px));
      left: 50%;
      top: 50%;
      transform: translate(-50%, -50%);
      display: flex;
      flex-direction: column;
      overflow: hidden;
      border: 1px solid rgba(170,140,255,.4);
      border-radius: 15px;
      background: #101018;
      color: #eee;
      box-shadow: 0 25px 90px #0009;
      font-family: Consolas, monospace;
    }
    .terminal-window.hidden { display:none; }
    .terminal-bar {
      display:flex;
      justify-content:space-between;
      align-items:center;
      padding:12px 15px;
      background:#211b31;
      cursor:move;
      user-select:none;
    }
    .terminal-bar strong { color:#c6a5ff; }
    .terminal-controls { display:flex; gap:7px; }
    .terminal-controls button {
      border:0;
      border-radius:6px;
      width:25px;
      height:25px;
      background:#40334f;
      color:white;
      cursor:pointer;
    }
    .terminal-output {
      flex:1;
      overflow-y:auto;
      padding:16px;
      font-size:13px;
      line-height:1.7;
      overflow-wrap:anywhere;
    }
    .terminal-line { white-space:pre-wrap; }
    .terminal-green { color:#68e6a1; }
    .terminal-purple { color:#c6a5ff; }
    .terminal-red { color:#ff7777; }
    .terminal-yellow { color:#f5d477; }
    .terminal-input-row {
      display:flex;
      gap:9px;
      align-items:center;
      padding:12px 15px;
      border-top:1px solid #ffffff20;
    }
    .terminal-prompt { color:#8ee6ae; }
    .terminal-input {
      flex:1;
      min-width:0;
      border:0;
      outline:0;
      background:transparent;
      color:white;
      font:inherit;
      font-size:13px;
    }
    .terminal-launcher {
      position:fixed;
      right:22px;
      bottom:95px;
      z-index:1000;
      width:48px;
      height:48px;
      border:1px solid #b995ff;
      border-radius:14px;
      background:#302044;
      color:white;
      font-size:23px;
      cursor:pointer;
      box-shadow:0 5px 25px #0005;
    }
  `;
  document.head.appendChild(style);

  const launcher = document.createElement('button');
  launcher.className = 'terminal-launcher';
  launcher.textContent = '>_';
  launcher.title = 'Öppna Terminal';
  document.body.appendChild(launcher);

  const windowElement = document.createElement('section');
  windowElement.className = 'terminal-window hidden';
  windowElement.innerHTML = `
    <header class="terminal-bar">
      <strong>⌘ JuliOS Terminal</strong>
      <div class="terminal-controls">
        <button data-terminal-min title="Minimera">−</button>
        <button data-terminal-close title="Stäng">×</button>
      </div>
    </header>
    <div class="terminal-output" id="terminal-output"></div>
    <form class="terminal-input-row" id="terminal-form">
      <span class="terminal-prompt">JuliOS &gt;</span>
      <input class="terminal-input" id="terminal-input"
        autocomplete="off" spellcheck="false" placeholder="Skriv help...">
    </form>
  `;
  document.body.appendChild(windowElement);

  const output = windowElement.querySelector('#terminal-output');
  const input = windowElement.querySelector('#terminal-input');
  const form = windowElement.querySelector('#terminal-form');

  let history = JSON.parse(localStorage.getItem('julios-terminal-history') || '[]');
  let historyIndex = history.length;

  function print(message, color = '') {
    const line = document.createElement('div');
    line.className = `terminal-line ${color}`;
    line.textContent = message;
    output.appendChild(line);
    output.scrollTop = output.scrollHeight;
  }

  function openApp(id) {
    const button = document.querySelector(`[data-open="${id}"]`);
    if (button) {
      button.click();
      print(`Öppnar ${id}...`, 'terminal-green');
    } else {
      print(`Appen "${id}" hittades inte.`, 'terminal-red');
    }
  }

  function runCommand(raw) {
    const parts = raw.trim().split(/\s+/);
    const command = (parts.shift() || '').toLowerCase();
    const argument = parts.join(' ').toLowerCase();

    if (!command) return;

    switch (command) {
      case 'help':
        print('JuliOS Terminal: Tillgängliga kommandon', 'terminal-purple');
        print('help                 Visa hjälp');
        print('clear                Rensa terminalen');
        print('date                 Visa datum och tid');
        print('about                Information om JuliOS');
        print('apps                 Lista appar');
        print('open [app]           Öppna en app');
        print('theme dark           Byt till mörkt tema');
        print('theme light          Byt till ljust tema');
        print('whoami               Visa användarnamn');
        print('history              Visa kommandohistorik');
        print('echo [text]          Skriv ut text');
        print('version              Visa systemversion');
        break;

      case 'clear':
        output.innerHTML = '';
        break;

      case 'date':
        print(new Date().toLocaleString('sv-SE'), 'terminal-green');
        break;

      case 'about':
        print('JuliOS version 1.3.0', 'terminal-purple');
        print('Ett eget skrivbordssystem byggt med JavaScript.');
        break;

      case 'version':
        print('JuliOS Terminal 1.0.0', 'terminal-green');
        break;

      case 'whoami': {
        const settings = JSON.parse(localStorage.getItem('julios-settings') || '{}');
        print(settings.username || 'JuliOS User');
        break;
      }

      case 'apps':
        print('Installerade appar:', 'terminal-purple');
        apps.forEach(([id, name]) => print(`  ${id} - ${name}`));
        print('  terminal - Terminal');
        break;

      case 'open':
        if (!argument) {
          print('Användning: open [app]', 'terminal-yellow');
          break;
        }
        if (argument === 'terminal') {
          windowElement.classList.remove('hidden');
          break;
        }
        openApp(argument);
        break;

      case 'theme':
        if (!['dark', 'light'].includes(argument)) {
          print('Användning: theme dark eller theme light', 'terminal-yellow');
          break;
        }
        {
          const settings = JSON.parse(localStorage.getItem('julios-settings') || '{}');
          settings.theme = argument;
          localStorage.setItem('julios-settings', JSON.stringify(settings));
          window.dispatchEvent(new CustomEvent('julios-theme', { detail: argument }));
          print(`Temat ändrades till ${argument}.`, 'terminal-green');
        }
        break;

      case 'history':
        if (!history.length) print('Ingen kommandohistorik ännu.');
        history.forEach((item, index) => print(`${index + 1}. ${item}`));
        break;

      case 'echo':
        print(parts.join(' '));
        break;

      default:
        print(`Okänt kommando: ${command}`, 'terminal-red');
        print('Skriv help för att se kommandon.');
    }
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    const command = input.value.trim();
    if (!command) return;

    print(`JuliOS > ${command}`, 'terminal-purple');

    history.push(command);
    history = history.slice(-100);
    historyIndex = history.length;
    localStorage.setItem('julios-terminal-history', JSON.stringify(history));

    runCommand(command);
    input.value = '';
  });

  input.addEventListener('keydown', event => {
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (historyIndex > 0) historyIndex--;
      input.value = history[historyIndex] || '';
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (historyIndex < history.length) historyIndex++;
      input.value = history[historyIndex] || '';
    }
  });

  function showTerminal() {
    windowElement.classList.remove('hidden');
    input.focus();
  }

  launcher.addEventListener('click', showTerminal);

  windowElement.querySelector('[data-terminal-close]').addEventListener('click', () => {
    windowElement.classList.add('hidden');
  });

  windowElement.querySelector('[data-terminal-min]').addEventListener('click', () => {
    windowElement.classList.add('hidden');
  });

  // Dra terminalfönstret med titelraden.
  const bar = windowElement.querySelector('.terminal-bar');
  let dragging = false;
  let startX = 0;
  let startY = 0;
  let left = 0;
  let top = 0;

  bar.addEventListener('pointerdown', event => {
    if (event.target.closest('button')) return;
    dragging = true;
    const rect = windowElement.getBoundingClientRect();
    left = rect.left;
    top = rect.top;
    startX = event.clientX;
    startY = event.clientY;
    windowElement.style.transform = 'none';
    windowElement.style.left = `${left}px`;
    windowElement.style.top = `${top}px`;
    bar.setPointerCapture(event.pointerId);
  });

  bar.addEventListener('pointermove', event => {
    if (!dragging) return;
    windowElement.style.left = `${Math.max(0, left + event.clientX - startX)}px`;
    windowElement.style.top = `${Math.max(0, top + event.clientY - startY)}px`;
  });

  bar.addEventListener('pointerup', () => dragging = false);
  bar.addEventListener('pointercancel', () => dragging = false);

  print('╔══════════════════════════════════════╗', 'terminal-purple');
  print('║       VÄLKOMMEN TILL JULIOS          ║', 'terminal-purple');
  print('╚══════════════════════════════════════╝', 'terminal-purple');
  print('Terminalen är redo.');
  print('Skriv help för att visa kommandon.', 'terminal-green');
}
