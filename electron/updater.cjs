// Letar efter nya versioner bland releaserna på GitHub.
const { app, BrowserWindow, ipcMain } = require('electron');

let status = { state: 'none' };

function setStatus(next) {
  status = next;
  BrowserWindow.getAllWindows().forEach(win => win.webContents.send('update:status', status));
}

function initUpdater() {
  // Uppdateringar fungerar bara i det installerade programmet.
  const updater = app.isPackaged ? require('electron-updater').autoUpdater : null;
  let found = null;

  ipcMain.handle('update:check', () => ({ ...status, current: app.getVersion() }));

  ipcMain.handle('update:install', async () => {
    if (!updater || !found || status.state === 'downloading') return;
    setStatus({ state: 'downloading', version: found, percent: 0 });
    try {
      await updater.downloadUpdate();
      updater.quitAndInstall(true, true); // installera tyst och starta igen
    } catch {
      setStatus({ state: 'error', version: found });
    }
  });

  if (!updater) return;

  updater.autoDownload = false;
  updater.on('update-available', info => {
    found = info.version;
    if (status.state !== 'downloading') setStatus({ state: 'available', version: found });
  });
  updater.on('download-progress', progress => {
    setStatus({ state: 'downloading', version: found, percent: Math.round(progress.percent) });
  });
  updater.on('error', error => console.error('Uppdatering:', error.message));

  const check = () => updater.checkForUpdates().catch(() => {});
  check();
  setInterval(check, 60 * 60 * 1000);
}

module.exports = { initUpdater };
