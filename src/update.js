// Visar en ruta med knappen "Uppdatera" när det finns en ny version.
export function initUpdateNotice() {
  const bridge = window.juliosUpdate;
  if (!bridge) return; // finns bara i datorappen

  const box = document.createElement('div');
  box.className = 'update-box hidden';
  box.setAttribute('role', 'status');
  box.innerHTML = '<span></span><button type="button" class="update-now">Uppdatera</button><button type="button" class="update-later">Senare</button>';
  document.body.appendChild(box);

  const text = box.querySelector('span');
  const now = box.querySelector('.update-now');
  const later = box.querySelector('.update-later');

  function show(status) {
    if (status.state === 'none') return;
    const busy = status.state === 'downloading';

    if (busy) text.textContent = `Laddar ned uppdateringen… ${status.percent} %`;
    else if (status.state === 'error') text.textContent = 'Uppdateringen misslyckades. Försök igen.';
    else text.textContent = `JuliOS ${status.version} finns att hämta.`;

    now.classList.toggle('hidden', busy);
    later.classList.toggle('hidden', busy);
    box.classList.remove('hidden');
  }

  now.addEventListener('click', () => {
    if (document.querySelector('.window.dirty')) {
      text.textContent = 'Spara dina filer först, tryck sedan på Uppdatera.';
      return;
    }
    bridge.install();
  });
  later.addEventListener('click', () => box.classList.add('hidden'));

  bridge.onStatus(show);
  bridge.check().then(status => {
    document.body.dataset.version = status.current;
    document.querySelectorAll('.app-version').forEach(element => { element.textContent = status.current; });
    show(status);
  });
}
