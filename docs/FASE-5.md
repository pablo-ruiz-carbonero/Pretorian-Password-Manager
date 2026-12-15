# Fase 5 — Seguridad operativa y recuperación

## Objetivo

Endurecer el comportamiento operativo de la aplicación: bloqueo automático, protección del portapapeles, backups cifrados, restauración y recuperación independiente.

## Trabajo previsto

- [ ] Bloqueo automático por inactividad con timeout configurable.
- [ ] Bloqueo manual consolidado y limpieza completa del estado React.
- [ ] Integración con eventos de bloqueo/suspensión del sistema cuando las APIs Tauri/plataforma lo permitan.
- [ ] Invalidación automática del acceso a secretos al bloquear la bóveda.
- [ ] Limpieza condicionada del portapapeles sin sobrescribir contenido copiado después por el usuario.
- [ ] Backup cifrado completo de la bóveda.
- [ ] Restauración segura de backup con autenticación y fallo controlado ante manipulación.
- [ ] Clave de recuperación independiente de la contraseña maestra y fuera de la bóveda.
- [ ] Protección de envoltorios alternativos de la DEK.
- [ ] Revisión de memoria, logs, temporales, permisos y copias temporales.
- [ ] Selector nativo de rutas para bóvedas y backups.
- [ ] Pruebas de timeout, bloqueo, backup/restauración, manipulación y recuperación.

## Pendientes definidos en la SPEC

- Medir los parámetros Argon2id en hardware objetivo antes de fijar una configuración definitiva.
- Definir el formato exacto de backup y recuperación.
- Definir las plataformas/eventos disponibles para bloqueo por suspensión o bloqueo de sesión.
- Revisión de buffers, swap, hibernación y volcados de memoria.

## Implementación local actual

- Bloqueo por inactividad configurable en React y bloqueo manual consolidado.
- Bloqueo al ocultar la pestaña o perder la visibilidad de la ventana.
- Selector nativo de bóveda y backup mediante el plugin de diálogo Tauri.
- Portapapeles nativo con limpieza a 30 segundos solo si el contenido no cambió.
- Backup cifrado por copia del archivo SQLite ya protegido y restauración a una ruta nueva.
- Recuperación independiente: clave aleatoria de 32 bytes codificada en 52 caracteres Base32, envolviendo la DEK sin guardar la clave útil en la bóveda.
- Migración de esquemas v1→v2→v3 para incorporar el envoltorio de recuperación.

## Validación completada

- Suite Rust: 56 pruebas correctas y 1 medición manual ignorada, incluyendo backup/restauración y recuperación independiente.
- Suite frontend: 11 pruebas correctas, incluyendo la selección de destino para backup y comprobación de que recuperación no invoca el comando de backup.
- Build Tauri sin bundle: correcto.
- Clippy estricto: correcto tras corregir el lint de Fase 4.
- Integración exacta con suspensión/bloqueo de sesión y aceptación visual en Windows/Linux sigue pendiente.

## Corrección de permisos de backup

La capacidad `default` debe incluir `allow-vault-backup` además de los permisos para crear/usar recuperación y restaurar. Sin esa concesión, Tauri bloquea `vault_backup` antes de ejecutar el backend, por lo que el selector de destino aparece pero no se escribe el archivo. El destino se publica mediante enlace atómico; los errores de filesystem se informan como error de E/S y los conflictos de nombre como archivo existente.

## Puerta de salida

- Backup/restauración y recuperación probados.
- Bloqueo por inactividad y bloqueo manual verificados.
- El estado desbloqueado y los secretos no permanecen accesibles después del bloqueo.
- No se conserva la clave de recuperación útil únicamente dentro del archivo de bóveda.
