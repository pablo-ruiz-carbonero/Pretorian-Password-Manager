# Fase 3 — Modelo de datos y CRUD cifrado

## Alcance

Implementar el modelo y las operaciones backend para crear, listar, leer, actualizar y eliminar credenciales. La interfaz de usuario, búsqueda/filtrado y portapapeles quedan fuera de esta fase.

## Persistencia y protección de datos

- El esquema SQLite pasa a `user_version=2` e incorpora `credentials`; solo el ID aleatorio técnico queda visible.
- Título, servicio, usuario, contraseña, URL, notas, categoría, etiquetas, fechas de creación/modificación y favorito se cifran individualmente con XChaCha20-Poly1305.
- El AAD incorpora un dominio/versionado, el ID de bóveda, el ID aleatorio de registro y un identificador distinto por campo. No se pueden intercambiar ciphertext entre campos, registros o bóvedas.
- Los campos opcionales, las etiquetas y el favorito también se cifran; el esquema evita revelar en claro si tienen valor.
- Los plaintext temporales usan `Zeroizing`; el modelo devuelto al frontend borra sus strings al destruirse. La serialización IPC y el propio frontend siguen sujetos a las limitaciones de memoria documentadas en la SPEC.
- Los largos de ciphertext y el número de registros permanecen observables en SQLite; no se implementa padding.
- SQLite limita los valores/filas a 2 MiB por conexión y las entradas tienen límites por campo para controlar archivos manipulados o excesivos.

## Migración

Las bóvedas de Fase 2 (`user_version=1`) se migran de forma transaccional tras autenticar contraseña y envoltorio DEK. La migración conserva ID y envoltorio; si la autenticación falla o la versión/esquema es desconocido, no altera el archivo.

## Interfaz backend

Comandos Tauri explícitos: `credential_create`, `credential_list`, `credential_get`, `credential_update` y `credential_delete`. Solo operan con una bóveda desbloqueada; no exponen DEK ni claves derivadas. La capacidad concede permisos individualizados para cada comando.

## Validación

Las pruebas verifican CRUD y persistencia tras reabrir, ausencia de campos sensibles en claro, AAD contra intercambio de campos/registros/bóvedas, autenticación fallida sin migración, migración v1→v2, errores controlados y rollback ante fallos SQLite.

Resultado local: `npm run check` pasó; `cargo test` obtuvo 51 pruebas correctas, 0 fallidas y 1 medición manual ignorada. También pasaron Clippy para todos los targets al aislar el lint preexistente `items_after_test_module` de `crypto/kdf.rs`, y `npx tauri build --no-bundle`.
