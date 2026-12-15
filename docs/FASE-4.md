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

## Inventario trasladado a Fases posteriores

Los siguientes asuntos quedan registrados para que no se pierdan:

- [ ] Añadir bloqueo automático por inactividad y configuración de timeout (Fase 5).
- [ ] Integrar bloqueo con suspensión y bloqueo de sesión de Windows/Linux, según APIs disponibles (Fase 5).
- [ ] Limpiar el portapapeles con protección contra sobrescribir contenido cambiado posteriormente (Fase 5).
- [ ] Implementar backup cifrado, restauración y pruebas de manipulación/contraseña incorrecta (Fase 5).
- [ ] Diseñar e implementar la clave de recuperación independiente, sin copiar el secreto útil dentro de la bóveda (Fase 5).
- [ ] Medir Argon2id en hardware Windows/Linux objetivo y fijar parámetros definitivos (Fase 5/6).
- [ ] Revisar copias temporales en memoria, swap, hibernación y volcados (Fase 5/6).
- [ ] Añadir selector nativo de archivos para bóvedas y archivos de backup (Fase 5).
- [ ] Resolver la aceptación visual/funcional E2E en Windows y Linux (Fase 6/7).
- [ ] Definir distribuciones Linux concretas, E2E Tauri y estrategia de automatización (Fases 6/7).
- [ ] Definir política de actualizaciones y migraciones definitivas de bóveda (Fases 6/7).

## Validación local

Los tests de interfaz cubren validación de contraseña maestra, creación y apertura de bóveda, errores visibles, creación/listado sin exponer la contraseña, detalle con revelado explícito, búsqueda, favoritos y generación.

Validación local completada:

- `npm run check` (con Cargo en `PATH`): formato, ESLint, TypeScript, 9 tests de interfaz y 54 tests Rust correctos; 1 test de medición manual ignorado.
- `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings`: correcto, incluido el lint Linux `items_after_test_module`.
- `npx tauri build --no-bundle`: correcto.

Estos resultados no sustituyen la comprobación de aceptación en Windows y Linux.
