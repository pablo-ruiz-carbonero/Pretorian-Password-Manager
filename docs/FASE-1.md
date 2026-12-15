# Fase 1 — Prototipo criptográfico aislado

## Objetivo

Validar el motor criptográfico (KEK/DEK con Argon2id + XChaCha20-Poly1305) **sin** mezclarlo con SQLite ni con la interfaz.

## Alcance y exclusiones

Incluye: módulo `src-tauri/src/crypto/` con sus pruebas.
Excluye: persistencia, comandos Tauri, interfaz, cambio de contraseña, recuperación, backups. El módulo **no está expuesto al frontend**.

## Decisión de biblioteca (spec §15.2) — tomada con el responsable del proyecto

RustCrypto: `argon2` 0.6, `chacha20poly1305` 0.11, `zeroize` 1, `getrandom` 0.4.

| Motivo     | Detalle                                                                                                                                                                                                                      |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rust puro  | Compila igual en Windows y Linux, sin toolchain de C                                                                                                                                                                         |
| Auditoría  | El README de `chacha20poly1305` indica una auditoría de NCC Group sin hallazgos significativos. No se ha encontrado/verificado una auditoría equivalente para `argon2`; Argon2 se valida aquí con el vector oficial RFC 9106 |
| Reversible | Todo queda detrás de `kdf`, `seal` y `vault_key`; cambiar de biblioteca no obliga a tocar el resto                                                                                                                           |

Se desactivaron las características por defecto (sin formato PHC ni RNG propio) para minimizar dependencias.

## Diseño

Ver comentarios de cabecera de cada archivo. Resumen:

- **DEK**: 32 bytes aleatorios del SO. Cifra los datos de la bóveda.
- **KEK**: `Argon2id(contraseña, salt)`. Solo cifra la DEK. No se guarda.
- **Envoltorio** (106 bytes, formato v1): cabecera de 34 bytes (magia `PRTV`, versión, id de KDF, m/t/p, salt) + DEK cifrada (nonce 24 + 32 + etiqueta 16). **La cabecera se usa como AAD**: alterar parámetros, salt o versión hace fallar la autenticación.
- **Validación previa**: al leer bytes no confiables se validan longitud, magia, versión y límites KDF _antes_ de ejecutar Argon2id.
- **Errores**: mensajes fijos; contraseña incorrecta y datos alterados dan el mismo `Authentication`.
- **Claves**: `SecretKey` se borra al destruirse, no es `Clone`/`PartialEq` y su `Debug` está redactado.

## Parámetros Argon2id

|             | Valor                | Estado                                                                  |
| ----------- | -------------------- | ----------------------------------------------------------------------- |
| Mínimos     | m=19 MiB, t=2, p=1   | Suelo OWASP; evita downgrade                                            |
| Máximos     | m=512 MiB, t=10, p=8 | **Provisionales**; evitan agotamiento de recursos por archivo malicioso |
| Por defecto | m=64 MiB, t=3, p=1   | **Provisional, SIN medir en hardware objetivo**                         |

Medición orientativa (servidor Linux de 1 núcleo, no representativo): 19 MiB/t2 ≈ 21 ms; 64 MiB/t3 ≈ 136 ms; 128 MiB/t3 ≈ 294 ms; 256 MiB/t3 ≈ 643 ms.
Para medir en un equipo objetivo:
`cargo test --manifest-path src-tauri/Cargo.toml bench_argon2 -- --ignored --nocapture`

## Resultados reales de pruebas (contenedor Linux x86_64, 15/12/2026)

`cargo test`: **34 pasaron, 0 fallaron, 1 ignorado** (la medición manual). Incluye 2 de Fase 0.

| Prueba obligatoria de la spec                                | Test(s)                                                                                                                                               | Resultado |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| Clave correcta descifra                                      | `crear_y_desbloquear_devuelve_la_misma_dek`, `ida_y_vuelta_con_la_clave_correcta`                                                                     | OK        |
| Contraseña incorrecta no desbloquea                          | `contrasena_incorrecta_no_desbloquea`, `clave_incorrecta_falla`                                                                                       | OK        |
| Alterar un byte del ciphertext → error                       | `alterar_cualquier_byte_produce_error_de_autenticacion` (todos los bytes), `alterar_cualquier_byte_del_envoltorio_impide_desbloquear` (los 106 bytes) | OK        |
| Alterar el nonce → error                                     | `alterar_el_nonce_produce_error`                                                                                                                      | OK        |
| Salt distinto → clave distinta                               | `salt_distinto_deriva_clave_distinta`                                                                                                                 | OK        |
| Cada cifrado, nonce nuevo                                    | `cada_cifrado_usa_un_nonce_nuevo` (2000 sin colisión)                                                                                                 | OK        |
| Sin secretos en logs                                         | `ni_errores_ni_debug_filtran_secretos`, `debug_no_revela_la_clave`                                                                                    | OK        |
| Límites KDF aplicados                                        | `limites_de_parametros_se_aplican`, `parametros_maliciosos_se_rechazan_antes_de_derivar`                                                              | OK        |
| Vectores conocidos                                           | `argon2id_rfc9106_vector`, `xchacha20poly1305_draft_vector`                                                                                           | OK        |
| Extra: truncado/extendido, versión, AAD, params autenticados | varios                                                                                                                                                | OK        |

Nota de proceso: un test (`ni_errores_ni_debug_filtran_secretos`) falló en la primera ejecución por un defecto del propio test (la contraseña de prueba "incorrecta" aparecía en el mensaje legítimo "contraseña incorrecta"). Se corrigió el test usando una cadena distintiva; el código no cambió.

## Limitaciones conocidas y riesgos

- **Memoria**: `zeroize` borra las claves al destruirse, pero hay copias temporales en pila (p. ej. `*out` en `derive_kek` y el array intermedio en `unlock`) que no se borran explícitamente, y no se controla swap, hibernación ni volcados (spec §5.5). Pendiente de revisión en Fase 5.
- **Contraseña**: la API criptográfica recibe `&[u8]`; borrar la copia del llamador es responsabilidad de la capa superior. La política acordada para bóvedas es un mínimo de 12 caracteres y se aplica en la capa de ciclo de vida (Fase 2), no en esta API aislada.
- **Parámetros KDF**: provisionales y sin medir en Windows 10/11 ni Linux objetivo.
- **Sin canal lateral probado**: no se han realizado pruebas de tiempo constante propias; se confía en las bibliotecas.
- **Fuera de alcance aquí**: cambio de contraseña, clave de recuperación, AAD por registro (Fase 3), migraciones.

## NO verificado todavía

- `cargo clippy -D warnings` (clippy no disponible en el entorno de generación).
- `cargo fmt --check` con el rustfmt de la versión estable actual (se usó rustfmt 1.7.0 del sistema).
- `cargo audit` / `cargo deny` (Fase 6) sobre las nuevas dependencias.
- Compilación y tests en Windows.
- Ejecución del CI.

## Puerta de salida

Las pruebas criptográficas están. Los parámetros Argon2id siguen provisionales y pendientes de medir en hardware objetivo. Por autorización expresa, la Fase 2 comienza antes de cerrar esta puerta formal: se mantienen `m=64 MiB, t=3, p=1` como valor provisional documentado y la revisión completa del diseño sigue pendiente.

## Siguiente paso propuesto: Fase 2

Formato SQLite de `pretorian.vault`, crear/bloquear/desbloquear bóveda y cambio de contraseña. Las decisiones sobre metadatos visibles y longitud mínima de contraseña quedaron registradas en §15 de la SPEC.
