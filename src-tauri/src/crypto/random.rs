//! Aleatoriedad criptográficamente segura.
//!
//! Usamos `getrandom`, que llama al generador del sistema operativo
//! (BCryptGenRandom en Windows, getrandom(2) en Linux). Si falla, devolvemos
//! error: NUNCA se recurre a una alternativa débil.

use super::error::{CryptoError, Result};

pub fn fill(buf: &mut [u8]) -> Result<()> {
    getrandom::fill(buf).map_err(|_| CryptoError::Random)
}

pub fn random_array<const N: usize>() -> Result<[u8; N]> {
    let mut out = [0u8; N];
    fill(&mut out)?;
    Ok(out)
}
