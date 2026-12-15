# Fase 0 — Preparación y decisiones técnicas

## Objetivo

Entorno reproducible con app mínima Tauri 2 + React + TypeScript + Rust y pipeline de pruebas básico.

## Alcance y exclusiones

Incluye: scaffold, comando Rust de prueba, tests JS y Rust, lint/formato, CI.
Excluye: criptografía, SQLite, bóveda, CRUD, componentes shadcn concretos.

## Decisiones técnicas

| Decisión                                         | Motivo                                                                                |
| ------------------------------------------------ | ------------------------------------------------------------------------------------- |
| `lib.rs` + `main.rs` en `src-tauri`              | Convención de Tauri 2; `main.rs` solo llama a `run()`                                 |
| Comandos registrados en `build.rs` (AppManifest) | Solo comandos listados pueden concederse en capabilities (spec §3.2)                  |
| Tailwind CSS v4 + `components.json` de shadcn    | Los componentes se añaden con `npx shadcn@latest add <componente>` cuando hagan falta |
| `rust-version = 1.92`                            | Es el mínimo que exigen las versiones actuales de Tauri 2                             |
| Icono placeholder                                | Sustituir cuando exista identidad visual (spec §9.1)                                  |

## Resultados reales de pruebas (contenedor Linux x86_64, 15/12/2026)

| Prueba                 | Resultado                                                       |
| ---------------------- | --------------------------------------------------------------- |
| `npm run format:check` | OK                                                              |
| `npm run lint`         | OK                                                              |
| `npm run typecheck`    | OK                                                              |
| `npm test` (Vitest)    | 3/3 OK                                                          |
| `npm run build`        | OK                                                              |
| `cargo test`           | 2/2 OK (compila Tauri 2 completo con webkit2gtk-4.1, Rust 1.97) |

## NO verificado todavía

- Arranque real de la ventana (`npm run tauri dev`) en Linux y Windows.
- `cargo fmt --check` y `cargo clippy` (no disponibles en el entorno de generación; están en CI).
- Ejecución del workflow de GitHub Actions.
- Generación de instaladores (`tauri build`).
- Windows 10 / Windows 11.

## Puerta de salida de Fase 0 (pendiente)

Se cumple cuando los puntos "NO verificado" estén comprobados en Windows y Linux
y el pipeline de CI esté en verde.

## Siguiente paso

Fase 1: prototipo criptográfico aislado. Antes de escribir código hay que decidir la
biblioteca Argon2id/XChaCha20-Poly1305 (spec §15.2) — decisión a tomar contigo.
