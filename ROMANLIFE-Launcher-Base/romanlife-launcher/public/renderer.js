
const $ = (id) => document.getElementById(id);

let signedIn = false;
let syncing = false;

function status(message) {
  $('status').textContent = message;
}

function setAccount(result) {
  signedIn = true;
  $('account').textContent =
    `Sesión: ${result.name} (${result.type === 'offline' ? 'Offline' : 'Microsoft'})`;
  status('Cuenta conectada correctamente.');
}

function updateProgress(message, percent) {
  status(message);

  const bar = $('progress');
  const label = $('progressText');

  if (bar) {
    bar.value = Math.max(0, Math.min(100, Number(percent) || 0));
  }

  if (label) {
    label.textContent = `${Math.round(percent || 0)}%`;
  }
}

async function updatePack() {
  if (syncing) return;

  syncing = true;
  const button = $('update');

  if (button) button.disabled = true;

  try {
    status('Comprobando actualizaciones...');
    const result = await window.roman.sync();

    $('packver').textContent = `MODPACK · ${result.packVersion}`;
    status(`ROMANLIFE actualizado. ${result.installedMods} mods instalados.`);
    updateProgress('Modpack actualizado.', 100);
  } catch (error) {
    status(`Error al actualizar: ${error.message}`);
  } finally {
    syncing = false;
    if (button) button.disabled = false;
  }
}

$('microsoft').addEventListener('click', async () => {
  try {
    status('Abriendo inicio de sesión de Microsoft...');
    setAccount(await window.roman.loginMicrosoft());
  } catch (error) {
    status(error.message);
  }
});

$('offline').addEventListener('click', async () => {
  try {
    setAccount(await window.roman.loginOffline($('username').value));
  } catch (error) {
    status(error.message);
  }
});

$('update')?.addEventListener('click', updatePack);

$('play').addEventListener('click', async () => {
  if (!signedIn) {
    status('Primero inicia sesión.');
    return;
  }

  try {
    status('Actualizando modpack y preparando Minecraft...');
    await window.roman.play(4);
    status('Minecraft iniciado.');
  } catch (error) {
    status(error.message);
  }
});

window.roman.config().then((config) => {
  $('version').textContent =
    `MINECRAFT ${config.minecraft} · FORGE ${config.forge}`;
});

window.roman.manifest()
  .then((manifest) => {
    $('packver').textContent = `MODPACK · ${manifest.packVersion || 'sin versión'}`;
  })
  .catch(() => {
    $('packver').textContent = 'MODPACK · manifiesto pendiente';
  });

window.roman.onPackProgress(({ message, percent }) => {
  updateProgress(message, percent);
});

window.roman.onLog((line) => {
  if (/error/i.test(line)) {
    status(String(line).slice(0, 150));
  }
});

window.roman.onClosed(() => {
  status('Minecraft se ha cerrado.');
});
