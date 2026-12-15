//! Tipo para claves de 32 bytes (KEK y DEK).
//!
//! - Se borra de memoria al destruirse (`Zeroizing`).
//! - No implementa `Clone` ni `PartialEq`: así no se duplica ni se compara por accidente.
//! - Su `Debug` está redactado, para que un `{:?}` o un log nunca revele la clave.
//!
//! Limitación documentada (spec §5.5): borrar la variable no garantiza que no
//! queden copias en swap, hibernación, volcados de memoria o registros de CPU.

use zeroize::Zeroizing;

use super::error::Result;
use super::random::random_array;

pub const KEY_LEN: usize = 32;

pub struct SecretKey(Zeroizing<[u8; KEY_LEN]>);

impl SecretKey {
    /// Genera una clave nueva con el CSPRNG del sistema (así nace la DEK).
    pub fn random() -> Result<Self> {
        Ok(Self(Zeroizing::new(random_array::<KEY_LEN>()?)))
    }

    pub(crate) fn from_bytes(bytes: [u8; KEY_LEN]) -> Self {
        Self(Zeroizing::new(bytes))
    }

    /// Acceso a los bytes. Solo visible dentro del módulo/crate: la interfaz
    /// web jamás debe recibir esto (spec §3.1).
    pub(crate) fn expose(&self) -> &[u8; KEY_LEN] {
        &self.0
    }
}

impl std::fmt::Debug for SecretKey {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("SecretKey([REDACTED])")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn debug_no_revela_la_clave() {
        let key = SecretKey::from_bytes([0xAB; KEY_LEN]);
        let shown = format!("{key:?}");
        assert_eq!(shown, "SecretKey([REDACTED])");
        assert!(!shown.to_lowercase().contains("ab"));
    }

    #[test]
    fn dos_claves_aleatorias_son_distintas() {
        let a = SecretKey::random().unwrap();
        let b = SecretKey::random().unwrap();
        assert_ne!(a.expose(), b.expose());
    }
}
