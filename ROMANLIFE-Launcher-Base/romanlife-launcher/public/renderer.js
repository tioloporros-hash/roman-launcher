const $ = (id) => document.getElementById(id);
let signedIn = false;
function status(message) { $('status').textContent = message; }
function setAccount(result) { signedIn = true; $('account').textContent = `Sesión: ${result.name} (${result.type === 'offline' ? 'offline' : 'Microsoft'})`; status('Cuenta conectada'); }
$('microsoft').addEventListener('click', async () => { try { status('Abriendo inicio de sesión de Microsoft…'); setAccount(await window.roman.loginMicrosoft()); } catch (e) { status(e.message); } });
$('offline').addEventListener('click', async () => { try { setAccount(await window.roman.loginOffline($('username').value)); } catch (e) { status(e.message); } });
$('play').addEventListener('click', async () => { if (!signedIn) { status('Primero inicia sesión.'); return; } try { status('Preparando Minecraft y Forge…'); await window.roman.play(4); status('Minecraft iniciado.'); } catch (e) { status(e.message); } });
window.roman.config().then(c => $('version').textContent = `MINECRAFT ${c.minecraft} · FORGE ${c.forge}`);
window.roman.manifest().then(m => $('packver').textContent = `MODPACK · ${m.packVersion || 'sin versión'}`).catch(() => $('packver').textContent = 'MODPACK · manifiesto pendiente');
window.roman.onLog(line => { if (/error/i.test(line)) status(String(line).slice(0,150)); });
