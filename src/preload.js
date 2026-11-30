const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('roman', {
  loginMicrosoft: () => ipcRenderer.invoke('auth:microsoft'),
  loginOffline: name => ipcRenderer.invoke('auth:offline', name),
  getSession: () => ipcRenderer.invoke('auth:session'),
  logout: () => ipcRenderer.invoke('auth:logout'),
  config: () => ipcRenderer.invoke('launcher:config'),
  manifest: () => ipcRenderer.invoke('launcher:manifest'),
  mods: () => ipcRenderer.invoke('launcher:mods'),
  getSettings: () => ipcRenderer.invoke('launcher:settings:get'),
  saveSettings: settings => ipcRenderer.invoke('launcher:settings:set', settings),
  sync: () => ipcRenderer.invoke('launcher:sync'),
  play: ram => ipcRenderer.invoke('launcher:play', ram),
  open: url => ipcRenderer.invoke('shell:open', url),
  onLog: callback => ipcRenderer.on('game:log', (_event, value) => callback(value)),
  onProgress: callback => ipcRenderer.on('game:progress', (_event, value) => callback(value)),
  onPackProgress: callback => ipcRenderer.on('pack:progress', (_event, value) => callback(value)),
  onClosed: callback => ipcRenderer.on('game:closed', callback)
});
