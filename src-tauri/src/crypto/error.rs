//! Errores del módulo criptográfico.
//!
//! Regla de diseño: los mensajes son fijos y NUNCA incluyen contraseñas, claves
//! ni texto plano (spec §4.2). Además, "contraseña incorrecta" y "datos
//! manipulados" producen el MISMO error (`Authentication`): distinguirlos le
//! daría información extra a un atacante y, criptográficamente, ni siquiera
//! son distinguibles (la etiqueta de autenticación simplemente no coincide).

use std::fmt;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CryptoError {
    /// Parámetros de Argon2id fuera de los límites permitidos.
    InvalidKdfParams,
    /// La contraseña maestra está vacía.
    EmptyPassword,
    /// El generador aleatorio del sistema operativo falló.
    Random,
    /// Fallo interno al derivar la clave.
    Kdf,
    /// Fallo interno al cifrar.
    Encryption,
    /// La autenticación falló: contraseña incorrecta o datos alterados.
    Authentication,
    /// Los bytes no tienen el formato esperado (truncados, magia incorrecta…).
    MalformedData,
    /// Versión de formato o algoritmo no soportado.
    UnsupportedVersion,
}

impl fmt::Display for CryptoError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let msg = match self {
            Self::InvalidKdfParams => "parámetros de derivación de clave no válidos",
            Self::EmptyPassword => "la contraseña maestra no puede estar vacía",
            Self::Random => "no se pudo obtener aleatoriedad segura del sistema",
            Self::Kdf => "error al derivar la clave",
            Self::Encryption => "error al cifrar",
            Self::Authentication => {
                "no se pudo autenticar: contraseña incorrecta o datos alterados"
            }
            Self::MalformedData => "datos con formato no válido",
            Self::UnsupportedVersion => "versión de formato no soportada",
        };
        f.write_str(msg)
    }
}

impl std::error::Error for CryptoError {}

pub type Result<T> = std::result::Result<T, CryptoError>;
