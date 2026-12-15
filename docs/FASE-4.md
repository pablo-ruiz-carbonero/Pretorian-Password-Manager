# Fase 4 — Interfaz funcional

## Alcance implementado

- Pantallas de bienvenida para crear una bóveda y desbloquear un archivo existente.
- Dashboard de credenciales con búsqueda en campos descifrados, filtro de categoría y favoritos.
- Detalle de credencial con contraseña oculta inicialmente, revelado explícito y ocultación automática a los 15 segundos.
- Formularios de alta y edición, confirmación de borrado y mensajes de error/estado visibles.
- Generador en Rust mediante el CSPRNG del sistema, con controles de longitud y clases de caracteres.
- Copia de usuario y contraseña al portapapeles; la interfaz avisa que el sistema operativo podría conservar un historial.
- Ajuste para cambiar la contraseña maestra sin volver a cifrar la DEK.
- Bloqueo manual que limpia la información de credenciales, contraseñas y filtros en el estado de React.

Los listados y las respuestas de creación/edición usan resúmenes sin contraseña; el listado solo descifra los campos necesarios para el resumen. La contraseña completa solo se solicita al abrir o editar una credencial. La interfaz no persiste credenciales ni secretos en `localStorage` o `sessionStorage`.

## Limitaciones pendientes

- La ruta del archivo `.vault` se introduce manualmente; aún no hay selector nativo de archivos.
- La limpieza automática del portapapeles, bloqueo por inactividad, backup y recuperación corresponden a la Fase 5.
- Los parámetros Argon2id siguen provisionales hasta medirlos en equipos objetivo.
- La aceptación visual/funcional en Windows y Linux sigue pendiente; las pruebas locales de componentes no sustituyen esa verificación.

## Validación local

Los tests de interfaz cubren validación de contraseña maestra, creación y apertura de bóveda, errores visibles, creación/listado sin exponer la contraseña, detalle con revelado explícito, búsqueda, favoritos y generación.

Validación local completada:

- `npm run check` (con Cargo en `PATH`): formato, ESLint, TypeScript, 9 tests de interfaz y 54 tests Rust correctos; 1 test de medición manual ignorado.
- `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings`: correcto, incluido el lint Linux `items_after_test_module`.
- `npx tauri build --no-bundle`: correcto.

Estos resultados no sustituyen la comprobación de aceptación en Windows y Linux.
