//! Envoltorio de la DEK (jerarquía KEK/DEK, spec §5.1).
//!
//! Crear:   DEK aleatoria  +  salt aleatorio  ->  KEK = Argon2id(contraseña, salt)
//!          envoltorio = XChaCha20-Poly1305(KEK, DEK)
//! Abrir:   KEK = Argon2id(contraseña, salt)  ->  descifrar envoltorio -> DEK
//!
//! Formato binario v1 (106 bytes, little-endian):
//!
//!   offset  tamaño  campo
//!   0       4       magia "PRTV"
//!   4       1       versión de formato (1)
//!   5       1       id de KDF (1 = Argon2id v0x13)
//!   6       4       m_cost (KiB)
//!   10      4       t_cost
//!   14      4       p_cost
//!   18      16      salt
//!   34      72      DEK cifrada: nonce(24) || ciphertext(32) || etiqueta(16)
//!
//! Los primeros 34 bytes (la cabecera) se usan como AAD: si alguien modifica los
//! parámetros, el salt o la versión, la autenticación del envoltorio falla.
//! Esos datos no son secretos; lo que se protege es que no se puedan alterar.
//!
//! Al leer, la cabecera se valida COMPLETA (incluidos los límites KDF) ANTES de
//! gastar memoria o CPU en Argon2id.

use zeroize::Zeroizing;

use super::error::{CryptoError, Result};
use super::kdf::{derive_kek, KdfParams, SALT_LEN};
use super::random::random_array;
use super::seal::{open, seal, NONCE_LEN, TAG_LEN};
use super::secret::{SecretKey, KEY_LEN};

const MAGIC: &[u8; 4] = b"PRTV";
const FORMAT_VERSION: u8 = 1;
const KDF_ARGON2ID_V13: u8 = 1;
const HEADER_LEN: usize = 4 + 1 + 1 + 4 + 4 + 4 + SALT_LEN;
const SEALED_DEK_LEN: usize = NONCE_LEN + KEY_LEN + TAG_LEN;
pub const WRAPPED_DEK_LEN: usize = HEADER_LEN + SEALED_DEK_LEN;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WrappedDek {
    params: KdfParams,
    salt: [u8; SALT_LEN],
    sealed_dek: Vec<u8>,
}

fn header_bytes(params: &KdfParams, salt: &[u8; SALT_LEN]) -> [u8; HEADER_LEN] {
    let mut h = [0u8; HEADER_LEN];
    h[0..4].copy_from_slice(MAGIC);
    h[4] = FORMAT_VERSION;
    h[5] = KDF_ARGON2ID_V13;
    h[6..10].copy_from_slice(&params.m_cost_kib().to_le_bytes());
    h[10..14].copy_from_slice(&params.t_cost().to_le_bytes());
    h[14..18].copy_from_slice(&params.p_cost().to_le_bytes());
    h[18..34].copy_from_slice(salt);
    h
}

impl WrappedDek {
    pub fn to_bytes(&self) -> Vec<u8> {
        let mut out = Vec::with_capacity(WRAPPED_DEK_LEN);
        out.extend_from_slice(&header_bytes(&self.params, &self.salt));
        out.extend_from_slice(&self.sealed_dek);
        out
    }

    /// Interpreta bytes no confiables. Nunca entra en pánico; valida todo antes de
    /// que nadie pueda derivar una clave.
    pub fn from_bytes(bytes: &[u8]) -> Result<Self> {
        if bytes.len() != WRAPPED_DEK_LEN {
            return Err(CryptoError::MalformedData);
        }
        if &bytes[0..4] != MAGIC {
            return Err(CryptoError::MalformedData);
        }
        if bytes[4] != FORMAT_VERSION || bytes[5] != KDF_ARGON2ID_V13 {
            return Err(CryptoError::UnsupportedVersion);
        }
        let u32_at = |i: usize| -> Result<u32> {
            let arr: [u8; 4] = bytes[i..i + 4]
                .try_into()
                .map_err(|_| CryptoError::MalformedData)?;
            Ok(u32::from_le_bytes(arr))
        };
        let params = KdfParams::new(u32_at(6)?, u32_at(10)?, u32_at(14)?)?;
        let salt: [u8; SALT_LEN] = bytes[18..HEADER_LEN]
            .try_into()
            .map_err(|_| CryptoError::MalformedData)?;
        Ok(Self {
            params,
            salt,
            sealed_dek: bytes[HEADER_LEN..].to_vec(),
        })
    }
}

/// Crea una bóveda nueva: devuelve la DEK (en memoria) y su envoltorio (para guardar).
pub fn create(password: &[u8], params: KdfParams) -> Result<(SecretKey, WrappedDek)> {
    let dek = SecretKey::random()?;
    let wrapped = wrap(password, &dek, params)?;
    Ok((dek, wrapped))
}

/// Envuelve una DEK existente; se usa al cambiar la contraseña maestra.
pub(crate) fn wrap(password: &[u8], dek: &SecretKey, params: KdfParams) -> Result<WrappedDek> {
    let salt = random_array::<SALT_LEN>()?;
    let kek = derive_kek(password, &salt, &params)?;
    let sealed_dek = seal(&kek, dek.expose(), &header_bytes(&params, &salt))?;
    Ok(WrappedDek {
        params,
        salt,
        sealed_dek,
    })
}

/// Desbloquea: contraseña + envoltorio -> DEK. Contraseña incorrecta o envoltorio
/// alterado dan el mismo error (`Authentication`).
pub fn unlock(password: &[u8], wrapped: &WrappedDek) -> Result<SecretKey> {
    let kek = derive_kek(password, &wrapped.salt, &wrapped.params)?;
    let plain: Zeroizing<Vec<u8>> = open(
        &kek,
        &wrapped.sealed_dek,
        &header_bytes(&wrapped.params, &wrapped.salt),
    )?;
    let bytes: [u8; KEY_LEN] = plain[..]
        .try_into()
        .map_err(|_| CryptoError::MalformedData)?;
    Ok(SecretKey::from_bytes(bytes))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::crypto::kdf::min_params;

    const PASSWORD: &[u8] = b"correcta caballo bateria grapa";
    const WRONG: &[u8] = b"Zx9-erronea-7731";

    #[test]
    fn crear_y_desbloquear_devuelve_la_misma_dek() {
        let (dek, wrapped) = create(PASSWORD, min_params()).unwrap();
        let unlocked = unlock(PASSWORD, &wrapped).unwrap();
        assert_eq!(dek.expose(), unlocked.expose());
    }

    #[test]
    fn desbloquear_tras_serializar_y_leer_de_nuevo() {
        let (dek, wrapped) = create(PASSWORD, min_params()).unwrap();
        let bytes = wrapped.to_bytes();
        assert_eq!(bytes.len(), WRAPPED_DEK_LEN);
        let reread = WrappedDek::from_bytes(&bytes).unwrap();
        assert_eq!(reread, wrapped);
        assert_eq!(unlock(PASSWORD, &reread).unwrap().expose(), dek.expose());
    }

    #[test]
    fn contrasena_incorrecta_no_desbloquea() {
        let (_dek, wrapped) = create(PASSWORD, min_params()).unwrap();
        let err = unlock(b"incorrecta", &wrapped).unwrap_err();
        assert_eq!(err, CryptoError::Authentication);
    }

    #[test]
    fn contrasena_vacia_se_rechaza_al_crear() {
        assert_eq!(
            create(b"", min_params()).unwrap_err(),
            CryptoError::EmptyPassword
        );
    }

    #[test]
    fn cada_boveda_tiene_dek_y_salt_distintos() {
        let (dek_a, wrap_a) = create(PASSWORD, min_params()).unwrap();
        let (dek_b, wrap_b) = create(PASSWORD, min_params()).unwrap();
        assert_ne!(dek_a.expose(), dek_b.expose());
        assert_ne!(wrap_a.salt, wrap_b.salt);
        assert_ne!(wrap_a.sealed_dek, wrap_b.sealed_dek);
    }

    #[test]
    fn alterar_cualquier_byte_del_envoltorio_impide_desbloquear() {
        // Cabecera (parámetros, salt, versión) y DEK cifrada: ninguna alteración pasa.
        let (_dek, wrapped) = create(PASSWORD, min_params()).unwrap();
        let bytes = wrapped.to_bytes();
        for i in 0..bytes.len() {
            let mut tampered = bytes.clone();
            tampered[i] ^= 0x01;
            let result = WrappedDek::from_bytes(&tampered).and_then(|w| unlock(PASSWORD, &w));
            assert!(
                result.is_err(),
                "la alteración del byte {i} no fue detectada"
            );
        }
    }

    #[test]
    fn los_parametros_estan_autenticados() {
        // Cambiamos m_cost a otro valor VÁLIDO: pasa la validación de límites,
        // pero la autenticación debe fallar (también cambiaría la KEK).
        let (_dek, wrapped) = create(PASSWORD, min_params()).unwrap();
        let mut bytes = wrapped.to_bytes();
        let new_m = (KdfParams::MIN_M_COST_KIB + 1024).to_le_bytes();
        bytes[6..10].copy_from_slice(&new_m);
        let w = WrappedDek::from_bytes(&bytes).unwrap();
        assert_eq!(
            unlock(PASSWORD, &w).unwrap_err(),
            CryptoError::Authentication
        );
    }

    #[test]
    fn archivo_truncado_o_extendido_se_rechaza_sin_panico() {
        let (_dek, wrapped) = create(PASSWORD, min_params()).unwrap();
        let bytes = wrapped.to_bytes();
        for len in 0..bytes.len() {
            assert_eq!(
                WrappedDek::from_bytes(&bytes[..len]).unwrap_err(),
                CryptoError::MalformedData
            );
        }
        let mut longer = bytes.clone();
        longer.push(0);
        assert!(WrappedDek::from_bytes(&longer).is_err());
        assert!(WrappedDek::from_bytes(&[]).is_err());
    }

    #[test]
    fn magia_y_version_se_validan() {
        let (_dek, wrapped) = create(PASSWORD, min_params()).unwrap();
        let bytes = wrapped.to_bytes();

        let mut bad_magic = bytes.clone();
        bad_magic[0] = b'X';
        assert_eq!(
            WrappedDek::from_bytes(&bad_magic).unwrap_err(),
            CryptoError::MalformedData
        );

        let mut future_version = bytes.clone();
        future_version[4] = 2;
        assert_eq!(
            WrappedDek::from_bytes(&future_version).unwrap_err(),
            CryptoError::UnsupportedVersion
        );

        let mut other_kdf = bytes.clone();
        other_kdf[5] = 9;
        assert_eq!(
            WrappedDek::from_bytes(&other_kdf).unwrap_err(),
            CryptoError::UnsupportedVersion
        );
    }

    #[test]
    fn parametros_maliciosos_se_rechazan_antes_de_derivar() {
        let (_dek, wrapped) = create(PASSWORD, min_params()).unwrap();
        let bytes = wrapped.to_bytes();

        // m_cost gigante (agotamiento de memoria): rechazado al leer, sin llamar a Argon2.
        let mut huge = bytes.clone();
        huge[6..10].copy_from_slice(&u32::MAX.to_le_bytes());
        assert_eq!(
            WrappedDek::from_bytes(&huge).unwrap_err(),
            CryptoError::InvalidKdfParams
        );

        // m_cost mínimo (debilitamiento / downgrade): también rechazado.
        let mut weak = bytes.clone();
        weak[6..10].copy_from_slice(&8u32.to_le_bytes());
        assert_eq!(
            WrappedDek::from_bytes(&weak).unwrap_err(),
            CryptoError::InvalidKdfParams
        );

        // t_cost y p_cost fuera de rango.
        let mut slow = bytes.clone();
        slow[10..14].copy_from_slice(&u32::MAX.to_le_bytes());
        assert!(WrappedDek::from_bytes(&slow).is_err());
        let mut lanes = bytes;
        lanes[14..18].copy_from_slice(&0u32.to_le_bytes());
        assert!(WrappedDek::from_bytes(&lanes).is_err());
    }

    #[test]
    fn ni_errores_ni_debug_filtran_secretos() {
        let (dek, wrapped) = create(PASSWORD, min_params()).unwrap();
        let wrong_text = String::from_utf8_lossy(WRONG).to_string();
        let password_text = String::from_utf8_lossy(PASSWORD).to_string();
        let dek_hex: String = dek.expose().iter().map(|b| format!("{b:02x}")).collect();

        let mut messages = vec![
            format!("{wrapped:?}"),
            format!("{dek:?}"),
            format!("{:?}", unlock(WRONG, &wrapped).unwrap_err()),
            unlock(WRONG, &wrapped).unwrap_err().to_string(),
            format!("{:?}", create(b"", min_params()).unwrap_err()),
        ];
        messages.push(CryptoError::Authentication.to_string());

        for m in messages {
            assert!(!m.contains(&password_text), "filtra la contraseña: {m}");
            assert!(
                !m.contains(&wrong_text),
                "filtra la contraseña errónea: {m}"
            );
            assert!(!m.to_lowercase().contains(&dek_hex), "filtra la DEK: {m}");
        }
    }

    #[test]
    fn la_dek_protege_datos_de_la_boveda_de_extremo_a_extremo() {
        let (dek, wrapped) = create(PASSWORD, min_params()).unwrap();
        let sealed = seal(&dek, b"mensaje de prueba", b"registro:1").unwrap();
        // Simula cerrar y reabrir: solo se conservan el envoltorio y el ciphertext.
        let dek_again = unlock(
            PASSWORD,
            &WrappedDek::from_bytes(&wrapped.to_bytes()).unwrap(),
        )
        .unwrap();
        let plain = open(&dek_again, &sealed, b"registro:1").unwrap();
        assert_eq!(&plain[..], b"mensaje de prueba");
    }
}
