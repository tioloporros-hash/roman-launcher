const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { randomUUID } = require('node:crypto');
const { Client } = require('minecraft-launcher-core');
const msmc = require('msmc');

const MC_VERSION = '1.16.5';
const FORGE_VERSION = '36.2.42';
const SERVER = { host: 'CAMBIA_ESTA_IP', port: 25565 };
const MANIFEST_URL = 'https://raw.githubusercontent.com/TU_USUARIO/ROMANLIFE-Launcher/main/pack/manifest.json';
let win;
let activeSession = null;
let gameProcess = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1180, height: 760, minWidth: 980, minHeight: 650,
    title: 'ROMANLIFE III', backgroundColor: '#160f0d',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false }
  });
  win.loadFile(path.join(__dirname, '../public/index.html'));
}

ipcMain.handle('auth:microsoft', async () => {
  const auth = new msmc.Auth('select_account');
  const xbox = await auth.launch('electron');
  const mc = await xbox.getMinecraft();
  if (!mc.profile) throw new Error('Esta cuenta no tiene Minecraft: Java Edition.');
  activeSession = {
    type: 'microsoft', name: mc.profile.name, uuid: mc.profile.id,
    authorization: mc.mclc()
  };
  return { type: activeSession.type, name: activeSession.name };
});

ipcMain.handle('auth:offline', async (_event, username) => {
  const name = String(username || '').trim();
  if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) throw new Error('El nombre debe tener entre 3 y 16 caracteres (letras, números o _).');
  // UUID offline estándar. El servidor debe permitir modo offline y proteger las cuentas por separado.
  const { createHash } = require('node:crypto');
  const hex = createHash('md5').update(`OfflinePlayer:${name}`, 'utf8').digest('hex');
  const uuid = `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
  activeSession = { type: 'offline', name, uuid, authorization: { access_token: '0', client_token: randomUUID(), uuid, name, user_properties: '{}' } };
  return { type: activeSession.type, name };
});

ipcMain.handle('auth:logout', () => { activeSession = null; return true; });
ipcMain.handle('launcher:config', () => ({ minecraft: MC_VERSION, forge: FORGE_VERSION, server: SERVER.host }));
ipcMain.handle('launcher:manifest', async () => {
  const response = await fetch(MANIFEST_URL, { cache: 'no-store' });
  if (!response.ok) throw new Error(`No se pudo consultar el manifiesto (${response.status}).`);
  return response.json();
});
ipcMain.handle('launcher:play', async (_event, ramGb = 4) => {
  if (!activeSession) throw new Error('Primero inicia sesión.');
  if (SERVER.host === 'CAMBIA_ESTA_IP') throw new Error('Falta configurar la IP real del servidor en src/main.js.');
  if (gameProcess) throw new Error('Minecraft ya está abierto.');
  const launcher = new Client();
  const root = path.join(app.getPath('userData'), 'romanlife');
  const auth = activeSession.authorization;
  const options = {
    authorization: auth,
    root,
    version: { number: MC_VERSION, type: 'release' },
    forge: FORGE_VERSION,
    memory: { min: '2G', max: `${Math.max(3, Math.min(8, Number(ramGb) || 4))}G` }
  };
  launcher.on('debug', (e) => win?.webContents.send('game:log', String(e)));
  launcher.on('progress', (e) => win?.webContents.send('game:progress', e));
  launcher.on('close', () => { gameProcess = null; win?.webContents.send('game:closed'); });
  launcher.on('data', (e) => win?.webContents.send('game:log', String(e)));
  gameProcess = await launcher.launch(options);
  return { started: true, username: activeSession.name };
});
ipcMain.handle('shell:open', (_e, url) => {
  if (typeof url !== 'string' || !/^https:\/\//i.test(url)) throw new Error('Enlace no permitido.');
  return shell.openExternal(url);
});

app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
