const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('roman', {
  loginMicrosoft: () => ipcRenderer.invoke('auth:microsoft'),
  loginOffline: (name) => ipcRenderer.invoke('auth:offline', name),
  logout: () => ipcRenderer.invoke('auth:logout'),
  config: () => ipcRenderer.invoke('launcher:config'),
  manifest: () => ipcRenderer.invoke('launcher:manifest'),
  play: (ram) => ipcRenderer.invoke('launcher:play', ram),
  open: (url) => ipcRenderer.invoke('shell:open', url),
  onLog: (cb) => ipcRenderer.on('game:log', (_e, value) => cb(value)),
  onProgress: (cb) => ipcRenderer.on('game:progress', (_e, value) => cb(value)),
  onClosed: (cb) => ipcRenderer.on('game:closed', cb)
});
