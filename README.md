# Pretorian

Gestor de contraseñas de escritorio, **local y offline**. Windows 10/11 y Linux.
La fuente de verdad del proyecto es [`PRETORIAN_SPEC.md`](./PRETORIAN_SPEC.md).

> **Estado: Fase 6 en ejecución.** La Fase 5 está implementada localmente y
> validada localmente. Los asuntos operativos y de recuperación están listados
> en [`docs/FASE-5.md`](./docs/FASE-5.md). No uses esta versión para guardar
> secretos reales hasta cerrar el bloqueo, backup y recuperación.
> Los parámetros Argon2id siguen provisionales. Detalles en
> [`docs/FASE-2.md`](./docs/FASE-2.md).

## Requisitos

- Node.js 22 o superior.
- Rust 1.92 o superior (`rustup update stable`).
- **Linux (Debian/Ubuntu/Mint):**
  `sudo apt install libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev librsvg2-dev libssl-dev build-essential`
- **Windows 10/11:** Microsoft C++ Build Tools y WebView2 (ver
  [requisitos de Tauri 2](https://v2.tauri.app/start/prerequisites/)).

## Instalación

Consulta la [guía detallada de instalación](./docs/INSTALACION.md) para descargar `.exe`/`.msi` en Windows y `.deb`/`.AppImage` en Linux, verificar hashes e ejecutar el smoke test.

## Comandos

| Comando               | Qué hace                                        |
| --------------------- | ----------------------------------------------- |
| `npm install`         | Instala dependencias del frontend               |
| `npm run tauri dev`   | Arranca la app de escritorio en modo desarrollo |
| `npm run check`       | Formato + lint + tipos + tests (JS y Rust)      |
| `npm test`            | Tests del frontend (Vitest)                     |
| `npm run test:rust`   | Tests del backend (`cargo test`)                |
| `npm run tauri build` | Genera instaladores (NSIS, .deb, AppImage)      |

## Estructura

```text
src/                 Frontend React/TS (sin criptografía ni acceso a la base de datos)
  app/App.tsx        Coordina estado y operaciones de la interfaz
  app/screens/       Pantallas de bienvenida, credenciales, generador y ajustes
  app/components/    Navegación, feedback y diálogos reutilizables
  app/utils.ts       Formato y presentación de datos
styles/              Estilos globales y hojas CSS separadas por pantalla
  services/          Único punto de contacto con comandos Tauri
src-tauri/           Backend Rust
  src/commands/      Comandos explícitos expuestos al frontend
  src/crypto/        Argon2id, XChaCha20-Poly1305 y envoltorio KEK/DEK
  src/vault.rs       Ciclo de vida y persistencia SQLite (Fase 2)
  src/credentials.rs Modelo y CRUD cifrado de credenciales (Fase 3)
  src/password.rs    Generador criptográfico del sistema (Fase 4)
  capabilities/      Permisos mínimos de la ventana
docs/                Decisiones y resultados por fase
```

Siguiendo la spec (§10), los módulos `vault/`, `database/`, `security/`
y las carpetas `features/*` se crearán cuando su fase los necesite.

## Reglas ya aplicadas en esta base

- **Capacidades mínimas:** `build.rs` registra explícitamente los comandos
  de bóveda, credenciales y generador; la capacidad concede únicamente esos permisos.
- **CSP estricta:** sin recursos remotos, scripts inline ni `connect-src` externo.
- **Sin servidor HTTP local, sin telemetría, sin plugins de red.**
- **ESLint** prohíbe `localStorage`, `sessionStorage`, `Math.random` y `console.log`
  en el frontend.

Consulta [`docs/FASE-0.md`](./docs/FASE-0.md), [`docs/FASE-1.md`](./docs/FASE-1.md),
[`docs/FASE-2.md`](./docs/FASE-2.md), [`docs/FASE-3.md`](./docs/FASE-3.md),
[`docs/FASE-4.md`](./docs/FASE-4.md), [`docs/FASE-5.md`](./docs/FASE-5.md),
[`docs/FASE-6.md`](./docs/FASE-6.md), [`docs/FASE-7.md`](./docs/FASE-7.md) y
[`docs/INSTALACION.md`](./docs/INSTALACION.md)
para el estado y resultados reales de pruebas.
