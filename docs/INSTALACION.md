# Guía de instalación y obtención de Pretorian

Esta guía explica cómo conseguir e instalar los paquetes oficiales generados por GitHub Actions en Windows 10/11 y Linux.

> **Estado actual:** Pretorian es una prerelease bajo validación. No debe usarse para secretos reales hasta completar los smoke tests previstos en [FASE-7.md](./FASE-7.md).

## 1. Obtener la versión

### Opción A: GitHub Releases

1. Abre la página de [Releases de Pretorian](https://github.com/pablo-ruiz-carbonero/Pretorian-Password-Manager/releases).
2. Entra en la versión más reciente marcada como **Pre-release**.
3. Descarga el manifiesto `SHA256SUMS.txt` y los archivos que correspondan:
   - Windows: `.exe` y, si está disponible, `.msi`.
   - Linux: `.deb` y `.AppImage`.
4. Guarda todos los archivos en la misma carpeta temporal.

Cada release solo debería considerarse válida después de que el workflow haya completado el build en Windows y Linux sin fallos.

GitHub muestra siempre enlaces automáticos **Source code (zip/tar.gz)**. No son instaladores. Los instaladores aparecen como archivos adjuntos cuando el workflow de CI termina correctamente; si solo ves los archivos de código fuente, aún no se han generado o publicado los paquetes.

### Opción B: GitHub Actions

Usa esta opción si aún no existe una release o necesitas el último artefacto creado por una ejecución concreta.

1. Abre [Actions](https://github.com/pablo-ruiz-carbonero/Pretorian-Password-Manager/actions).
2. Selecciona el workflow **CI**.
3. Abre una ejecución completada con ambos jobs disponibles.
4. En **Artifacts**, descarga:
   - `pretorian-windows-vX.Y.Z` para Windows.
   - `pretorian-linux-vX.Y.Z` para Linux.
5. GitHub entrega estos artefactos como `.zip`.
6. Extrae el ZIP y conserva `SHA256SUMS.txt` junto a los instaladores.

Los artefactos de Actions expiran según la configuración del repositorio y no sustituyen una Release publicada. No instales un artefacto cuyo workflow haya fallado.

### Opción C: para mantenedores, crear un tag

Desde un equipo con permisos de escritura:

```bash
VERSION=v0.0.1

git tag "$VERSION"
git push origin "$VERSION"
```

El tag debe comenzar por `v` y el workflow actualizado debe estar ya en la rama predeterminada. Al enviarlo, GitHub Actions construirá las versiones Windows/Linux y adjuntará los paquetes y el manifiesto combinado de hashes a la prerelease. Si la prerelease ya existe, el workflow añade o reemplaza los adjuntos en lugar de intentar crear otra.

Para procesar un tag existente después de actualizar el workflow, ejecuta manualmente **CI → Run workflow** desde la rama predeterminada e introduce el tag, o ejecuta `gh workflow run ci.yml -f release_tag=v0.0.1`. La ejecución debe terminar correctamente antes de descargar los instaladores desde la release.

## 2. Verificar los archivos descargados

Compara siempre el hash calculado con el registrado en `SHA256SUMS.txt`.

### Windows: PowerShell

Desde la carpeta donde descargaste el instalador:

```powershell
Get-FileHash .\Pretorian_0.0.1_x64-setup.exe -Algorithm SHA256
Get-Content .\SHA256SUMS.txt
```

El nombre exacto del instalador puede variar según el paquete generado por Tauri. Sustitúyelo por el nombre real que hayas descargado.

Antes de continuar, verifica manualmente que el hash de 64 caracteres mostrado coincide exactamente con la línea correspondiente al archivo.

### Linux

```bash
cd ~/Descargas
sha256sum Pretorian_0.0.1_amd64.deb
sha256sum Pretorian_0.0.1_amd64.AppImage
cat SHA256SUMS.txt
```

Los nombres pueden incluir la arquitectura o la versión. Busca únicamente la coincidencia del hash y del nombre completo del archivo.

## 3. Instalar en Windows 10/11

### Requisitos

- Windows 10 o Windows 11 de 64 bits.
- Microsoft Edge WebView2 instalado. Las versiones modernas de Windows suelen incluirlo.
- Permisos de usuario para instalar la aplicación.

### Instalación NSIS

1. Descarga el archivo `.exe` desde Releases o Actions.
2. Comprueba su SHA-256.
3. Haz doble clic sobre el instalador.
4. Si Microsoft Defender o SmartScreen muestran advertencia, inspecciona el editor y el hash antes de continuar.
5. Elige instalar solo para el usuario actual si no necesitas permisos administrativos.
6. Completa el asistente y abre Pretorian desde el menú Inicio.

### Instalación MSI

Si el build genera un `.msi`:

1. Haz doble clic en el archivo `.msi`.
2. Verifica el hash antes de ejecutarlo.
3. Sigue el asistente de instalación.
4. Abre Pretorian desde el menú Inicio.

### Comprobación inicial

1. Confirma que aparece el nombre **Pretorian** y la ventana principal.
2. Crea una bóveda nueva en una carpeta que quieras conservar, por ejemplo `Documentos/Pretoresian/pretorian.vault`.
3. Usa una contraseña maestra temporal de al menos 12 caracteres.
4. Crea una credencial de prueba, ciérrala y vuelve a abrirla.
5. Desbloquea la bóveda para confirmar persistencia.
6. Crea un backup cifrado en una ruta distinta.
7. Bloquea la aplicación y prueba el bloqueo por inactividad.

### Desinstalación

1. Abre **Configuración → Aplicaciones → Aplicaciones instaladas**.
2. Busca Pretorian.
3. Haz clic en **Desinstalar**.
4. Confirma que la instalación no elimina los archivos `.vault` ni los backups que hayas creado fuera de la carpeta del programa.

No uses la desinstalación como única copia de tus datos.

## 4. Instalar en Linux

### Requisitos habituales

Para Ubuntu/Debian/Mint:

```bash
sudo apt update
sudo apt install -y \
  libwebkit2gtk-4.1-0 \
  libgtk-3-0 \
  libayatana-appindicator3-1
```

Las librerías exactas pueden variar según la distribución y versión.

### Instalación mediante `.deb`

1. Descarga `Pretorian_0.0.1_amd64.deb`.
2. Verifica el hash.
3. Instala:

```bash
cd ~/Descargas
sudo apt install ./Pretorian_0.0.1_amd64.deb
```

Si el sistema pide dependencias:

```bash
sudo apt -f install
```

Después ejecuta desde terminal:

```bash
pretorian
```

O busca **Pretorian** en el lanzador de aplicaciones.

Para desinstalar:

```bash
sudo apt remove pretorian
```

### Instalación mediante `.AppImage`

1. Descarga `Pretorian_0.0.1_amd64.AppImage`.
2. Verifica el hash.
3. Dale permiso de ejecución:

```bash
chmod +x ~/Descargas/Pretorian_0.0.1_amd64.AppImage
```

4. Ejecútala:

```bash
~/Descargas/Pretorian_0.0.1_amd64.AppImage
```

Si el sistema pide una configuración de FUSE:

```bash
sudo apt install fuse libfuse2
```

En algunos escritorios también puedes integrar la AppImage con un lanzador mediante opciones del gestor de AppImages.

### Comprobación inicial en Linux

1. Abre Pretorian desde el menú o terminal.
2. Crea una bóveda en una ruta fuera de `/tmp`, por ejemplo `~/Documentos/Pretorian/pretorian.vault`.
3. Usa una contraseña temporal de al menos 12 caracteres.
4. Crea una credencial de prueba.
5. Bloquea y abre la bóveda.
6. Crea un backup en `~/Documentos/Pretorian-backups/`.
7. Cierra la aplicación y vuelve a abrirla para comprobar persistencia.

## 5. Crear bóveda por primera vez

Al iniciar Pretorian, la opción seleccionada es **Abrir existente**. Para empezar desde cero:

1. Selecciona **Crear bóveda**. Si quieres instrucciones, abre **Ver guía paso a paso**.
2. La ubicación inicial es la carpeta Documentos del sistema. Puedes dejarla o pulsar **Elegir carpeta**; Pretorian creará allí `pretorian.vault`.
3. Introduce una contraseña maestra de al menos 12 caracteres. Pretorian no puede recuperarla; guárdala en un lugar seguro.
4. Confirma la creación para entrar en la aplicación.
5. Cuando vuelvas a abrir Pretorian, elige **Abrir existente**, selecciona el archivo `pretorian.vault` y escribe tu contraseña maestra.

La contraseña maestra no puede recuperarse por sí sola. Antes de guardar secretos reales, crea una clave de recuperación y guárdala fuera del equipo.

Al seleccionar **Recuperar**, primero elige el archivo `.vault`. Pretorian comprueba que sea una bóveda reconocible y solo entonces muestra el campo para introducir la clave de recuperación.

## 6. Backup y recuperación

### Crear backup

1. Abre una bóveda.
2. Entra en **Ajustes**.
3. Selecciona **Crear backup cifrado**.
4. Elige una ruta nueva con extensión `.vault`.
5. Conserva el backup y el archivo original por separado.

### Crear clave de recuperación

1. En **Ajustes**, selecciona **Crear clave de recuperación**.
2. Copia la clave o guárdala manualmente fuera de Pretorian.
3. No guardes la única copia dentro de la propia bóveda o carpeta del backup.

### Restaurar

1. Selecciona **Restaurar backup** en Ajustes.
2. Elige el archivo `.vault` de backup.
3. Elige una ruta nueva para el archivo restaurado.
4. La restauración no debe sobrescribir automáticamente un archivo existente.
5. Bloquea y abre la bóveda restaurada.

## 7. Actualizar Pretorian

Antes de cada actualización:

1. Crea un backup cifrado.
2. Guarda la clave de recuperación fuera del equipo.
3. Exporta o copia manualmente cualquier archivo `.vault` importante.
4. Cierra Pretorian.
5. Instala el nuevo `.exe`, `.msi`, `.deb` o `.AppImage`.
6. Abre el archivo `.vault` original o restaurado y verifica una credencial de prueba.
7. Comprueba migraciones y persistencia antes de continuar.

Nunca instales una versión y elimines la anterior antes de confirmar que puede abrir tu bóveda.

## 8. Smoke test recomendado antes de secretos reales

En Windows y Linux, completa al menos:

- [ ] La aplicación abre y muestra el estado protegido.
- [ ] Se crea una bóveda con contraseña mínima de 12 caracteres.
- [ ] Se bloquea y desbloquea con contraseña correcta.
- [ ] Se rechaza una contraseña incorrecta.
- [ ] Se puede crear, buscar, editar y eliminar una credencial.
- [ ] Las credenciales cifradas aparecen ocultas por defecto.
- [ ] El archivo `.vault` no muestra el secreto en texto claro.
- [ ] Se crea un backup y se restaura a una ruta distinta.
- [ ] Se crea una clave de recuperación y se usa en una copia separada.
- [ ] El portapapeles se limpia sin borrar contenido cambiado posteriormente.
- [ ] El bloqueado invalida el acceso inmediato a secretos.
- [ ] La desinstalación conserva archivos `.vault` y backups externos.
- [ ] Los hashes coinciden con `SHA256SUMS.txt`.

## 9. Solución de problemas

### SmartScreen o antivirus bloquea el `.exe`

- Confirma el hash contra `SHA256SUMS.txt`.
- Comprueba que el archivo procede de la release oficial de GitHub.
- No desactives el antivirus sin una justificación; primero revisa el informe del ejecutable.

### Windows no abre el instalador

- Instala o repara Microsoft Edge WebView2.
- Comprueba que la versión descargada corresponde a Windows 64 bits.
- Ejecuta desde una ubicación con permisos normales y evita rutas de red temporalmente.

### Linux: dependencias faltantes

```bash
sudo apt update
sudo apt install -f
ldd ./pretorian | grep "not found"
```

También puede necesitar el paquete de dependencias WebKit/GTK indicado por tu distribución.

### AppImage no ejecuta

```bash
chmod +x Pretorian_0.0.1_amd64.AppImage
sudo apt install -y fuse libfuse2
./Pretorian_0.0.1_amd64.AppImage
```

### El archivo `.vault` no abre después de instalar

- Comprueba que no moviste el archivo.
- Prueba abrirlo con el botón **Elegir** usando la ruta completa.
- Usa primero el backup más reciente.
- Revisa que no cambió el nombre ni se truncó el archivo.
- No modifiques el archivo manualmente.

## 10. Advertencias de seguridad

- Pretorian no ofrece recuperación si pierdes la contraseña maestra y la clave de recuperación.
- Los parámetros Argon2id siguen provisionales hasta medirlos en hardware objetivo.
- El portapapeles puede mantener copias fuera de Pretorian según el sistema operativo.
- Backup, restauración y recuperación requieren pruebas reales antes de considerarse una garantía estable.
- Esta aplicación no sustituye copias externas, cifrado de disco completo o políticas de respaldo del usuario.
