use zeroize::Zeroizing;

use crate::crypto::random::fill;

const UPPERCASE: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const LOWERCASE: &[u8] = b"abcdefghijklmnopqrstuvwxyz";
const DIGITS: &[u8] = b"0123456789";
const SYMBOLS: &[u8] = b"!@#$%^&*()-_=+[]{};:,.?";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum GeneratorError {
    InvalidLength,
    EmptyCharacterSet,
    Random,
}

impl std::fmt::Display for GeneratorError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let message = match self {
            Self::InvalidLength => "la longitud debe estar entre 8 y 256 caracteres",
            Self::EmptyCharacterSet => "selecciona al menos un tipo de carácter",
            Self::Random => "no se pudo obtener aleatoriedad segura del sistema",
        };
        f.write_str(message)
    }
}

fn random_index(length: usize) -> Result<usize, GeneratorError> {
    let length = u16::try_from(length).map_err(|_| GeneratorError::EmptyCharacterSet)?;
    let limit = (256 / length) * length;
    loop {
        let mut sample = [0];
        fill(&mut sample).map_err(|_| GeneratorError::Random)?;
        if u16::from(sample[0]) < limit {
            return Ok(usize::from(u16::from(sample[0]) % length));
        }
    }
}

fn random_character(charset: &[u8]) -> Result<u8, GeneratorError> {
    Ok(charset[random_index(charset.len())?])
}

pub(crate) fn generate(
    length: usize,
    uppercase: bool,
    lowercase: bool,
    digits: bool,
    symbols: bool,
    exclude_ambiguous: bool,
) -> Result<String, GeneratorError> {
    if !(8..=256).contains(&length) {
        return Err(GeneratorError::InvalidLength);
    }

    let mut groups = Vec::new();
    if uppercase {
        groups.push(UPPERCASE);
    }
    if lowercase {
        groups.push(LOWERCASE);
    }
    if digits {
        groups.push(DIGITS);
    }
    if symbols {
        groups.push(SYMBOLS);
    }
    if groups.is_empty() {
        return Err(GeneratorError::EmptyCharacterSet);
    }

    let mut available = Zeroizing::new(Vec::new());
    for group in &groups {
        for character in group.iter().copied() {
            if !exclude_ambiguous || !b"0O1Il|`'\"".contains(&character) {
                available.push(character);
            }
        }
    }
    if available.is_empty() {
        return Err(GeneratorError::EmptyCharacterSet);
    }

    let mut password = Zeroizing::new(Vec::with_capacity(length));
    for group in groups {
        let eligible: Vec<u8> = group
            .iter()
            .copied()
            .filter(|character| !exclude_ambiguous || !b"0O1Il|`'\"".contains(character))
            .collect();
        if eligible.is_empty() {
            return Err(GeneratorError::EmptyCharacterSet);
        }
        password.push(random_character(&eligible)?);
    }
    while password.len() < length {
        password.push(random_character(&available)?);
    }

    for index in (1..password.len()).rev() {
        let other = random_index(index + 1)?;
        password.swap(index, other);
    }

    String::from_utf8(std::mem::take(&mut *password)).map_err(|_| GeneratorError::Random)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exige_longitud_y_al_menos_un_grupo() {
        assert_eq!(
            generate(7, true, true, true, true, false),
            Err(GeneratorError::InvalidLength)
        );
        assert_eq!(
            generate(12, false, false, false, false, false),
            Err(GeneratorError::EmptyCharacterSet)
        );
    }

    #[test]
    fn genera_longitud_y_grupos_solicitados() {
        let password = generate(32, true, true, true, true, true).unwrap();
        assert_eq!(password.len(), 32);
        assert!(password.bytes().any(|byte| byte.is_ascii_uppercase()));
        assert!(password.bytes().any(|byte| byte.is_ascii_lowercase()));
        assert!(password.bytes().any(|byte| byte.is_ascii_digit()));
        assert!(password.bytes().any(|byte| SYMBOLS.contains(&byte)));
        assert!(!password.bytes().any(|byte| b"0O1Il|`'\"".contains(&byte)));
    }
}
