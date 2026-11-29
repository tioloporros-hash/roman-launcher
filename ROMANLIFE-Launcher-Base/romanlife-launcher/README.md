# ROMANLIFE III Launcher (base reconstruida)

Proyecto Electron reconstruido como base nueva a partir del análisis del ZIP de Victoria Kingdom. No incluye credenciales, endpoints, cuentas ni servicios de Victoria Kingdom.

## Requisitos
- Windows 10/11 de 64 bits
- Node.js 20 o superior
- Cuenta de GitHub para publicar el manifiesto y las versiones

## Preparación
1. Instala Node.js LTS.
2. En esta carpeta ejecuta `npm install`.
3. Edita `src/main.js`: cambia `SERVER.host` por la IP real del servidor.
4. Edita `MANIFEST_URL` y el enlace GitHub del pie de página con el repositorio real.
5. Ejecuta `npm start`.
6. Para crear el instalador Windows: `npm run dist`.

## Forge
La configuración objetivo es Minecraft 1.16.5 + Forge 36.2.42. La integración de Forge con MCLC debe probarse en Windows limpio antes de distribuir el instalador; no se debe anunciar como listo hasta completar esa prueba.

## Publicación de modpack
`pack/manifest.json` es un manifiesto inicial. Cada mod debe añadirse con filename, URL HTTPS, tamaño y SHA-1; no publiques mods de terceros sin comprobar sus licencias y permisos de redistribución.

## Cuentas
- Microsoft: valida una cuenta que posea Minecraft: Java Edition.
- Offline: genera una identidad offline local. Esto NO autentica la propiedad del juego.

**Advertencia de seguridad:** admitir clientes offline implica que el servidor no puede confiar en el UUID/nombre que recibe como si estuvieran verificados por Mojang. Antes de activar el modo offline en producción, configura autenticación del lado del servidor/proxy, protección contra suplantación, whitelist y permisos. No cambies `online-mode` del servidor a false solo para que funcione el botón.

## Estado
Es un prototipo de estructura e interfaz. No es todavía un instalador final ni un reemplazo funcional completo de Victoria Kingdom. Faltan probar Forge 36.2.42, sincronización SHA-1, descarga incremental, updater del propio launcher y seguridad de autenticación mixta.
