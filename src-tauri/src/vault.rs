//! Persistencia y ciclo de vida de una bóveda v1.
//!
//! SQLite contiene únicamente metadatos técnicos y el envoltorio cifrado de la DEK.
//! Los datos de credenciales, fechas y etiquetas se incorporarán cifrados en Fase 3.

use std::fs::{self, OpenOptions};
use std::io;
use std::path::{Path, PathBuf};

#[cfg(unix)]
use std::os::unix::fs::OpenOptionsExt;

use rusqlite::{Connection, OpenFlags, TransactionBehavior};
use zeroize::Zeroizing;

use crate::credentials::{self, Credential, CredentialError, CredentialInput, CredentialSummary};
use crate::crypto::{self, random::random_array, CryptoError, KdfParams, SecretKey, WrappedDek};

const APPLICATION_ID: i32 = 0x5052_5456;
const LEGACY_V1_SCHEMA_VERSION: i32 = 1;
const PREVIOUS_SCHEMA_VERSION: i32 = 2;
const SCHEMA_VERSION: i32 = 3;
const PASSWORD_MIN_CHARS: usize = 12;
const MAX_SQLITE_VALUE_BYTES: i32 = 2 * 1024 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum VaultError {
    PasswordTooShort,
    Authentication,
    AlreadyExists,
    AlreadyUnlocked,
    NotUnlocked,
    InvalidPath,
    InvalidFile,
    UnsupportedVersion,
    Database,
    Io,
    Cryptography,
    State,
    NotConfigured,
}

impl std::fmt::Display for VaultError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let message = match self {
            Self::PasswordTooShort => "la contraseña maestra debe tener al menos 12 caracteres",
            Self::Authentication => {
                "no se pudo autenticar: contraseña incorrecta o datos alterados"
            }
            Self::AlreadyExists => "ya existe un archivo en esa ubicación",
            Self::AlreadyUnlocked => "ya hay una bóveda desbloqueada",
            Self::NotUnlocked => "no hay ninguna bóveda desbloqueada",
            Self::InvalidPath => "la ruta debe apuntar a un archivo .vault",
            Self::InvalidFile => "el archivo no es una bóveda válida",
            Self::UnsupportedVersion => "la versión de la bóveda no está soportada",
            Self::Database => "no se pudo leer o guardar la bóveda",
            Self::Io => "no se pudo acceder al archivo de bóveda",
            Self::Cryptography => "falló una operación criptográfica",
            Self::State => "no se pudo acceder al estado de la bóveda",
            Self::NotConfigured => "la bóveda no tiene una clave de recuperación configurada",
        };
        f.write_str(message)
    }
}

impl std::error::Error for VaultError {}

impl From<rusqlite::Error> for VaultError {
    fn from(_: rusqlite::Error) -> Self {
        Self::Database
    }
}

fn map_crypto(error: CryptoError) -> VaultError {
    match error {
        CryptoError::Authentication => VaultError::Authentication,
        CryptoError::MalformedData | CryptoError::InvalidKdfParams => VaultError::InvalidFile,
        CryptoError::UnsupportedVersion => VaultError::UnsupportedVersion,
        CryptoError::EmptyPassword => VaultError::PasswordTooShort,
        CryptoError::Random | CryptoError::Kdf | CryptoError::Encryption => {
            VaultError::Cryptography
        }
    }
}

const RECOVERY_KEY_BYTES: usize = 32;
const RECOVERY_CODE_CHARS: usize = 52;

fn encode_recovery_code(bytes: &[u8]) -> String {
    const ALPHABET: &[u8; 32] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    let mut output = String::with_capacity(RECOVERY_CODE_CHARS);
    let mut buffer = 0u32;
    let mut bits = 0u32;
    for byte in bytes {
        buffer = (buffer << 8) | u32::from(*byte);
        bits += 8;
        while bits >= 5 {
            bits -= 5;
            output.push(ALPHABET[((buffer >> bits) & 31) as usize] as char);
        }
    }
    if bits > 0 {
        output.push(ALPHABET[((buffer << (5 - bits)) & 31) as usize] as char);
    }
    output
}

fn decode_recovery_code(code: &str) -> Result<[u8; RECOVERY_KEY_BYTES], VaultError> {
    if code.len() != RECOVERY_CODE_CHARS
        || !code
            .bytes()
            .all(|byte| byte.is_ascii_uppercase() || matches!(byte, b'2'..=b'7'))
    {
        return Err(VaultError::Authentication);
    }
    let mut bytes = [0u8; RECOVERY_KEY_BYTES];
    let mut output = 0usize;
    let mut buffer = 0u32;
    let mut bits = 0u32;
    for byte in code.bytes() {
        let value = if byte.is_ascii_uppercase() {
            u32::from(byte - b'A')
        } else {
            u32::from(byte - b'2' + 26)
        };
        buffer = (buffer << 5) | value;
        bits += 5;
        while bits >= 8 {
            bits -= 8;
            if output >= bytes.len() {
                return Err(VaultError::Authentication);
            }
            bytes[output] = ((buffer >> bits) & 0xff) as u8;
            output += 1;
        }
    }
    if output != bytes.len() {
        return Err(VaultError::Authentication);
    }
    if encode_recovery_code(&bytes) != code {
        return Err(VaultError::Authentication);
    }
    Ok(bytes)
}

fn validate_password(password: &str) -> Result<(), VaultError> {
    if password.chars().count() < PASSWORD_MIN_CHARS {
        Err(VaultError::PasswordTooShort)
    } else {
        Ok(())
    }
}

fn validate_path(path: &Path) -> Result<(), VaultError> {
    if path
        .extension()
        .and_then(|extension| extension.to_str())
        .is_some_and(|extension| extension.eq_ignore_ascii_case("vault"))
        && path.file_name().is_some()
    {
        Ok(())
    } else {
        Err(VaultError::InvalidPath)
    }
}

struct TemporaryFile(PathBuf);

impl TemporaryFile {
    fn create(parent: &Path) -> Result<Self, VaultError> {
        for _ in 0..8 {
            let random = random_array::<16>().map_err(map_crypto)?;
            let suffix: String = random.iter().map(|byte| format!("{byte:02x}")).collect();
            let path = parent.join(format!(".pretorian-{suffix}.tmp"));

            let mut options = OpenOptions::new();
            options.write(true).create_new(true);
            #[cfg(unix)]
            options.mode(0o600);

            match options.open(&path) {
                Ok(file) => {
                    drop(file);
                    return Ok(Self(path));
                }
                Err(error) if error.kind() == io::ErrorKind::AlreadyExists => continue,
                Err(_) => return Err(VaultError::Io),
            }
        }
        Err(VaultError::Io)
    }
}

impl Drop for TemporaryFile {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.0);
    }
}

fn parent_directory(path: &Path) -> Result<&Path, VaultError> {
    match path.parent() {
        Some(parent) if !parent.as_os_str().is_empty() => Ok(parent),
        Some(_) => Ok(Path::new(".")),
        None => Err(VaultError::InvalidPath),
    }
}

fn initialize_database(path: &Path, vault_id: &[u8; 16], wrapped: &[u8]) -> Result<(), VaultError> {
    let mut connection = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_WRITE)?;
    connection.set_limit(
        rusqlite::limits::Limit::SQLITE_LIMIT_LENGTH,
        MAX_SQLITE_VALUE_BYTES,
    )?;
    connection.execute_batch(
        "PRAGMA journal_mode = DELETE;
         PRAGMA synchronous = FULL;
         PRAGMA secure_delete = ON;
         PRAGMA trusted_schema = OFF;",
    )?;

    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    transaction.execute_batch(
        "CREATE TABLE vault_metadata (
             singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
             vault_id BLOB NOT NULL CHECK (length(vault_id) = 16),
             wrapped_dek BLOB NOT NULL
         ) STRICT;",
    )?;
    transaction.execute(
        "INSERT INTO vault_metadata (singleton, vault_id, wrapped_dek) VALUES (1, ?1, ?2)",
        (vault_id.as_slice(), wrapped),
    )?;
    create_credentials_table(&transaction)?;
    create_recovery_table(&transaction)?;
    transaction.pragma_update(None, "application_id", APPLICATION_ID)?;
    transaction.pragma_update(None, "user_version", SCHEMA_VERSION)?;
    transaction.commit()?;
    Ok(())
}

fn create_recovery_table(connection: &Connection) -> Result<(), VaultError> {
    connection.execute_batch(
        "CREATE TABLE recovery_metadata (
             singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
             wrapped_dek BLOB NOT NULL
         ) STRICT;
         INSERT INTO recovery_metadata (singleton, wrapped_dek) VALUES (1, X'');",
    )?;
    Ok(())
}

fn create_credentials_table(connection: &Connection) -> Result<(), VaultError> {
    connection.execute_batch(
        "CREATE TABLE credentials (
             id TEXT PRIMARY KEY CHECK (length(id) = 32),
             title BLOB NOT NULL,
             service BLOB NOT NULL,
             username BLOB NOT NULL,
             password BLOB NOT NULL,
             url BLOB NOT NULL,
             notes BLOB NOT NULL,
             category BLOB NOT NULL,
             tags BLOB NOT NULL,
             created_at BLOB NOT NULL,
             updated_at BLOB NOT NULL,
             favorite BLOB NOT NULL
         ) STRICT;",
    )?;
    Ok(())
}

fn open_database(path: &Path) -> Result<Connection, VaultError> {
    let connection = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY)?;
    connection.set_limit(
        rusqlite::limits::Limit::SQLITE_LIMIT_LENGTH,
        MAX_SQLITE_VALUE_BYTES,
    )?;
    connection.pragma_update(None, "trusted_schema", "OFF")?;
    validate_database(&connection)?;
    Ok(connection)
}

fn open_database_for_write(path: &Path) -> Result<Connection, VaultError> {
    let connection = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_WRITE)?;
    connection.set_limit(
        rusqlite::limits::Limit::SQLITE_LIMIT_LENGTH,
        MAX_SQLITE_VALUE_BYTES,
    )?;
    connection.execute_batch(
        "PRAGMA synchronous = FULL;
         PRAGMA secure_delete = ON;
         PRAGMA trusted_schema = OFF;",
    )?;
    validate_database(&connection)?;
    Ok(connection)
}

fn validate_database(connection: &Connection) -> Result<i32, VaultError> {
    let application_id: i32 =
        connection.query_row("PRAGMA application_id", [], |row| row.get(0))?;
    if application_id != APPLICATION_ID {
        return Err(VaultError::InvalidFile);
    }

    let version: i32 = connection.query_row("PRAGMA user_version", [], |row| row.get(0))?;
    if version != LEGACY_V1_SCHEMA_VERSION
        && version != PREVIOUS_SCHEMA_VERSION
        && version != SCHEMA_VERSION
    {
        return Err(VaultError::UnsupportedVersion);
    }

    let objects = {
        let mut statement = connection.prepare(
            "SELECT name FROM sqlite_schema WHERE name NOT GLOB 'sqlite_*' ORDER BY name",
        )?;
        let rows = statement.query_map([], |row| row.get::<_, String>(0))?;
        rows.collect::<Result<Vec<_>, _>>()?
    };
    let expected_objects = if version == LEGACY_V1_SCHEMA_VERSION {
        &["vault_metadata"][..]
    } else if version == PREVIOUS_SCHEMA_VERSION {
        &["credentials", "vault_metadata"][..]
    } else {
        &["credentials", "recovery_metadata", "vault_metadata"][..]
    };
    if objects.iter().map(String::as_str).collect::<Vec<_>>() != expected_objects {
        return Err(VaultError::InvalidFile);
    }

    if table_columns(connection, "vault_metadata")? != ["singleton", "vault_id", "wrapped_dek"] {
        return Err(VaultError::InvalidFile);
    }
    if version != LEGACY_V1_SCHEMA_VERSION
        && table_columns(connection, "credentials")?
            != [
                "id",
                "title",
                "service",
                "username",
                "password",
                "url",
                "notes",
                "category",
                "tags",
                "created_at",
                "updated_at",
                "favorite",
            ]
    {
        return Err(VaultError::InvalidFile);
    }
    if version == SCHEMA_VERSION
        && table_columns(connection, "recovery_metadata")? != ["singleton", "wrapped_dek"]
    {
        return Err(VaultError::InvalidFile);
    }

    let integrity: String = connection.query_row("PRAGMA quick_check(1)", [], |row| row.get(0))?;
    if integrity != "ok" {
        return Err(VaultError::InvalidFile);
    }
    Ok(version)
}

fn table_columns(connection: &Connection, table: &str) -> Result<Vec<String>, VaultError> {
    let mut statement = connection.prepare(&format!("PRAGMA table_xinfo({table})"))?;
    let rows = statement.query_map([], |row| row.get::<_, String>(1))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(VaultError::from)
}

fn migrate_v1_to_v2(path: &Path, vault_id: &[u8; 16], wrapped: &[u8]) -> Result<(), VaultError> {
    let mut connection = open_database_for_write(path)?;
    if validate_database(&connection)? != LEGACY_V1_SCHEMA_VERSION {
        return Ok(());
    }
    let (disk_id, disk_wrapped) = read_metadata(&connection)?;
    if &disk_id != vault_id || disk_wrapped != wrapped {
        return Err(VaultError::InvalidFile);
    }
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    create_credentials_table(&transaction)?;
    transaction.pragma_update(None, "user_version", PREVIOUS_SCHEMA_VERSION)?;
    transaction.commit()?;
    Ok(())
}

fn migrate_v2_to_v3(path: &Path, vault_id: &[u8; 16], wrapped: &[u8]) -> Result<(), VaultError> {
    let mut connection = open_database_for_write(path)?;
    if validate_database(&connection)? != PREVIOUS_SCHEMA_VERSION {
        return Ok(());
    }
    let (disk_id, disk_wrapped) = read_metadata(&connection)?;
    if &disk_id != vault_id || disk_wrapped != wrapped {
        return Err(VaultError::InvalidFile);
    }
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    create_recovery_table(&transaction)?;
    transaction.pragma_update(None, "user_version", SCHEMA_VERSION)?;
    transaction.commit()?;
    Ok(())
}

fn read_metadata(connection: &Connection) -> Result<([u8; 16], Vec<u8>), VaultError> {
    connection
        .query_row(
            "SELECT vault_id, wrapped_dek FROM vault_metadata WHERE singleton = 1",
            [],
            |row| {
                let id: Vec<u8> = row.get(0)?;
                let wrapped: Vec<u8> = row.get(1)?;
                Ok((id, wrapped))
            },
        )
        .map_err(VaultError::from)
        .and_then(|(id, wrapped)| {
            let vault_id = id.try_into().map_err(|_| VaultError::InvalidFile)?;
            Ok((vault_id, wrapped))
        })
}

fn read_recovery_metadata(connection: &Connection) -> Result<Vec<u8>, VaultError> {
    let wrapped: Vec<u8> = connection.query_row(
        "SELECT wrapped_dek FROM recovery_metadata WHERE singleton = 1",
        [],
        |row| row.get(0),
    )?;
    if wrapped.is_empty() {
        return Err(VaultError::NotConfigured);
    }
    Ok(wrapped)
}

fn update_recovery_metadata(
    connection: &mut Connection,
    new_wrapped: &[u8],
) -> Result<(), VaultError> {
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let changed = transaction.execute(
        "UPDATE recovery_metadata SET wrapped_dek = ?1 WHERE singleton = 1",
        [new_wrapped],
    )?;
    if changed != 1 {
        return Err(VaultError::InvalidFile);
    }
    transaction.commit()?;
    Ok(())
}

fn update_wrapped_dek(
    connection: &mut Connection,
    vault_id: &[u8; 16],
    old_wrapped: &[u8],
    new_wrapped: &[u8],
) -> Result<(), VaultError> {
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let (disk_id, disk_wrapped) = read_metadata(&transaction)?;
    if &disk_id != vault_id || disk_wrapped != old_wrapped {
        return Err(VaultError::InvalidFile);
    }
    let changed = transaction.execute(
        "UPDATE vault_metadata SET wrapped_dek = ?1 WHERE singleton = 1",
        [new_wrapped],
    )?;
    if changed != 1 {
        return Err(VaultError::InvalidFile);
    }
    transaction.commit()?;
    Ok(())
}

fn map_vault_database(error: VaultError) -> CredentialError {
    match error {
        VaultError::Cryptography => CredentialError::Cryptography,
        _ => CredentialError::Database,
    }
}

pub(crate) struct Vault {
    path: PathBuf,
    vault_id: [u8; 16],
    dek: SecretKey,
    wrapped: WrappedDek,
}

impl Vault {
    pub(crate) fn validate_file(path: &Path) -> Result<(), VaultError> {
        validate_path(path)?;
        let _connection = open_database(path)?;
        Ok(())
    }

    pub(crate) fn create(path: &Path, password: Zeroizing<String>) -> Result<Self, VaultError> {
        validate_path(path)?;
        validate_password(&password)?;

        let (dek, wrapped) =
            crypto::vault_key::create(password.as_bytes(), KdfParams::PROVISIONAL_DEFAULT)
                .map_err(map_crypto)?;
        let wrapped_bytes = wrapped.to_bytes();
        let vault_id = random_array::<16>().map_err(map_crypto)?;
        let temporary = TemporaryFile::create(parent_directory(path)?)?;
        initialize_database(&temporary.0, &vault_id, &wrapped_bytes)?;

        match fs::hard_link(&temporary.0, path) {
            Ok(()) => {}
            Err(error) if error.kind() == io::ErrorKind::AlreadyExists => {
                return Err(VaultError::AlreadyExists);
            }
            Err(_) => return Err(VaultError::Io),
        }

        Ok(Self {
            path: path.to_path_buf(),
            vault_id,
            dek,
            wrapped,
        })
    }

    pub(crate) fn unlock(path: &Path, password: Zeroizing<String>) -> Result<Self, VaultError> {
        validate_path(path)?;
        validate_password(&password)?;
        let connection = open_database(path)?;
        let version = validate_database(&connection)?;
        let (vault_id, bytes) = read_metadata(&connection)?;
        let wrapped = WrappedDek::from_bytes(&bytes).map_err(map_crypto)?;
        let dek = crypto::vault_key::unlock(password.as_bytes(), &wrapped).map_err(map_crypto)?;
        drop(connection);
        if version == LEGACY_V1_SCHEMA_VERSION {
            migrate_v1_to_v2(path, &vault_id, &bytes)?;
        }
        if validate_database(&open_database_for_write(path)?)? == PREVIOUS_SCHEMA_VERSION {
            migrate_v2_to_v3(path, &vault_id, &bytes)?;
        }

        Ok(Self {
            path: path.to_path_buf(),
            vault_id,
            dek,
            wrapped,
        })
    }

    pub(crate) fn change_password(
        &mut self,
        current_password: Zeroizing<String>,
        new_password: Zeroizing<String>,
    ) -> Result<(), VaultError> {
        validate_password(&current_password)?;
        validate_password(&new_password)?;

        drop(
            crypto::vault_key::unlock(current_password.as_bytes(), &self.wrapped)
                .map_err(map_crypto)?,
        );

        let replacement = crypto::vault_key::wrap(
            new_password.as_bytes(),
            &self.dek,
            KdfParams::PROVISIONAL_DEFAULT,
        )
        .map_err(map_crypto)?;
        let old_bytes = self.wrapped.to_bytes();
        let new_bytes = replacement.to_bytes();
        let mut connection = open_database_for_write(&self.path)?;
        update_wrapped_dek(&mut connection, &self.vault_id, &old_bytes, &new_bytes)?;
        self.wrapped = replacement;
        Ok(())
    }

    pub(crate) fn create_recovery_key(&mut self) -> Result<String, VaultError> {
        let key = random_array::<RECOVERY_KEY_BYTES>().map_err(map_crypto)?;
        let code = encode_recovery_code(&key);
        let wrapped = crypto::vault_key::wrap(&key, &self.dek, KdfParams::PROVISIONAL_DEFAULT)
            .map_err(map_crypto)?;
        let mut connection = open_database_for_write(&self.path)?;
        update_recovery_metadata(&mut connection, &wrapped.to_bytes())?;
        Ok(code)
    }

    pub(crate) fn recover(path: &Path, recovery_code: &str) -> Result<Self, VaultError> {
        validate_path(path)?;
        let key = decode_recovery_code(recovery_code)?;
        let connection = open_database(path)?;
        let version = validate_database(&connection)?;
        let (vault_id, master_wrapped) = read_metadata(&connection)?;
        if version == LEGACY_V1_SCHEMA_VERSION {
            drop(connection);
            migrate_v1_to_v2(path, &vault_id, &master_wrapped)?;
            migrate_v2_to_v3(path, &vault_id, &master_wrapped)?;
        } else if version == PREVIOUS_SCHEMA_VERSION {
            drop(connection);
            migrate_v2_to_v3(path, &vault_id, &master_wrapped)?;
        }
        let connection = open_database(path)?;
        let recovery_wrapped = read_recovery_metadata(&connection)?;
        let recovery_wrapped = WrappedDek::from_bytes(&recovery_wrapped).map_err(map_crypto)?;
        let dek = crypto::vault_key::unlock(&key, &recovery_wrapped).map_err(map_crypto)?;
        let master_wrapped = WrappedDek::from_bytes(&master_wrapped).map_err(map_crypto)?;
        Ok(Self {
            path: path.to_path_buf(),
            vault_id,
            dek,
            wrapped: master_wrapped,
        })
    }

    pub(crate) fn backup(&self, destination: &Path) -> Result<(), VaultError> {
        validate_path(destination)?;
        if destination.exists() {
            return Err(VaultError::AlreadyExists);
        }
        let parent = parent_directory(destination)?;
        let temporary = TemporaryFile::create(parent)?;
        fs::copy(&self.path, &temporary.0).map_err(|_| VaultError::Io)?;
        open_database(&temporary.0)?;
        fs::hard_link(&temporary.0, destination).map_err(|error| {
            if error.kind() == io::ErrorKind::AlreadyExists {
                VaultError::AlreadyExists
            } else {
                VaultError::Io
            }
        })?;
        Ok(())
    }

    pub(crate) fn restore(source: &Path, destination: &Path) -> Result<(), VaultError> {
        validate_path(source)?;
        validate_path(destination)?;
        if destination.exists() {
            return Err(VaultError::AlreadyExists);
        }
        open_database(source)?;
        let parent = parent_directory(destination)?;
        let temporary = TemporaryFile::create(parent)?;
        fs::copy(source, &temporary.0).map_err(|_| VaultError::Io)?;
        open_database(&temporary.0)?;
        fs::hard_link(&temporary.0, destination).map_err(|_| VaultError::Io)?;
        Ok(())
    }

    pub(crate) fn create_credential(
        &self,
        input: CredentialInput,
    ) -> Result<Credential, CredentialError> {
        let mut connection = open_database_for_write(&self.path).map_err(map_vault_database)?;
        credentials::create(&mut connection, &self.dek, &self.vault_id, input)
    }

    pub(crate) fn get_credential(&self, id: &str) -> Result<Credential, CredentialError> {
        let connection = open_database(&self.path).map_err(map_vault_database)?;
        credentials::get(&connection, &self.dek, &self.vault_id, id)
    }

    pub(crate) fn list_credentials(&self) -> Result<Vec<CredentialSummary>, CredentialError> {
        let connection = open_database(&self.path).map_err(map_vault_database)?;
        credentials::list(&connection, &self.dek, &self.vault_id)
    }

    pub(crate) fn update_credential(
        &self,
        id: &str,
        input: CredentialInput,
    ) -> Result<Credential, CredentialError> {
        let mut connection = open_database_for_write(&self.path).map_err(map_vault_database)?;
        credentials::update(&mut connection, &self.dek, &self.vault_id, id, input)
    }

    pub(crate) fn delete_credential(&self, id: &str) -> Result<(), CredentialError> {
        let mut connection = open_database_for_write(&self.path).map_err(map_vault_database)?;
        credentials::delete(&mut connection, id)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[cfg(unix)]
    use std::os::unix::fs::PermissionsExt;

    const PASSWORD: &str = "correcta caballo bateria";
    const NEW_PASSWORD: &str = "otra clave maestra segura";

    struct TestDirectory(PathBuf);

    impl TestDirectory {
        fn new() -> Self {
            let random = random_array::<16>().unwrap();
            let suffix: String = random.iter().map(|byte| format!("{byte:02x}")).collect();
            let path = std::env::temp_dir().join(format!("pretorian-test-{suffix}"));
            fs::create_dir(&path).unwrap();
            Self(path)
        }

        fn vault_path(&self) -> PathBuf {
            self.0.join("pretorian.vault")
        }
    }

    impl Drop for TestDirectory {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn error<T>(result: Result<T, VaultError>) -> VaultError {
        result.err().unwrap()
    }

    fn create_vault(path: &Path, password: &str) -> Result<Vault, VaultError> {
        Vault::create(path, Zeroizing::new(password.to_owned()))
    }

    fn unlock_vault(path: &Path, password: &str) -> Result<Vault, VaultError> {
        Vault::unlock(path, Zeroizing::new(password.to_owned()))
    }

    fn change_password(vault: &mut Vault, current: &str, new: &str) -> Result<(), VaultError> {
        vault.change_password(
            Zeroizing::new(current.to_owned()),
            Zeroizing::new(new.to_owned()),
        )
    }

    fn credential_error<T>(result: Result<T, CredentialError>) -> CredentialError {
        result.err().unwrap()
    }

    #[test]
    fn aplica_minimo_de_doce_caracteres_unicode_en_backend() {
        let directory = TestDirectory::new();
        let path = directory.vault_path();
        assert_eq!(
            error(create_vault(&path, "12345678901")),
            VaultError::PasswordTooShort
        );
        let mut vault = create_vault(&path, "abcdefghijk🔒").unwrap();
        assert_eq!(
            error(unlock_vault(&path, "12345678901")),
            VaultError::PasswordTooShort
        );
        assert_eq!(
            change_password(&mut vault, "abcdefghijk🔒", "corto"),
            Err(VaultError::PasswordTooShort)
        );
    }

    #[test]
    fn crea_y_desbloquea_una_boveda_sqlite() {
        let directory = TestDirectory::new();
        let path = directory.vault_path();
        let created = create_vault(&path, PASSWORD).unwrap();
        let original_id = created.vault_id;
        let original_dek = created.dek.expose().to_owned();
        drop(created);

        let unlocked = unlock_vault(&path, PASSWORD).unwrap();
        assert_eq!(unlocked.vault_id, original_id);
        assert_eq!(unlocked.dek.expose(), &original_dek);
    }

    #[test]
    fn el_archivo_no_contiene_la_contrasena_y_no_sobrescribe() {
        let directory = TestDirectory::new();
        let path = directory.vault_path();
        create_vault(&path, PASSWORD).unwrap();
        let bytes = fs::read(&path).unwrap();
        assert!(!bytes
            .windows(PASSWORD.len())
            .any(|window| window == PASSWORD.as_bytes()));
        #[cfg(unix)]
        assert_eq!(
            fs::metadata(&path).unwrap().permissions().mode() & 0o777,
            0o600
        );

        assert_eq!(
            error(create_vault(&path, NEW_PASSWORD)),
            VaultError::AlreadyExists
        );
        assert_eq!(fs::read(path).unwrap(), bytes);
    }

    #[test]
    fn rechaza_columnas_no_tecnicas_no_contempladas_por_el_esquema() {
        let directory = TestDirectory::new();
        let path = directory.vault_path();
        drop(create_vault(&path, PASSWORD).unwrap());
        let connection = Connection::open(&path).unwrap();
        connection
            .execute_batch("ALTER TABLE vault_metadata ADD COLUMN created_at TEXT;")
            .unwrap();
        assert_eq!(
            error(unlock_vault(&path, PASSWORD)),
            VaultError::InvalidFile
        );
    }

    #[test]
    fn contrasena_incorrecta_y_ciphertext_alterado_no_desbloquean() {
        let directory = TestDirectory::new();
        let path = directory.vault_path();
        drop(create_vault(&path, PASSWORD).unwrap());

        assert_eq!(
            error(unlock_vault(&path, NEW_PASSWORD)),
            VaultError::Authentication
        );

        let connection = Connection::open(&path).unwrap();
        let mut wrapped: Vec<u8> = connection
            .query_row(
                "SELECT wrapped_dek FROM vault_metadata WHERE singleton = 1",
                [],
                |row| row.get(0),
            )
            .unwrap();
        wrapped[40] ^= 1;
        connection
            .execute(
                "UPDATE vault_metadata SET wrapped_dek = ?1 WHERE singleton = 1",
                [wrapped],
            )
            .unwrap();
        assert_eq!(
            error(unlock_vault(&path, PASSWORD)),
            VaultError::Authentication
        );
    }

    #[test]
    fn truncado_y_version_no_soportada_devuelven_error_controlado() {
        let directory = TestDirectory::new();
        let path = directory.vault_path();
        drop(create_vault(&path, PASSWORD).unwrap());
        OpenOptions::new()
            .write(true)
            .open(&path)
            .unwrap()
            .set_len(64)
            .unwrap();
        assert!(unlock_vault(&path, PASSWORD).is_err());

        assert_eq!(
            error(create_vault(&path, PASSWORD)),
            VaultError::AlreadyExists
        );
        let future_path = directory.0.join("future.vault");
        drop(create_vault(&future_path, PASSWORD).unwrap());
        let connection = Connection::open(&future_path).unwrap();
        connection.pragma_update(None, "user_version", 99).unwrap();
        assert_eq!(
            error(unlock_vault(&future_path, PASSWORD)),
            VaultError::UnsupportedVersion
        );
    }

    #[test]
    fn cambio_de_contrasena_conserva_la_dek_y_rechaza_la_anterior() {
        let directory = TestDirectory::new();
        let path = directory.vault_path();
        let mut vault = create_vault(&path, PASSWORD).unwrap();
        let original_id = vault.vault_id;
        let original_dek = vault.dek.expose().to_owned();
        assert_eq!(
            change_password(&mut vault, NEW_PASSWORD, "tercera clave maestra"),
            Err(VaultError::Authentication)
        );
        change_password(&mut vault, PASSWORD, NEW_PASSWORD).unwrap();
        assert_eq!(vault.dek.expose(), &original_dek);
        drop(vault);

        assert_eq!(
            error(unlock_vault(&path, PASSWORD)),
            VaultError::Authentication
        );
        let unlocked = unlock_vault(&path, NEW_PASSWORD).unwrap();
        assert_eq!(unlocked.vault_id, original_id);
        assert_eq!(unlocked.dek.expose(), &original_dek);
    }

    #[test]
    fn fallo_sqlite_al_actualizar_no_cambia_el_envoltorio() {
        let directory = TestDirectory::new();
        let path = directory.vault_path();
        let mut vault = create_vault(&path, PASSWORD).unwrap();
        let connection = Connection::open(&path).unwrap();
        connection
            .execute_batch(
                "CREATE TRIGGER reject_wrapped_dek_update
                 BEFORE UPDATE ON vault_metadata
                 BEGIN
                     SELECT RAISE(ABORT, 'simulated write failure');
                 END;",
            )
            .unwrap();

        // Se prueba el helper porque la apertura normal rechaza objetos de esquema ajenos.
        let replacement = crypto::vault_key::wrap(
            NEW_PASSWORD.as_bytes(),
            &vault.dek,
            KdfParams::PROVISIONAL_DEFAULT,
        )
        .unwrap()
        .to_bytes();
        let old = vault.wrapped.to_bytes();
        let mut connection = Connection::open(&path).unwrap();
        assert!(update_wrapped_dek(&mut connection, &vault.vault_id, &old, &replacement).is_err());
        drop(connection);
        let connection = Connection::open(&path).unwrap();
        connection
            .execute_batch("DROP TRIGGER reject_wrapped_dek_update;")
            .unwrap();
        drop(connection);
        assert_eq!(
            unlock_vault(&path, PASSWORD).unwrap().dek.expose(),
            vault.dek.expose()
        );
        assert_eq!(
            change_password(&mut vault, PASSWORD, "cambio de clave exitoso"),
            Ok(())
        );
    }

    #[test]
    fn rechaza_ruta_no_vault() {
        let directory = TestDirectory::new();
        assert_eq!(
            error(create_vault(&directory.0.join("vault.db"), PASSWORD)),
            VaultError::InvalidPath
        );
        assert_eq!(validate_path(&directory.0.join("vault.VAULT")), Ok(()));
    }

    #[test]
    fn valida_la_estructura_de_un_archivo_antes_de_la_recuperacion() {
        let directory = TestDirectory::new();
        let path = directory.vault_path();
        drop(create_vault(&path, PASSWORD).expect("crear bóveda de prueba"));

        assert_eq!(Vault::validate_file(&path), Ok(()));

        let invalid_path = directory.0.join("not-a-vault.vault");
        fs::write(&invalid_path, b"not a Pretorian vault").expect("escribir archivo de prueba");
        assert_eq!(
            Vault::validate_file(&invalid_path),
            Err(VaultError::Database)
        );
    }

    fn credential_input(title: &str, password: &str) -> CredentialInput {
        CredentialInput {
            title: title.to_owned(),
            service: "servicio privado".to_owned(),
            username: "usuario privado".to_owned(),
            password: password.to_owned(),
            url: "https://privado.example".to_owned(),
            notes: "nota privada".to_owned(),
            category: Some("categoría privada".to_owned()),
            tags: vec!["etiqueta privada".to_owned()],
            favorite: true,
        }
    }

    #[test]
    fn crud_cifrado_sobrevive_al_bloqueo_y_reapertura() {
        let directory = TestDirectory::new();
        let path = directory.vault_path();
        let vault = create_vault(&path, PASSWORD).unwrap();
        let created = vault
            .create_credential(credential_input(
                "título ultrasecreto 83921",
                "password ultrasecreto 52914",
            ))
            .unwrap();
        let id = created.id.clone();
        assert_eq!(created.title, "título ultrasecreto 83921");
        assert!(created.favorite);
        assert_eq!(created.created_at, created.updated_at);

        let bytes = fs::read(&path).unwrap();
        for secret in [
            "título ultrasecreto 83921",
            "servicio privado",
            "usuario privado",
            "password ultrasecreto 52914",
            "https://privado.example",
            "nota privada",
            "categoría privada",
            "etiqueta privada",
        ] {
            assert!(
                !bytes
                    .windows(secret.len())
                    .any(|window| window == secret.as_bytes()),
                "el archivo contiene texto claro: {secret}"
            );
        }

        let fetched = vault.get_credential(&id).unwrap();
        assert_eq!(fetched.password, "password ultrasecreto 52914");
        let listed = vault.list_credentials().unwrap();
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].id, id);

        let updated = vault
            .update_credential(
                &id,
                credential_input("título actualizado", "password nueva"),
            )
            .unwrap();
        assert_eq!(updated.created_at, created.created_at);
        assert!(updated.updated_at >= created.updated_at);
        assert_eq!(
            vault.list_credentials().unwrap()[0].title,
            "título actualizado"
        );
        drop(vault);

        let reopened = unlock_vault(&path, PASSWORD).unwrap();
        let persisted = reopened.get_credential(&id).unwrap();
        assert_eq!(persisted.password, "password nueva");
        assert_eq!(persisted.tags, ["etiqueta privada"]);
        reopened.delete_credential(&id).unwrap();
        assert!(reopened.list_credentials().unwrap().is_empty());
        assert_eq!(
            credential_error(reopened.get_credential(&id)),
            CredentialError::NotFound
        );
    }

    #[test]
    fn ciphertext_no_se_puede_intercambiar_entre_campos_ni_registros() {
        let directory = TestDirectory::new();
        let path = directory.vault_path();
        let vault = create_vault(&path, PASSWORD).unwrap();
        let first = vault
            .create_credential(credential_input("primera cuenta", "secreto uno"))
            .unwrap();
        let second = vault
            .create_credential(credential_input("segunda cuenta", "secreto dos"))
            .unwrap();
        let connection = Connection::open(&path).unwrap();

        let title: Vec<u8> = connection
            .query_row(
                "SELECT title FROM credentials WHERE id = ?1",
                [&first.id],
                |row| row.get(0),
            )
            .unwrap();
        let first_password: Vec<u8> = connection
            .query_row(
                "SELECT password FROM credentials WHERE id = ?1",
                [&first.id],
                |row| row.get(0),
            )
            .unwrap();
        connection
            .execute(
                "UPDATE credentials SET password = ?1 WHERE id = ?2",
                (&title, &first.id),
            )
            .unwrap();
        assert_eq!(
            credential_error(vault.get_credential(&first.id)),
            CredentialError::Authentication
        );

        let connection = Connection::open(&path).unwrap();
        let other_title: Vec<u8> = connection
            .query_row(
                "SELECT title FROM credentials WHERE id = ?1",
                [&second.id],
                |row| row.get(0),
            )
            .unwrap();
        connection
            .execute(
                "UPDATE credentials SET password = ?1 WHERE id = ?2",
                (&first_password, &first.id),
            )
            .unwrap();
        connection
            .execute(
                "UPDATE credentials SET title = ?1 WHERE id = ?2",
                (&other_title, &first.id),
            )
            .unwrap();
        assert_eq!(
            credential_error(vault.get_credential(&first.id)),
            CredentialError::Authentication
        );
    }

    #[test]
    fn rechaza_blobs_manipulados_mayores_al_limite_sqlite() {
        let directory = TestDirectory::new();
        let path = directory.vault_path();
        let vault = create_vault(&path, PASSWORD).unwrap();
        let credential = vault
            .create_credential(credential_input("cuenta", "secreto"))
            .unwrap();
        let connection = Connection::open(&path).unwrap();
        connection
            .execute(
                "UPDATE credentials SET title = zeroblob(?1) WHERE id = ?2",
                (MAX_SQLITE_VALUE_BYTES + 1, &credential.id),
            )
            .unwrap();
        assert_eq!(
            credential_error(vault.get_credential(&credential.id)),
            CredentialError::Database
        );
    }

    #[test]
    fn una_falla_de_sqlite_no_deja_creacion_o_edicion_parcial() {
        let directory = TestDirectory::new();
        let path = directory.vault_path();
        let vault = create_vault(&path, PASSWORD).unwrap();
        let existing = vault
            .create_credential(credential_input("título existente", "secreto anterior"))
            .unwrap();
        let connection = Connection::open(&path).unwrap();
        connection
            .execute_batch(
                "CREATE TRIGGER reject_credential_insert
                 BEFORE INSERT ON credentials
                 BEGIN
                     SELECT RAISE(ABORT, 'simulated write failure');
                 END;
                 CREATE TRIGGER reject_credential_update
                 BEFORE UPDATE ON credentials
                 BEGIN
                     SELECT RAISE(ABORT, 'simulated write failure');
                 END;",
            )
            .unwrap();

        let mut connection = Connection::open(&path).unwrap();
        assert_eq!(
            credential_error(credentials::create(
                &mut connection,
                &vault.dek,
                &vault.vault_id,
                credential_input("no debe guardarse", "secreto")
            )),
            CredentialError::Database
        );
        assert_eq!(
            credential_error(credentials::update(
                &mut connection,
                &vault.dek,
                &vault.vault_id,
                &existing.id,
                credential_input("título parcial", "secreto parcial")
            )),
            CredentialError::Database
        );
        drop(connection);
        let connection = Connection::open(&path).unwrap();
        let count: i64 = connection
            .query_row("SELECT count(*) FROM credentials", [], |row| row.get(0))
            .unwrap();
        assert_eq!(count, 1);
        drop(connection);
        let connection = Connection::open(&path).unwrap();
        connection
            .execute_batch(
                "DROP TRIGGER reject_credential_insert;
                 DROP TRIGGER reject_credential_update;",
            )
            .unwrap();
        drop(connection);
        let unchanged = vault.get_credential(&existing.id).unwrap();
        assert_eq!(unchanged.title, "título existente");
        assert_eq!(unchanged.password, "secreto anterior");
    }

    #[test]
    fn codigo_recuperacion_rechaza_padding_no_canonico() {
        let bytes = [0x5a; RECOVERY_KEY_BYTES];
        let canonical = encode_recovery_code(&bytes);
        assert_eq!(decode_recovery_code(&canonical).unwrap(), bytes);

        let mut padded = canonical.clone();
        let last = padded.pop().unwrap();
        let replacement = if last == 'A' { 'B' } else { 'A' };
        padded.push(replacement);
        assert_eq!(
            error(decode_recovery_code(&padded)),
            VaultError::Authentication
        );
    }

    #[test]
    fn recovery_independiente_recupera_la_dek_y_rechaza_clave_incorrecta() {
        let directory = TestDirectory::new();
        let path = directory.vault_path();
        let mut vault = create_vault(&path, PASSWORD).unwrap();
        let code = vault.create_recovery_key().unwrap();
        assert_eq!(code.len(), RECOVERY_CODE_CHARS);

        let mut wrong = code.clone();
        let replacement = if wrong.starts_with('A') { 'B' } else { 'A' };
        wrong.replace_range(0..1, &replacement.to_string());
        assert_eq!(
            error(Vault::recover(&path, &wrong)),
            VaultError::Authentication
        );

        let recovered = Vault::recover(&path, &code).unwrap();
        assert_eq!(recovered.vault_id, vault.vault_id);
        assert_eq!(recovered.dek.expose(), vault.dek.expose());
    }

    #[test]
    fn backup_y_restauracion_conservan_credenciales_cifradas() {
        let directory = TestDirectory::new();
        let source = directory.vault_path();
        let backup = directory.0.join("backup.vault");
        let restored = directory.0.join("restored.vault");
        let vault = create_vault(&source, PASSWORD).unwrap();
        let input = CredentialInput {
            title: "Correo".to_owned(),
            service: "mail.example".to_owned(),
            username: "usuario@example.test".to_owned(),
            password: "secreto-backup".to_owned(),
            url: "https://mail.example".to_owned(),
            notes: "nota privada".to_owned(),
            category: Some("personal".to_owned()),
            tags: vec!["correo".to_owned()],
            favorite: true,
        };
        let created = vault.create_credential(input).unwrap();
        vault.backup(&backup).unwrap();

        Vault::restore(&backup, &restored).unwrap();
        let reopened = unlock_vault(&restored, PASSWORD).unwrap();
        let fetched = reopened.get_credential(&created.id).unwrap();
        assert_eq!(fetched.password, "secreto-backup");
    }

    #[test]
    fn migra_v1_solo_despues_de_autenticar_y_conserva_el_envoltorio() {
        let directory = TestDirectory::new();
        let path = directory.vault_path();
        let vault = create_vault(&path, PASSWORD).unwrap();
        let original_id = vault.vault_id;
        let original_wrapped = vault.wrapped.to_bytes();
        drop(vault);

        let connection = Connection::open(&path).unwrap();
        connection
            .execute_batch(
                "DROP TABLE credentials; DROP TABLE recovery_metadata; PRAGMA user_version = 1;",
            )
            .unwrap();
        drop(connection);

        assert_eq!(
            error(unlock_vault(&path, NEW_PASSWORD)),
            VaultError::Authentication
        );
        let connection = Connection::open(&path).unwrap();
        let version: i32 = connection
            .query_row("PRAGMA user_version", [], |row| row.get(0))
            .unwrap();
        assert_eq!(version, LEGACY_V1_SCHEMA_VERSION);
        drop(connection);

        let unlocked = unlock_vault(&path, PASSWORD).unwrap();
        assert_eq!(unlocked.vault_id, original_id);
        assert_eq!(unlocked.wrapped.to_bytes(), original_wrapped);
        let connection = Connection::open(&path).unwrap();
        let version: i32 = connection
            .query_row("PRAGMA user_version", [], |row| row.get(0))
            .unwrap();
        assert_eq!(version, SCHEMA_VERSION);
        assert_eq!(unlocked.list_credentials().unwrap().len(), 0);
    }
}
