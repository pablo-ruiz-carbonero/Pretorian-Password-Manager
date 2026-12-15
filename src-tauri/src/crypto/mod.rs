//! Módulo criptográfico de Pretorian, integrado por el backend de bóveda.
//!
//! No depende de Tauri, SQLite ni de la interfaz y nunca se expone directamente
//! como comando. El backend de bóveda controla su uso y conserva las claves en Rust.
//!
//! Capas (cada una hace una sola cosa):
//!   error      -> tipo de error sin información sensible
//!   random     -> aleatoriedad del sistema operativo (CSPRNG)
//!   secret     -> `SecretKey`: clave que se borra al destruirse y no se imprime
//!   kdf        -> Argon2id: contraseña + salt -> KEK (con límites de parámetros)
//!   seal       -> XChaCha20-Poly1305: cifrar/descifrar con nonce aleatorio y AAD
//!   vault_key  -> KEK/DEK: crear y abrir el envoltorio de la clave de datos
//!
//! No se implementa ninguna primitiva a mano: todo viene de bibliotecas RustCrypto.

pub mod error;
pub mod kdf;
pub mod random;
pub mod seal;
pub mod secret;
pub mod vault_key;

#[cfg(test)]
mod kat_tests;

pub use error::CryptoError;
pub use kdf::KdfParams;
pub use secret::SecretKey;
pub use vault_key::WrappedDek;
