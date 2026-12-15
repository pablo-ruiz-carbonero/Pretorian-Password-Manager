# Fase 6 — Seguridad y robustez

## Alcance

Revisión de dependencias, capacidad mínima de Tauri, CSP, almacenamiento frontend, logs, temporales, corrupción de archivos y pruebas de regresión.

## Auditoría actual

- `npm audit --omit=dev`: sin vulnerabilidades conocidas.
- `cargo audit`: sin vulnerabilidades conocidas después de actualizar `rusqlite` a `0.44.0` y `libsqlite3-sys` a `0.41.0`.
- GitHub Actions ejecuta `npm audit --omit=dev` y `cargo audit` en Linux y Windows.
- `cargo-deny` no aporta una puerta adicional en este momento: no hay configuración de licencias/sources ni política aprobada; se usa Cargo Audit como herramienta principal.

## Superficie revisada

- CSP estricta en producción; sin scripts, conexiones o recursos remotos propios.
- Sin `localStorage`, `sessionStorage`, `console.log`, telemetría o llamadas HTTP propias.
- Capacidades Tauri limitadas a comandos explícitos de la app, diálogo y portapapeles.
- Archivos temporales con nombre aleatorio y permisos `0600` en Unix; eliminados mediante `Drop`.
- Archivos SQLite se abren con límites de tamaño y validación de aplicación, versión, tablas y columnas.
- Backup/restore usan archivos temporales validados antes de publicar el destino mediante enlace físico.
- La clave de recuperación usa Base32 con validación canónica para rechazar padding no codificado.

## Pruebas

- Suite Rust completa: 57 pruebas correctas y 1 medición manual ignorada, incluyendo CRUD, cifrado, AAD, migraciones, manipulación, truncamiento, backup, restauración y recuperación canónica.
- Suite frontend: 11 pruebas correctas de creación, apertura, CRUD, favoritos, búsqueda, backup y recuperación.
- Clippy estricto con `-D warnings`.
- Build Tauri sin bundle.

## Limitaciones y pendientes

- La medición Argon2id en hardware objetivo todavía no fija parámetros definitivos.
- Las pruebas E2E reales siguen pendientes en Windows 10/11 y Linux.
- La integración con bloqueo/suspensión depende de APIs Tauri/plataforma y requiere validación del sistema operativo.
- El cierre físico seguro ante swap, hibernación o volcados no puede garantizarse completamente desde esta aplicación.
- Fuzzing estructurado y `cargo-fuzz` no están todavía automatizados.

## Puerta de salida

No quedan vulnerabilidades críticas o altas conocidas sin resolver en las dependencias auditadas. Las vulnerabilidades medias/dependencias nuevas deben bloquear CI o quedar aceptadas explícitamente en una revisión posterior.
