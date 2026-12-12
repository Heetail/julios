// Den enda bron mellan JuliOS och datorprogrammet: uppdateringar.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('juliosUpdate', {
  check: () => ipcRenderer.invoke('update:check'),
  install: () => ipcRenderer.invoke('update:install'),
  onStatus: callback => ipcRenderer.on('update:status', (_event, status) => callback(status))
});
