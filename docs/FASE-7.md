# Fase 7 — Builds y distribución

## Artefactos soportados

- Windows: instalador NSIS `.exe` y, si Tauri lo genera en el runner, `.msi`.
- Linux: `.deb` y `.AppImage`.
- Ambos: manifiesto `SHA256SUMS.txt` generado desde los artefactos finales.

## Builds locales

Linux:

```bash
npm ci
npx tauri build
```

Los artefactos aparecen en `src-tauri/target/release/bundle/`.

Hashes locales:

```bash
cd src-tauri/target/release/bundle
find deb appimage -type f \( -name '*.deb' -o -name '*.AppImage' \) -exec sha256sum {} + > SHA256SUMS.txt
```

## GitHub Actions

El workflow ejecuta checks en Ubuntu y Windows. Al publicar un tag `vX.Y.Z`, el job `release` construye paquetes en Windows y Ubuntu, recopila los artefactos y genera `SHA256SUMS.txt`. También puede ejecutarse manualmente para procesar un tag existente.

El job `publish` descarga los artefactos de ambos sistemas, genera un manifiesto combinado `SHA256SUMS.txt` y adjunta los archivos a la GitHub prerelease; la crea únicamente cuando todavía no existe. GitHub muestra además los ZIP/TAR.GZ automáticos del código fuente, que no son instaladores. Las prereleases siguen bloqueadas para uso estable hasta completar los smoke tests reales.

## Instalación

### Windows

1. Verificar el SHA-256 del instalador y compararlo con `SHA256SUMS.txt`.
2. Ejecutar el instalador NSIS/MSI.
3. Instalar para el usuario actual o como administrador solo si se elige explicitamente.
4. Abrir Pretorian y crear o abrir una bóveda fuera de la carpeta de aplicación.

### Linux

#### DEB

```bash
sudo dpkg -i Pretorian_<version>_amd64.deb
```

Si faltan dependencias:

```bash
sudo apt-get install -f
```

#### AppImage

```bash
chmod +x Pretorian_<version>_amd64.AppImage
./Pretorian_<version>_amd64.AppImage
```

## Actualización

Antes de actualizar:

1. Bloquear la aplicación.
2. Crear un backup cifrado desde Ajustes.
3. Guardar el archivo `.vault` y la clave de recuperación fuera del equipo.
4. Instalar la nueva versión.
5. Abrir la bóveda original y verificar que las credenciales siguen disponibles.

La desinstalación no debe eliminar automáticamente el archivo `.vault` elegido por el usuario. Los paquetes deben comprobarse para confirmar que los desinstaladores no borran directorios de datos externos.

## Smoke test obligatorio

- Instalar en Windows 10 y Windows 11.
- Instalar en la distribución Linux objetivo.
- Crear una bóveda nueva.
- Bloquear y abrir la bóveda.
- Crear, buscar, editar y eliminar una credencial.
- Crear backup, desinstalar/reinstalar, restaurar el backup y abrirlo.
- Crear clave de recuperación y recuperar el archivo en una copia separada.
- Desinstalar sin eliminar el archivo `.vault` ni los backups.
- Verificar permisos de archivos y rutas visibles.
- Comparar SHA-256 local y descargado.

## Estado de distribución

Estado local: `.deb` y `.AppImage` generados en Linux y verificados mediante hash.

Hashes locales de la compilación verificada:

- `Pretorian_0.0.1_amd64.deb`: `aaeee41410b8e68fbb36f6318a577637a22325a18af5aa86fffce18cf3548af4`
- `Pretorian_0.0.1_amd64.AppImage`: `967f480c7b8af874321ea806aec96fbf07f261e3f796f283b48918542751a90e`

NSIS y los smoke tests Windows/Linux siguen pendientes en runners reales. Cada tag `vX.Y.Z` genera prereleases en GitHub con manifiesto combinado de SHA-256.
