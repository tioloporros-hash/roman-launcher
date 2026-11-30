
const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');
const crypto = require('node:crypto');
const { Client } = require('minecraft-launcher-core');
const msmc = require('msmc');

const MC_VERSION = '1.16.5';
const FORGE_VERSION = '36.2.42';

// Manifiesto oficial dentro de este mismo repositorio.
const MANIFEST_URL =
  'https://raw.githubusercontent.com/tioloporros-hash/roman-launcher/main/ROMANLIFE-Launcher-Base/romanlife-launcher/pack/manifest.json';

let win;
let activeSession = null;
let gameProcess = null;
let syncInProgress = false;

const root = () => path.join(app.getPath('userData'), 'romanlife');
const modsDirectory = () => path.join(root(), 'mods');
const managedFile = () => path.join(root(), 'managed-mods.json');

function send(channel, data) {
  if (win && !win.isDestroyed()) {
    win.webContents.send(channel, data);
  }
}

function createWindow() {
  win = new BrowserWindow({
    width: 1180,
    height: 760,
    minWidth: 980,
    minHeight: 650,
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

  if (!response.ok) {
    throw new Error(`No se pudo descargar el manifiesto: HTTP ${response.status}`);
  }

  const manifest = await response.json();

  if (!Array.isArray(manifest.mods)) {
    throw new Error('El manifiesto no contiene una lista válida de mods.');
  }

  if (manifest.minecraft !== MC_VERSION || manifest.forge !== FORGE_VERSION) {
    throw new Error('La versión del manifiesto no coincide con ROMANLIFE III.');
  }

  return manifest;
}

async function readManagedMods() {
  try {
    const content = await fs.readFile(managedFile(), 'utf8');
    const data = JSON.parse(content);
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

async function syncModpack() {
  if (syncInProgress) {
    throw new Error('La actualización del modpack ya está en marcha.');
  }

  syncInProgress = true;

  try {
    await fs.mkdir(modsDirectory(), { recursive: true });

    send('pack:progress', {
      message: 'Consultando las actualizaciones de ROMANLIFE III...',
      percent: 5
    });

    const manifest = await getManifest();
    const previousFiles = await readManagedMods();
    const currentFiles = [];

    for (let i = 0; i < manifest.mods.length; i++) {
      const mod = manifest.mods[i];

      if (!mod || !validateFilename(mod.file)) {
        throw new Error(`Nombre de archivo no válido en el manifiesto: ${mod?.file}`);
      }

      if (typeof mod.url !== 'string' || !mod.url.startsWith('https://')) {
        throw new Error(`URL no válida para ${mod.file}`);
      }

      const destination = path.join(modsDirectory(), mod.file);
      let needsDownload = true;

      try {
        const existing = await fs.readFile(destination);
        const existingHash = crypto.createHash('sha1').update(existing).digest('hex');

        if (mod.sha1 && existingHash.toLowerCase() === mod.sha1.toLowerCase()) {
          needsDownload = false;
        }
      } catch {
        needsDownload = true;
      }

      if (needsDownload) {
        send('pack:progress', {
          message: `Descargando ${mod.file}...`,
          percent: Math.round(10 + ((i / Math.max(1, manifest.mods.length)) * 80))
        });

        const response = await fetch(mod.url);

        if (!response.ok) {
          throw new Error(`No se pudo descargar ${mod.file}: HTTP ${response.status}`);
        }

        const buffer = Buffer.from(await response.arrayBuffer());

        if (mod.size && buffer.length !== Number(mod.size)) {
          throw new Error(`El tamaño descargado de ${mod.file} no coincide.`);
        }

        const hash = crypto.createHash('sha1').update(buffer).digest('hex');

        if (mod.sha1 && hash.toLowerCase() !== mod.sha1.toLowerCase()) {
          throw new Error(`La verificación SHA-1 ha fallado para ${mod.file}.`);
        }

        const temporary = `${destination}.download`;
        await fs.writeFile(temporary, buffer);
        await fs.rename(temporary, destination);
      }

      currentFiles.push(mod.file);
    }

    // Elimina solamente los mods que este launcher gestionó anteriormente.
    for (const oldFile of previousFiles) {
      if (validateFilename(oldFile) && !currentFiles.includes(oldFile)) {
        await fs.rm(path.join(modsDirectory(), oldFile), { force: true });
      }
    }

    await fs.writeFile(managedFile(), JSON.stringify(currentFiles, null, 2));

    send('pack:progress', {
      message: 'ROMANLIFE III está actualizado.',
      percent: 100
    });

    return {
      success: true,
      packVersion: manifest.packVersion || 'sin versión',
      installedMods: currentFiles.length
    };
  } finally {
    syncInProgress = false;
  }
}

ipcMain.handle('auth:microsoft', async () => {
  const auth = new msmc.Auth('select_account');
  const xbox = await auth.launch('electron');
  const mc = await xbox.getMinecraft();

  if (!mc.profile) {
    throw new Error('Esta cuenta no tiene Minecraft: Java Edition.');
  }

  activeSession = {
    type: 'microsoft',
    name: mc.profile.name,
    uuid: mc.profile.id,
    authorization: mc.mclc()
  };

  return { type: 'microsoft', name: activeSession.name };
});

ipcMain.handle('auth:offline', async (_event, username) => {
  const name = String(username || '').trim();

  if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) {
    throw new Error('El nombre debe tener entre 3 y 16 caracteres.');
  }

  const hex = crypto
    .createHash('md5')
    .update(`OfflinePlayer:${name}`, 'utf8')
    .digest('hex');

  const uuid = [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20)
  ].join('-');

  activeSession = {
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

  return { type: 'offline', name };
});

ipcMain.handle('auth:logout', () => {
  activeSession = null;
  return true;
});

ipcMain.handle('launcher:config', () => ({
  minecraft: MC_VERSION,
  forge: FORGE_VERSION,
  server: 'IP pendiente'
}));

ipcMain.handle('launcher:manifest', async () => {
  return await getManifest();
});

ipcMain.handle('launcher:sync', async () => {
  return await syncModpack();
});

ipcMain.handle('launcher:play', async (_event, ramGb = 4) => {
  if (!activeSession) {
    throw new Error('Primero inicia sesión.');
  }

  if (gameProcess) {
    throw new Error('Minecraft ya está abierto.');
  }

  // Actualiza el modpack antes de iniciar Minecraft.
  await syncModpack();

  send('game:log', 'Preparando Minecraft 1.16.5 y Forge 36.2.42...');

  const launcher = new Client();

  const ram = Math.max(3, Math.min(8, Number(ramGb) || 4));

  const options = {
    authorization: activeSession.authorization,
    root: root(),
    version: {
      number: MC_VERSION,
      type: 'release'
    },
    forge: FORGE_VERSION,
    memory: {
      min: '2G',
      max: `${ram}G`
    }
  };

  launcher.on('debug', (message) => send('game:log', String(message)));
  launcher.on('data', (message) => send('game:log', String(message)));
  launcher.on('progress', (progress) => send('game:progress', progress));

  launcher.on('close', () => {
    gameProcess = null;
    send('game:closed');
  });

  gameProcess = await launcher.launch(options);

  return {
    started: true,
    username: activeSession.name
  };
});

ipcMain.handle('shell:open', (_event, url) => {
  if (typeof url !== 'string' || !/^https:\/\//i.test(url)) {
    throw new Error('Enlace no permitido.');
  }

  return shell.openExternal(url);
});

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
