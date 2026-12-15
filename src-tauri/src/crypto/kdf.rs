//! Derivación de la KEK desde la contraseña maestra con Argon2id.
//!
//! Argon2id es deliberadamente lento y consume mucha memoria: así, probar
//! millones de contraseñas contra una bóveda robada resulta carísimo.
//!
//! Los parámetros se guardan junto a la bóveda, pero un archivo malicioso
//! podría pedir parámetros absurdos para agotar la memoria o la CPU, o parámetros
//! ridículos para debilitar la clave (downgrade). Por eso TODO parámetro leído
//! de un archivo pasa por `KdfParams::new`, que aplica un mínimo y un máximo.

use argon2::{Algorithm, Argon2, Params, Version};
use zeroize::Zeroizing;

use super::error::{CryptoError, Result};
use super::secret::{SecretKey, KEY_LEN};

pub const SALT_LEN: usize = 16;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct KdfParams {
    m_cost_kib: u32,
    t_cost: u32,
    p_cost: u32,
}

impl KdfParams {
    // Mínimos: suelo de la guía OWASP para Argon2id (19 MiB, 2 iteraciones, 1 hilo).
    pub const MIN_M_COST_KIB: u32 = 19 * 1024;
    pub const MIN_T_COST: u32 = 2;
    pub const MIN_P_COST: u32 = 1;
    // Máximos: evitan que un archivo manipulado agote recursos. PROVISIONALES.
    pub const MAX_M_COST_KIB: u32 = 512 * 1024;
    pub const MAX_T_COST: u32 = 10;
    pub const MAX_P_COST: u32 = 8;

    /// Valores por defecto PROVISIONALES: aún NO medidos en el hardware objetivo
    /// (spec §5.2: "no copiar parámetros de ejemplo sin medirlos").
    pub const PROVISIONAL_DEFAULT: Self = Self {
        m_cost_kib: 64 * 1024,
        t_cost: 3,
        p_cost: 1,
    };

    pub fn new(m_cost_kib: u32, t_cost: u32, p_cost: u32) -> Result<Self> {
        let ok = (Self::MIN_M_COST_KIB..=Self::MAX_M_COST_KIB).contains(&m_cost_kib)
            && (Self::MIN_T_COST..=Self::MAX_T_COST).contains(&t_cost)
            && (Self::MIN_P_COST..=Self::MAX_P_COST).contains(&p_cost);
        if ok {
            Ok(Self {
                m_cost_kib,
                t_cost,
                p_cost,
            })
        } else {
            Err(CryptoError::InvalidKdfParams)
        }
    }

    pub fn m_cost_kib(&self) -> u32 {
        self.m_cost_kib
    }
    pub fn t_cost(&self) -> u32 {
        self.t_cost
    }
    pub fn p_cost(&self) -> u32 {
        self.p_cost
    }
}

/// Deriva la KEK. `KdfParams` ya está validado por construcción.
pub fn derive_kek(password: &[u8], salt: &[u8; SALT_LEN], params: &KdfParams) -> Result<SecretKey> {
    if password.is_empty() {
        return Err(CryptoError::EmptyPassword);
    }
    let argon_params = Params::new(
        params.m_cost_kib,
        params.t_cost,
        params.p_cost,
        Some(KEY_LEN),
    )
    .map_err(|_| CryptoError::Kdf)?;
    let argon = Argon2::new(Algorithm::Argon2id, Version::V0x13, argon_params);

    let mut out = Zeroizing::new([0u8; KEY_LEN]);
    argon
        .hash_password_into(password, salt, &mut *out)
        .map_err(|_| CryptoError::Kdf)?;
    Ok(SecretKey::from_bytes(*out))
}

#[cfg(test)]
pub(crate) use tests::min_params;

#[cfg(test)]
mod tests {
    use super::*;

    pub fn min_params() -> KdfParams {
        KdfParams::new(
            KdfParams::MIN_M_COST_KIB,
            KdfParams::MIN_T_COST,
            KdfParams::MIN_P_COST,
        )
        .unwrap()
    }

    #[test]
    fn misma_entrada_da_la_misma_clave() {
        let salt = [7u8; SALT_LEN];
        let a = derive_kek(b"correcta", &salt, &min_params()).unwrap();
        let b = derive_kek(b"correcta", &salt, &min_params()).unwrap();
        assert_eq!(a.expose(), b.expose());
    }

    #[test]
    fn salt_distinto_deriva_clave_distinta() {
        let a = derive_kek(b"correcta", &[1u8; SALT_LEN], &min_params()).unwrap();
        let b = derive_kek(b"correcta", &[2u8; SALT_LEN], &min_params()).unwrap();
        assert_ne!(a.expose(), b.expose());
    }

    #[test]
    fn contrasena_distinta_deriva_clave_distinta() {
        let salt = [3u8; SALT_LEN];
        let a = derive_kek(b"correcta", &salt, &min_params()).unwrap();
        let b = derive_kek(b"correctA", &salt, &min_params()).unwrap();
        assert_ne!(a.expose(), b.expose());
    }

    #[test]
    fn parametros_distintos_derivan_clave_distinta() {
        let salt = [3u8; SALT_LEN];
        let other =
            KdfParams::new(KdfParams::MIN_M_COST_KIB, KdfParams::MIN_T_COST + 1, 1).unwrap();
        let a = derive_kek(b"correcta", &salt, &min_params()).unwrap();
        let b = derive_kek(b"correcta", &salt, &other).unwrap();
        assert_ne!(a.expose(), b.expose());
    }

    #[test]
    fn contrasena_vacia_se_rechaza() {
        let r = derive_kek(b"", &[0u8; SALT_LEN], &min_params());
        assert_eq!(r.unwrap_err(), CryptoError::EmptyPassword);
    }

    #[test]
    fn limites_de_parametros_se_aplican() {
        let (mm, mt, mp) = (
            KdfParams::MIN_M_COST_KIB,
            KdfParams::MIN_T_COST,
            KdfParams::MIN_P_COST,
        );
        // Por debajo del mínimo (downgrade)
        assert!(KdfParams::new(mm - 1, mt, mp).is_err());
        assert!(KdfParams::new(mm, mt - 1, mp).is_err());
        assert!(KdfParams::new(mm, mt, 0).is_err());
        // Por encima del máximo (agotamiento de recursos)
        assert!(KdfParams::new(KdfParams::MAX_M_COST_KIB + 1, mt, mp).is_err());
        assert!(KdfParams::new(mm, KdfParams::MAX_T_COST + 1, mp).is_err());
        assert!(KdfParams::new(mm, mt, KdfParams::MAX_P_COST + 1).is_err());
        assert!(KdfParams::new(u32::MAX, u32::MAX, u32::MAX).is_err());
        // Los bordes exactos son válidos
        assert!(KdfParams::new(mm, mt, mp).is_ok());
        assert!(KdfParams::new(
            KdfParams::MAX_M_COST_KIB,
            KdfParams::MAX_T_COST,
            KdfParams::MAX_P_COST
        )
        .is_ok());
    }

    /// Herramienta de medición (no es un test de corrección). Ejecutar en cada equipo objetivo:
    ///   cargo test --manifest-path src-tauri/Cargo.toml bench_argon2 -- --ignored --nocapture
    #[test]
    #[ignore = "medición manual de rendimiento"]
    fn bench_argon2() {
        use std::time::Instant;
        let salt = [5u8; SALT_LEN];
        for (m, t, p) in [
            (19 * 1024, 2, 1),
            (64 * 1024, 3, 1),
            (128 * 1024, 3, 1),
            (256 * 1024, 3, 1),
        ] {
            let params = KdfParams::new(m, t, p).unwrap();
            let start = Instant::now();
            for _ in 0..3 {
                derive_kek(b"medicion", &salt, &params).unwrap();
            }
            println!(
                "m={:>6} KiB t={t} p={p}: {:?} por derivación",
                m,
                start.elapsed() / 3
            );
        }
    }

    #[test]
    fn el_valor_por_defecto_provisional_respeta_los_limites() {
        let d = KdfParams::PROVISIONAL_DEFAULT;
        assert!(KdfParams::new(d.m_cost_kib(), d.t_cost(), d.p_cost()).is_ok());
    }
}
