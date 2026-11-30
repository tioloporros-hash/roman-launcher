const { app, BrowserWindow, ipcMain, shell, safeStorage } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');
const crypto = require('node:crypto');
const { Client } = require('minecraft-launcher-core');
const msmc = require('msmc');

const MC_VERSION = '1.16.5';
const FORGE_VERSION = '36.2.42';
const MANIFEST_URL = 'https://raw.githubusercontent.com/tioloporros-hash/roman-launcher/main/ROMANLIFE-Launcher-Base/romanlife-launcher/pack/manifest.json';

let win;
let activeSession = null;
let gameProcess = null;
let syncInProgress = false;

const root = () => path.join(app.getPath('userData'), 'romanlife');
const modsDirectory = () => path.join(root(), 'mods');
const managedFile = () => path.join(root(), 'managed-mods.json');
const sessionFile = () => path.join(root(), 'session.dat');
const settingsFile = () => path.join(root(), 'settings.json');

function send(channel, data) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, data);
}

async function readSettings() {
  try {
    const data = JSON.parse(await fs.readFile(settingsFile(), 'utf8'));
    return { ram: Math.max(3, Math.min(8, Number(data.ram) || 4)) };
  } catch {
    return { ram: 4 };
  }
}

async function writeSettings(settings) {
  const current = await readSettings();
  const ram = Math.max(3, Math.min(8, Number(settings?.ram) || current.ram));
  await fs.mkdir(root(), { recursive: true });
  await fs.writeFile(settingsFile(), JSON.stringify({ ram }, null, 2), 'utf8');
  return { ram };
}

async function persistSession(session) {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error('El cifrado seguro de Windows no estÃƒÂ¡ disponible. No se guardarÃƒÂ¡ la sesiÃƒÂ³n.');
  }
  await fs.mkdir(root(), { recursive: true });
  const encrypted = safeStorage.encryptString(JSON.stringify(session));
  await fs.writeFile(sessionFile(), encrypted);
}

async function restoreSession() {
  try {
    if (!safeStorage.isEncryptionAvailable()) return null;
    const encrypted = await fs.readFile(sessionFile());
    const session = JSON.parse(safeStorage.decryptString(encrypted));
    if (!session?.name || !session?.authorization) return null;
    activeSession = session;
    return { type: session.type, name: session.name };
  } catch {
    activeSession = null;
    return null;
  }
}

async function clearSession() {
  activeSession = null;
  await fs.rm(sessionFile(), { force: true });
}

function createWindow() {
  win = new BrowserWindow({
    width: 1180,
    height: 760,
    minWidth: 900,
    minHeight: 620,
    title: 'ROMANLIFE III',
    backgroundColor: '#160f0d',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  win.loadFile(path.join(__dirname, '../public/index.html'));
}

function validateFilename(filename) {
  return typeof filename === 'string' &&
    filename.length > 0 &&
    filename === path.basename(filename) &&
    filename.toLowerCase().endsWith('.jar');
}

async function getManifest() {
  const response = await fetch(MANIFEST_URL, {
    cache: 'no-store',
    headers: { 'User-Agent': 'ROMANLIFE-III-Launcher' }
  });
  if (!response.ok) throw new Error(`No se pudo descargar el manifiesto: HTTP ${response.status}`);
  const manifest = await response.json();
  if (!Array.isArray(manifest.mods)) throw new Error('El manifiesto no contiene una lista vÃƒÂ¡lida de mods.');
  if (manifest.minecraft !== MC_VERSION || manifest.forge !== FORGE_VERSION) {
    throw new Error('La versiÃƒÂ³n del manifiesto no coincide con ROMANLIFE III.');
  }
  return manifest;
}

async function readManagedMods() {
  try {
    const data = JSON.parse(await fs.readFile(managedFile(), 'utf8'));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

async function listMods() {
  await fs.mkdir(modsDirectory(), { recursive: true });
  const files = await fs.readdir(modsDirectory(), { withFileTypes: true });
  return files
    .filter(entry => entry.isFile() && entry.name.toLowerCase().endsWith('.jar'))
    .map(entry => entry.name)
    .sort((a, b) => a.localeCompare(b));
}

async function syncModpack() {
  if (syncInProgress) throw new Error('La actualizaciÃƒÂ³n del modpack ya estÃƒÂ¡ en marcha.');
  syncInProgress = true;
  try {
    await fs.mkdir(modsDirectory(), { recursive: true });
    send('pack:progress', { message: 'Consultando las actualizaciones de ROMANLIFE III...', percent: 5 });
    const manifest = await getManifest();
    const previousFiles = await readManagedMods();
    const currentFiles = [];

    for (let i = 0; i < manifest.mods.length; i++) {
      const mod = manifest.mods[i];
      if (!mod || !validateFilename(mod.file)) throw new Error(`Nombre de archivo no vÃƒÂ¡lido: ${mod?.file}`);
      if (typeof mod.url !== 'string' || !mod.url.startsWith('https://')) throw new Error(`URL no vÃƒÂ¡lida para ${mod.file}`);

      const destination = path.join(modsDirectory(), mod.file);
      let needsDownload = true;
      try {
        const existing = await fs.readFile(destination);
        const existingHash = crypto.createHash('sha1').update(existing).digest('hex');
        if (mod.sha1 && existingHash.toLowerCase() === mod.sha1.toLowerCase()) needsDownload = false;
      } catch {}

      if (needsDownload) {
        send('pack:progress', {
          message: `Descargando ${mod.file}...`,
          percent: Math.round(10 + ((i / Math.max(1, manifest.mods.length)) * 80))
        });
        const response = await fetch(mod.url);
        if (!response.ok) throw new Error(`No se pudo descargar ${mod.file}: HTTP ${response.status}`);
        const buffer = Buffer.from(await response.arrayBuffer());
        if (mod.size && buffer.length !== Number(mod.size)) throw new Error(`El tamaÃƒÂ±o descargado de ${mod.file} no coincide.`);
        const hash = crypto.createHash('sha1').update(buffer).digest('hex');
        if (mod.sha1 && hash.toLowerCase() !== mod.sha1.toLowerCase()) throw new Error(`La verificaciÃƒÂ³n SHA-1 ha fallado para ${mod.file}.`);
        const temporary = `${destination}.download`;
        await fs.writeFile(temporary, buffer);
        await fs.rename(temporary, destination);
      }
      currentFiles.push(mod.file);
    }

    for (const oldFile of previousFiles) {
      if (validateFilename(oldFile) && !currentFiles.includes(oldFile)) {
        await fs.rm(path.join(modsDirectory(), oldFile), { force: true });
      }
    }
    await fs.writeFile(managedFile(), JSON.stringify(currentFiles, null, 2));
    send('pack:progress', { message: 'ROMANLIFE III estÃƒÂ¡ actualizado.', percent: 100 });
    return { success: true, packVersion: manifest.packVersion || 'sin versiÃƒÂ³n', installedMods: currentFiles.length };
  } finally {
    syncInProgress = false;
  }
}

ipcMain.handle('auth:session', async () => {
  if (activeSession) return { type: activeSession.type, name: activeSession.name };
  return await restoreSession();
});

ipcMain.handle('auth:microsoft', async () => {
  const auth = new msmc.Auth('select_account');
  const xbox = await auth.launch('electron');
  const mc = await xbox.getMinecraft();
  if (!mc.profile) throw new Error('Esta cuenta no tiene Minecraft: Java Edition.');

  const session = {
    type: 'microsoft',
    name: mc.profile.name,
    uuid: mc.profile.id,
    authorization: mc.mclc()
  };
  await persistSession(session);
  activeSession = session;
  return { type: 'microsoft', name: session.name };
});

ipcMain.handle('auth:offline', async (_event, username) => {
  const name = String(username || '').trim();
  if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) throw new Error('El nombre debe tener entre 3 y 16 caracteres.');
  const hex = crypto.createHash('md5').update(`OfflinePlayer:${name}`, 'utf8').digest('hex');
  const uuid = [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
  const session = {
    type: 'offline',
    name,
    uuid,
    authorization: {
      access_token: '0',
      client_token: crypto.randomUUID(),
      uuid,
      name,
      user_properties: '{}'
    }
  };
  await persistSession(session);
  activeSession = session;
  return { type: 'offline', name };
});

ipcMain.handle('auth:logout', async () => {
  await clearSession();
  return true;
});

ipcMain.handle('launcher:config', () => ({ minecraft: MC_VERSION, forge: FORGE_VERSION, server: 'IP pendiente' }));
ipcMain.handle('launcher:manifest', async () => await getManifest());
ipcMain.handle('launcher:mods', async () => await listMods());
ipcMain.handle('launcher:settings:get', async () => await readSettings());
ipcMain.handle('launcher:settings:set', async (_event, settings) => await writeSettings(settings));
ipcMain.handle('launcher:sync', async () => await syncModpack());

ipcMain.handle('launcher:play', async (_event, ramGb) => {
  if (!activeSession) throw new Error('Primero inicia sesiÃƒÂ³n.');
  if (gameProcess) throw new Error('Minecraft ya estÃƒÂ¡ abierto.');

  await syncModpack();
  send('game:log', 'Preparando Minecraft 1.16.5 y Forge 36.2.42...');
  const launcher = new Client();
  const savedSettings = await readSettings();
  const ram = Math.max(3, Math.min(8, Number(ramGb) || savedSettings.ram));
  const options = {
    authorization: activeSession.authorization,
    root: root(),
    version: { number: MC_VERSION, type: 'release' },
    javaPath: 'C:\\Program Files\\Eclipse Adoptium\\jre-8.0.514.1-hotspot\\bin\\java.exe', 
    forge: path.join(root(), 'forge', 'forge-1.16.5-36.2.42-installer.jar'),
    memory: { min: '2G', max: `${ram}G` }
  };

  launcher.on('debug', message => send('game:log', String(message)));
  launcher.on('data', message => send('game:log', String(message)));
  launcher.on('progress', progress => send('game:progress', progress));
  launcher.on('close', () => {
    gameProcess = null;
    send('game:closed');
  });

  gameProcess = await launcher.launch(options);
  return { started: true, username: activeSession.name };
});

ipcMain.handle('shell:open', (_event, url) => {
  if (typeof url !== 'string' || !/^https:\/\//i.test(url)) throw new Error('Enlace no permitido.');
  return shell.openExternal(url);
});

app.whenReady().then(async () => {
  await restoreSession();
  await readSettings();
  createWindow();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});