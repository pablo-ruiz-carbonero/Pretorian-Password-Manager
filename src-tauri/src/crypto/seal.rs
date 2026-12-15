//! Cifrado autenticado con XChaCha20-Poly1305.
//!
//! Formato de salida de `seal`:  nonce (24 bytes) || ciphertext || etiqueta (16 bytes)
//!
//! - El nonce es aleatorio y nuevo en CADA cifrado. XChaCha20 usa 192 bits de nonce
//!   precisamente para que elegirlos al azar sea seguro (la probabilidad de repetir
//!   uno es despreciable), sin llevar contadores.
//! - La etiqueta Poly1305 garantiza integridad: si cambia cualquier byte del
//!   nonce, del ciphertext, de la etiqueta o del AAD, `open` falla y NO devuelve nada.
//! - AAD (datos asociados autenticados): datos NO secretos que quedan "atados" al
//!   ciphertext. Si alguien mueve el ciphertext a otro contexto, el AAD no coincide
//!   y falla (spec §5.3).

use chacha20poly1305::aead::{Aead, Payload};
use chacha20poly1305::{KeyInit, XChaCha20Poly1305, XNonce};
use zeroize::Zeroizing;

use super::error::{CryptoError, Result};
use super::random::random_array;
use super::secret::SecretKey;

pub const NONCE_LEN: usize = 24;
pub const TAG_LEN: usize = 16;

fn cipher(key: &SecretKey) -> Result<XChaCha20Poly1305> {
    XChaCha20Poly1305::new_from_slice(key.expose()).map_err(|_| CryptoError::Encryption)
}

pub fn seal(key: &SecretKey, plaintext: &[u8], aad: &[u8]) -> Result<Vec<u8>> {
    let cipher = cipher(key)?;
    let nonce_bytes = random_array::<NONCE_LEN>()?;
    let nonce = XNonce::from(nonce_bytes);
    let ciphertext = cipher
        .encrypt(
            &nonce,
            Payload {
                msg: plaintext,
                aad,
            },
        )
        .map_err(|_| CryptoError::Encryption)?;

    let mut out = Vec::with_capacity(NONCE_LEN + ciphertext.len());
    out.extend_from_slice(&nonce_bytes);
    out.extend_from_slice(&ciphertext);
    Ok(out)
}

/// Devuelve el texto plano solo si la autenticación es válida. El resultado se
/// borra de memoria al destruirse.
pub fn open(key: &SecretKey, sealed: &[u8], aad: &[u8]) -> Result<Zeroizing<Vec<u8>>> {
    if sealed.len() < NONCE_LEN + TAG_LEN {
        return Err(CryptoError::MalformedData);
    }
    let (nonce_bytes, ciphertext) = sealed.split_at(NONCE_LEN);
    let nonce_arr: [u8; NONCE_LEN] = nonce_bytes
        .try_into()
        .map_err(|_| CryptoError::MalformedData)?;
    let nonce = XNonce::from(nonce_arr);

    let plaintext = cipher(key)?
        .decrypt(
            &nonce,
            Payload {
                msg: ciphertext,
                aad,
            },
        )
        .map_err(|_| CryptoError::Authentication)?;
    Ok(Zeroizing::new(plaintext))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    fn key() -> SecretKey {
        SecretKey::from_bytes([9u8; 32])
    }

    #[test]
    fn ida_y_vuelta_con_la_clave_correcta() {
        let sealed = seal(&key(), b"mensaje de prueba", b"ctx").unwrap();
        let plain = open(&key(), &sealed, b"ctx").unwrap();
        assert_eq!(&plain[..], b"mensaje de prueba");
        assert_eq!(
            sealed.len(),
            NONCE_LEN + b"mensaje de prueba".len() + TAG_LEN
        );
    }

    #[test]
    fn texto_vacio_tambien_funciona() {
        let sealed = seal(&key(), b"", b"").unwrap();
        assert!(open(&key(), &sealed, b"").unwrap().is_empty());
    }

    #[test]
    fn clave_incorrecta_falla() {
        let sealed = seal(&key(), b"secreto", b"").unwrap();
        let other = SecretKey::from_bytes([8u8; 32]);
        assert_eq!(
            open(&other, &sealed, b"").unwrap_err(),
            CryptoError::Authentication
        );
    }

    #[test]
    fn alterar_cualquier_byte_produce_error_de_autenticacion() {
        // Recorre TODOS los bytes: nonce, ciphertext y etiqueta.
        let sealed = seal(&key(), b"secreto importante", b"ctx").unwrap();
        for i in 0..sealed.len() {
            let mut tampered = sealed.clone();
            tampered[i] ^= 0x01;
            assert_eq!(
                open(&key(), &tampered, b"ctx").unwrap_err(),
                CryptoError::Authentication,
                "el byte {i} alterado no fue detectado"
            );
        }
    }

    #[test]
    fn alterar_el_nonce_produce_error() {
        let mut sealed = seal(&key(), b"secreto", b"").unwrap();
        sealed[0] ^= 0xFF;
        assert_eq!(
            open(&key(), &sealed, b"").unwrap_err(),
            CryptoError::Authentication
        );
    }

    #[test]
    fn aad_distinto_produce_error() {
        let sealed = seal(&key(), b"secreto", b"registro:1").unwrap();
        assert_eq!(
            open(&key(), &sealed, b"registro:2").unwrap_err(),
            CryptoError::Authentication
        );
    }

    #[test]
    fn datos_truncados_se_rechazan_sin_panico() {
        let sealed = seal(&key(), b"secreto", b"").unwrap();
        for len in 0..sealed.len() {
            assert!(open(&key(), &sealed[..len], b"").is_err(), "len {len}");
        }
    }

    #[test]
    fn datos_extendidos_se_rechazan() {
        let mut sealed = seal(&key(), b"secreto", b"").unwrap();
        sealed.push(0);
        assert!(open(&key(), &sealed, b"").is_err());
    }

    #[test]
    fn cada_cifrado_usa_un_nonce_nuevo() {
        let a = seal(&key(), b"igual", b"").unwrap();
        let b = seal(&key(), b"igual", b"").unwrap();
        assert_ne!(a[..NONCE_LEN], b[..NONCE_LEN], "nonce repetido");
        assert_ne!(a, b);

        let mut nonces = HashSet::new();
        for _ in 0..2000 {
            let s = seal(&key(), b"x", b"").unwrap();
            assert!(nonces.insert(s[..NONCE_LEN].to_vec()), "colisión de nonce");
        }
    }
}
