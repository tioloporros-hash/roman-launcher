const $ = id => document.getElementById(id);
let signedIn = false;
let syncing = false;

function status(message) { $('status').textContent = message; }

function showAccount(result) {
  signedIn = !!result;
  const name = result?.name || 'Sin sesión';
  $('topUsername').textContent = name;
  $('accountName').textContent = name;
  $('accountType').textContent = result
    ? (result.type === 'offline' ? 'Cuenta en modo offline' : 'Cuenta Microsoft guardada en este equipo')
    : 'No hay ninguna cuenta conectada.';
  $('loginCard').hidden = signedIn;
  $('play').disabled = !signedIn;
}

function setAccount(result) {
  showAccount(result);
  status('Cuenta conectada y guardada en este equipo.');
}

function updateProgress(message, percent) {
  status(message);
  $('progress').value = Math.max(0, Math.min(100, Number(percent) || 0));
  $('progressText').textContent = `${Math.round(percent || 0)}%`;
}

function openTab(name) {
  document.querySelectorAll('.tab').forEach(button => button.classList.toggle('active', button.dataset.tab === name));
  document.querySelectorAll('.view').forEach(view => view.classList.toggle('active', view.id === `view-${name}`));
  $('pageTitle').textContent = ({ home: 'Inicio', mods: 'Mods', settings: 'Ajustes', account: 'Cuenta' })[name];
  if (name === 'mods') loadMods();
}

document.querySelectorAll('.tab').forEach(button => button.addEventListener('click', () => openTab(button.dataset.tab)));

async function loadMods() {
  try {
    const mods = await window.roman.mods();
    $('modsCount').textContent = `${mods.length} mods`;
    $('modsList').innerHTML = '';
    if (!mods.length) {
      $('modsList').textContent = 'Todavía no hay mods instalados.';
      return;
    }
    for (const filename of mods) {
      const row = document.createElement('div');
      row.className = 'mod-row';
      const icon = document.createElement('span');
      icon.className = 'mod-icon';
      icon.textContent = '✦';
      const name = document.createElement('span');
      name.className = 'mod-name';
      name.textContent = filename;
      const type = document.createElement('span');
      type.className = 'mod-type';
      type.textContent = 'JAR';
      row.append(icon, name, type);
      $('modsList').append(row);
    }
  } catch (error) {
    $('modsList').textContent = `No se pudieron leer los mods: ${error.message}`;
  }
}

async function updatePack() {
  if (syncing) return;
  syncing = true;
  $('update').disabled = true;
  try {
    status('Comprobando actualizaciones...');
    const result = await window.roman.sync();
    $('packver').textContent = `ROMANLIFE · ${result.packVersion}`;
    status(`ROMANLIFE actualizado. ${result.installedMods} mods instalados.`);
    updateProgress('Modpack actualizado.', 100);
    await loadMods();
  } catch (error) {
    status(`Error al actualizar: ${error.message}`);
  } finally {
    syncing = false;
    $('update').disabled = false;
  }
}

$('microsoft').addEventListener('click', async () => {
  $('microsoft').disabled = true;
  try {
    status('Abriendo inicio de sesión de Microsoft...');
    setAccount(await window.roman.loginMicrosoft());
  } catch (error) {
    status(error.message);
  } finally {
    $('microsoft').disabled = false;
  }
});

$('offline').addEventListener('click', async () => {
  try { setAccount(await window.roman.loginOffline($('username').value)); }
  catch (error) { status(error.message); }
});

$('update').addEventListener('click', updatePack);
$('refreshMods').addEventListener('click', loadMods);

$('play').addEventListener('click', async () => {
  if (!signedIn) { status('Primero inicia sesión.'); return; }
  try {
    status('Actualizando modpack y preparando Minecraft...');
    const settings = await window.roman.getSettings();
    await window.roman.play(settings.ram);
    status('Minecraft iniciado.');
  } catch (error) {
    status(`${error.message} Si la sesión de Microsoft ha caducado, vuelve a iniciar sesión desde Cuenta.`);
  }
});

$('saveSettings').addEventListener('click', async () => {
  try {
    const settings = await window.roman.saveSettings({ ram: Number($('ramSelect').value) });
    $('settingsStatus').textContent = `Ajustes guardados: ${settings.ram} GB de RAM.`;
  } catch (error) {
    $('settingsStatus').textContent = `No se pudieron guardar: ${error.message}`;
  }
});

$('logout').addEventListener('click', async () => {
  await window.roman.logout();
  showAccount(null);
  status('Sesión cerrada. Puedes iniciar otra desde Inicio.');
  openTab('home');
});

$('github').addEventListener('click', event => {
  event.preventDefault();
  window.roman.open('https://github.com/tioloporros-hash/roman-launcher');
});

async function initialize() {
  try {
    const [session, config, manifest, settings] = await Promise.all([
      window.roman.getSession(),
      window.roman.config(),
      window.roman.manifest().catch(() => null),
      window.roman.getSettings()
    ]);
    showAccount(session);
    $('version').textContent = `MINECRAFT ${config.minecraft} · FORGE ${config.forge}`;
    $('packver').textContent = manifest
      ? `ROMANLIFE · ${manifest.packVersion || 'sin versión'}`
      : 'ROMANLIFE · manifiesto pendiente';
    $('ramSelect').value = String(settings.ram);
    if (!session) status('Inicia sesión para comenzar tu aventura.');
  } catch (error) {
    status(`Error al iniciar el launcher: ${error.message}`);
  }
}

window.roman.onPackProgress(({ message, percent }) => updateProgress(message, percent));
window.roman.onLog(line => { if (/error/i.test(line)) status(String(line).slice(0, 180)); });
window.roman.onClosed(() => status('Minecraft se ha cerrado.'));
initialize();
