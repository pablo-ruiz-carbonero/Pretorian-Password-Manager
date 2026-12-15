# Fase 2 — Ciclo de vida de la bóveda

## Objetivo y alcance

Crear, guardar, desbloquear, bloquear y cambiar la contraseña maestra de un archivo `pretorian.vault`. La implementación es backend Rust; la interfaz funcional y el CRUD de credenciales quedan para las Fases 3 y 4.

## Decisiones aplicadas según PRETORIAN_SPEC

- La contraseña maestra debe tener al menos 12 caracteres Unicode; Rust valida la regla para crear, desbloquear y cambiarla.
- En SQLite solo quedan metadatos técnicos: `application_id`, `user_version`, un ID aleatorio de bóveda y el envoltorio criptográfico de la DEK. Fechas, categorías y etiquetas se guardarán cifradas cuando se incorporen las credenciales en Fase 3.
- Persistencia con `rusqlite` y SQLite incluido (`bundled`), sin depender de una biblioteca SQLite instalada en el sistema.
- Argon2id conserva `m=64 MiB, t=3, p=1` como valor **provisional**; todavía requiere medición en hardware Windows y Linux objetivo.

## Formato y comportamiento de Fase 2

- El formato inicial fue un archivo SQLite con extensión `.vault`, `application_id` `PRTV` y esquema `user_version=1`. La Fase 3 lo migra a v2 después de autenticar la bóveda.
- Tabla `vault_metadata`: singleton, `vault_id` aleatorio de 16 bytes y envoltorio de DEK autenticado. No se escriben contraseñas ni DEK en claro.
- La creación se prepara en un archivo temporal con permisos privados en Unix y se publica mediante un hard link que no sustituye un destino existente.
- El desbloqueo valida el identificador, la versión, el esquema y la integridad SQLite antes de procesar el envoltorio; el ciphertext manipulado y la contraseña incorrecta comparten error de autenticación.
- El bloqueo descarta el estado con la DEK en memoria. El cambio de contraseña verifica la actual y actualiza únicamente el envoltorio de la misma DEK en una transacción SQLite.
- Los comandos Tauri son explícitos y no devuelven claves ni texto claro al frontend. No se añadieron plugins ni capacidades genéricas.

## Pruebas de Fase 2

Pruebas automatizadas incluidas: mínimo de contraseña (incluidos caracteres Unicode), crear y reabrir, no sobrescribir un destino existente, ausencia de contraseña en el archivo, rechazo de contraseña errónea y ciphertext manipulado, archivo truncado, versión no soportada, cambio de contraseña conservando la DEK y rollback ante fallo durante la actualización SQLite.

Resultado de validación local: `cargo test` — 43 pasaron, 0 fallaron y 1 medición manual ignorada. `npm run check`, `cargo fmt --check`, Clippy de producción y `npx tauri build --no-bundle` pasan. Clippy estricto de todos los targets sigue bloqueado por un lint preexistente en `crypto/kdf.rs` (`items_after_test_module`); el resto de targets pasa al aislar ese lint.

## Limitaciones y asuntos pendientes

- Los comandos todavía no están conectados a una pantalla; eso corresponde a la Fase 4.
- En esta fase no había registros de credenciales; el esquema v2 y el CRUD cifrado están documentados en [FASE-3.md](./FASE-3.md).
- El valor Argon2id por defecto y sus límites siguen pendientes de mediciones en hardware objetivo.
- Las limitaciones de copias temporales en memoria, swap, hibernación y volcados siguen pendientes de revisión (SPEC §5.5 / Fase 5).
