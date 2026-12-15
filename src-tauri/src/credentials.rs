//! Modelo y persistencia de credenciales cifradas.

use rusqlite::{Connection, TransactionBehavior};
use serde::{Deserialize, Serialize};
use zeroize::{Zeroize, ZeroizeOnDrop};

use crate::crypto::{random::random_array, seal::seal, CryptoError, SecretKey};

const ID_LEN: usize = 16;
const MAX_TEXT_BYTES: usize = 64 * 1024;
const MAX_NOTES_BYTES: usize = 1024 * 1024;
const MAX_TAGS: usize = 100;
const MAX_TAG_BYTES: usize = 256;
const AAD_DOMAIN: &[u8] = b"Pretorian\0credential-field\0v1\0";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum CredentialError {
    InvalidId,
    InvalidInput,
    NotFound,
    Database,
    Cryptography,
    Authentication,
    InvalidData,
    Clock,
}

impl std::fmt::Display for CredentialError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let message = match self {
            Self::InvalidId => "el identificador de credencial no es válido",
            Self::InvalidInput => "los datos de la credencial no son válidos",
            Self::NotFound => "no se encontró la credencial",
            Self::Database => "no se pudo leer o guardar la credencial",
            Self::Cryptography => "falló una operación criptográfica",
            Self::Authentication => "no se pudo autenticar la credencial",
            Self::InvalidData => "los datos cifrados de la credencial no son válidos",
            Self::Clock => "no se pudo obtener la hora del sistema",
        };
        f.write_str(message)
    }
}

impl std::error::Error for CredentialError {}

impl From<rusqlite::Error> for CredentialError {
    fn from(_: rusqlite::Error) -> Self {
        Self::Database
    }
}

fn map_crypto(error: CryptoError) -> CredentialError {
    match error {
        CryptoError::Authentication => CredentialError::Authentication,
        _ => CredentialError::Cryptography,
    }
}

#[derive(Serialize, Deserialize, Zeroize, ZeroizeOnDrop)]
pub(crate) struct CredentialInput {
    pub title: String,
    pub service: String,
    pub username: String,
    pub password: String,
    pub url: String,
    pub notes: String,
    pub category: Option<String>,
    pub tags: Vec<String>,
    pub favorite: bool,
}

#[derive(Serialize, Deserialize, Zeroize, ZeroizeOnDrop)]
pub(crate) struct Credential {
    pub id: String,
    pub title: String,
    pub service: String,
    pub username: String,
    pub password: String,
    pub url: String,
    pub notes: String,
    pub category: Option<String>,
    pub tags: Vec<String>,
    pub created_at: u64,
    pub updated_at: u64,
    pub favorite: bool,
}

#[derive(Serialize, Deserialize, Zeroize, ZeroizeOnDrop)]
pub(crate) struct CredentialSummary {
    pub id: String,
    pub title: String,
    pub service: String,
    pub username: String,
    pub category: Option<String>,
    pub tags: Vec<String>,
    pub updated_at: u64,
    pub favorite: bool,
}

impl Credential {
    pub(crate) fn into_summary(self) -> CredentialSummary {
        CredentialSummary {
            id: self.id.clone(),
            title: self.title.clone(),
            service: self.service.clone(),
            username: self.username.clone(),
            category: self.category.clone(),
            tags: self.tags.clone(),
            updated_at: self.updated_at,
            favorite: self.favorite,
        }
    }
}

#[derive(Clone, Copy)]
#[repr(u8)]
enum Field {
    Title = 1,
    Service,
    Username,
    Password,
    Url,
    Notes,
    Category,
    Tags,
    CreatedAt,
    UpdatedAt,
    Favorite,
}

struct SealedFields {
    title: Vec<u8>,
    service: Vec<u8>,
    username: Vec<u8>,
    password: Vec<u8>,
    url: Vec<u8>,
    notes: Vec<u8>,
    category: Vec<u8>,
    tags: Vec<u8>,
    created_at: Vec<u8>,
    updated_at: Vec<u8>,
    favorite: Vec<u8>,
}

struct SealedSummaryFields {
    title: Vec<u8>,
    service: Vec<u8>,
    username: Vec<u8>,
    category: Vec<u8>,
    tags: Vec<u8>,
    updated_at: Vec<u8>,
    favorite: Vec<u8>,
}

fn now_millis() -> Result<u64, CredentialError> {
    let duration = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(|_| CredentialError::Clock)?;
    u64::try_from(duration.as_millis()).map_err(|_| CredentialError::Clock)
}

fn random_id() -> Result<[u8; ID_LEN], CredentialError> {
    random_array::<ID_LEN>().map_err(map_crypto)
}

fn encode_id(id: &[u8; ID_LEN]) -> String {
    id.iter().map(|byte| format!("{byte:02x}")).collect()
}

fn decode_id(id: &str) -> Result<[u8; ID_LEN], CredentialError> {
    if id.len() != ID_LEN * 2 || !id.is_ascii() {
        return Err(CredentialError::InvalidId);
    }
    let mut bytes = [0; ID_LEN];
    for (index, byte) in bytes.iter_mut().enumerate() {
        let offset = index * 2;
        *byte = u8::from_str_radix(&id[offset..offset + 2], 16)
            .map_err(|_| CredentialError::InvalidId)?;
    }
    if encode_id(&bytes) != id {
        return Err(CredentialError::InvalidId);
    }
    Ok(bytes)
}

fn associated_data(vault_id: &[u8; ID_LEN], record_id: &[u8; ID_LEN], field: Field) -> Vec<u8> {
    let mut aad = Vec::with_capacity(AAD_DOMAIN.len() + ID_LEN * 2 + 1);
    aad.extend_from_slice(AAD_DOMAIN);
    aad.extend_from_slice(vault_id);
    aad.extend_from_slice(record_id);
    aad.push(field as u8);
    aad
}

fn seal_field(
    dek: &SecretKey,
    vault_id: &[u8; ID_LEN],
    record_id: &[u8; ID_LEN],
    field: Field,
    plaintext: &[u8],
) -> Result<Vec<u8>, CredentialError> {
    seal(dek, plaintext, &associated_data(vault_id, record_id, field)).map_err(map_crypto)
}

fn open_field(
    dek: &SecretKey,
    vault_id: &[u8; ID_LEN],
    record_id: &[u8; ID_LEN],
    field: Field,
    ciphertext: &[u8],
) -> Result<zeroize::Zeroizing<Vec<u8>>, CredentialError> {
    crate::crypto::seal::open(
        dek,
        ciphertext,
        &associated_data(vault_id, record_id, field),
    )
    .map_err(map_crypto)
}

fn string_bytes(value: &str) -> Result<zeroize::Zeroizing<Vec<u8>>, CredentialError> {
    serde_json::to_vec(value)
        .map(zeroize::Zeroizing::new)
        .map_err(|_| CredentialError::InvalidData)
}

fn optional_string_bytes(
    value: &Option<String>,
) -> Result<zeroize::Zeroizing<Vec<u8>>, CredentialError> {
    serde_json::to_vec(value)
        .map(zeroize::Zeroizing::new)
        .map_err(|_| CredentialError::InvalidData)
}

fn decode_string(bytes: &[u8]) -> Result<String, CredentialError> {
    serde_json::from_slice(bytes).map_err(|_| CredentialError::InvalidData)
}

fn validate_input(input: &CredentialInput) -> Result<(), CredentialError> {
    let text_fields = [
        &input.title,
        &input.service,
        &input.username,
        &input.password,
        &input.url,
    ];
    if input.title.trim().is_empty()
        || text_fields.iter().any(|field| field.len() > MAX_TEXT_BYTES)
        || input.notes.len() > MAX_NOTES_BYTES
        || input
            .category
            .as_ref()
            .is_some_and(|category| category.len() > MAX_TEXT_BYTES)
        || input.tags.len() > MAX_TAGS
        || input
            .tags
            .iter()
            .any(|tag| tag.trim().is_empty() || tag.len() > MAX_TAG_BYTES)
    {
        return Err(CredentialError::InvalidInput);
    }
    Ok(())
}

fn seal_input(
    dek: &SecretKey,
    vault_id: &[u8; ID_LEN],
    record_id: &[u8; ID_LEN],
    input: &CredentialInput,
    created_at: u64,
    updated_at: u64,
) -> Result<SealedFields, CredentialError> {
    validate_input(input)?;
    let tags = zeroize::Zeroizing::new(
        serde_json::to_vec(&input.tags).map_err(|_| CredentialError::InvalidData)?,
    );

    Ok(SealedFields {
        title: seal_field(
            dek,
            vault_id,
            record_id,
            Field::Title,
            &string_bytes(&input.title)?,
        )?,
        service: seal_field(
            dek,
            vault_id,
            record_id,
            Field::Service,
            &string_bytes(&input.service)?,
        )?,
        username: seal_field(
            dek,
            vault_id,
            record_id,
            Field::Username,
            &string_bytes(&input.username)?,
        )?,
        password: seal_field(
            dek,
            vault_id,
            record_id,
            Field::Password,
            &string_bytes(&input.password)?,
        )?,
        url: seal_field(
            dek,
            vault_id,
            record_id,
            Field::Url,
            &string_bytes(&input.url)?,
        )?,
        notes: seal_field(
            dek,
            vault_id,
            record_id,
            Field::Notes,
            &string_bytes(&input.notes)?,
        )?,
        category: seal_field(
            dek,
            vault_id,
            record_id,
            Field::Category,
            &optional_string_bytes(&input.category)?,
        )?,
        tags: seal_field(dek, vault_id, record_id, Field::Tags, &tags)?,
        created_at: seal_field(
            dek,
            vault_id,
            record_id,
            Field::CreatedAt,
            &created_at.to_le_bytes(),
        )?,
        updated_at: seal_field(
            dek,
            vault_id,
            record_id,
            Field::UpdatedAt,
            &updated_at.to_le_bytes(),
        )?,
        favorite: seal_field(
            dek,
            vault_id,
            record_id,
            Field::Favorite,
            &[u8::from(input.favorite)],
        )?,
    })
}

fn decrypt_record(
    dek: &SecretKey,
    vault_id: &[u8; ID_LEN],
    id: String,
    fields: SealedFields,
) -> Result<Credential, CredentialError> {
    let record_id = decode_id(&id)?;
    let title = open_field(dek, vault_id, &record_id, Field::Title, &fields.title)?;
    let service = open_field(dek, vault_id, &record_id, Field::Service, &fields.service)?;
    let username = open_field(dek, vault_id, &record_id, Field::Username, &fields.username)?;
    let password = open_field(dek, vault_id, &record_id, Field::Password, &fields.password)?;
    let url = open_field(dek, vault_id, &record_id, Field::Url, &fields.url)?;
    let notes = open_field(dek, vault_id, &record_id, Field::Notes, &fields.notes)?;
    let category = open_field(dek, vault_id, &record_id, Field::Category, &fields.category)?;
    let tags = open_field(dek, vault_id, &record_id, Field::Tags, &fields.tags)?;
    let created_at = open_field(
        dek,
        vault_id,
        &record_id,
        Field::CreatedAt,
        &fields.created_at,
    )?;
    let updated_at = open_field(
        dek,
        vault_id,
        &record_id,
        Field::UpdatedAt,
        &fields.updated_at,
    )?;
    let favorite = open_field(dek, vault_id, &record_id, Field::Favorite, &fields.favorite)?;

    let created_at = u64::from_le_bytes(
        created_at
            .as_slice()
            .try_into()
            .map_err(|_| CredentialError::InvalidData)?,
    );
    let updated_at = u64::from_le_bytes(
        updated_at
            .as_slice()
            .try_into()
            .map_err(|_| CredentialError::InvalidData)?,
    );
    let favorite = match favorite.as_slice() {
        [0] => false,
        [1] => true,
        _ => return Err(CredentialError::InvalidData),
    };

    Ok(Credential {
        id,
        title: decode_string(&title)?,
        service: decode_string(&service)?,
        username: decode_string(&username)?,
        password: decode_string(&password)?,
        url: decode_string(&url)?,
        notes: decode_string(&notes)?,
        category: serde_json::from_slice(&category).map_err(|_| CredentialError::InvalidData)?,
        tags: serde_json::from_slice(&tags).map_err(|_| CredentialError::InvalidData)?,
        created_at,
        updated_at,
        favorite,
    })
}

fn decrypt_summary(
    dek: &SecretKey,
    vault_id: &[u8; ID_LEN],
    id: String,
    fields: SealedSummaryFields,
) -> Result<CredentialSummary, CredentialError> {
    let record_id = decode_id(&id)?;
    let title = open_field(dek, vault_id, &record_id, Field::Title, &fields.title)?;
    let service = open_field(dek, vault_id, &record_id, Field::Service, &fields.service)?;
    let username = open_field(dek, vault_id, &record_id, Field::Username, &fields.username)?;
    let category = open_field(dek, vault_id, &record_id, Field::Category, &fields.category)?;
    let tags = open_field(dek, vault_id, &record_id, Field::Tags, &fields.tags)?;
    let updated_at = open_field(
        dek,
        vault_id,
        &record_id,
        Field::UpdatedAt,
        &fields.updated_at,
    )?;
    let favorite = open_field(dek, vault_id, &record_id, Field::Favorite, &fields.favorite)?;
    let updated_at = u64::from_le_bytes(
        updated_at
            .as_slice()
            .try_into()
            .map_err(|_| CredentialError::InvalidData)?,
    );
    let favorite = match favorite.as_slice() {
        [0] => false,
        [1] => true,
        _ => return Err(CredentialError::InvalidData),
    };

    Ok(CredentialSummary {
        id,
        title: decode_string(&title)?,
        service: decode_string(&service)?,
        username: decode_string(&username)?,
        category: serde_json::from_slice(&category).map_err(|_| CredentialError::InvalidData)?,
        tags: serde_json::from_slice(&tags).map_err(|_| CredentialError::InvalidData)?,
        updated_at,
        favorite,
    })
}

fn insert_fields(
    connection: &Connection,
    id: &str,
    fields: &SealedFields,
) -> Result<(), CredentialError> {
    let changed = connection.execute(
        "INSERT INTO credentials
         (id, title, service, username, password, url, notes, category, tags,
          created_at, updated_at, favorite)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
        (
            id,
            &fields.title,
            &fields.service,
            &fields.username,
            &fields.password,
            &fields.url,
            &fields.notes,
            &fields.category,
            &fields.tags,
            &fields.created_at,
            &fields.updated_at,
            &fields.favorite,
        ),
    )?;
    if changed != 1 {
        return Err(CredentialError::Database);
    }
    Ok(())
}

fn read_fields(connection: &Connection, id: &str) -> Result<SealedFields, CredentialError> {
    connection
        .query_row(
            "SELECT title, service, username, password, url, notes, category, tags,
                    created_at, updated_at, favorite
             FROM credentials WHERE id = ?1",
            [id],
            |row| {
                Ok(SealedFields {
                    title: row.get(0)?,
                    service: row.get(1)?,
                    username: row.get(2)?,
                    password: row.get(3)?,
                    url: row.get(4)?,
                    notes: row.get(5)?,
                    category: row.get(6)?,
                    tags: row.get(7)?,
                    created_at: row.get(8)?,
                    updated_at: row.get(9)?,
                    favorite: row.get(10)?,
                })
            },
        )
        .map_err(|error| match error {
            rusqlite::Error::QueryReturnedNoRows => CredentialError::NotFound,
            _ => CredentialError::Database,
        })
}

pub(crate) fn create(
    connection: &mut Connection,
    dek: &SecretKey,
    vault_id: &[u8; ID_LEN],
    input: CredentialInput,
) -> Result<Credential, CredentialError> {
    validate_input(&input)?;
    let created_at = now_millis()?;
    for _ in 0..8 {
        let record_id = random_id()?;
        let id = encode_id(&record_id);
        let fields = seal_input(dek, vault_id, &record_id, &input, created_at, created_at)?;
        let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
        match insert_fields(&transaction, &id, &fields) {
            Ok(()) => {
                transaction.commit()?;
                return decrypt_record(dek, vault_id, id, fields);
            }
            Err(CredentialError::Database) => {
                let exists: bool = transaction.query_row(
                    "SELECT EXISTS(SELECT 1 FROM credentials WHERE id = ?1)",
                    [&id],
                    |row| row.get(0),
                )?;
                if exists {
                    continue;
                }
                return Err(CredentialError::Database);
            }
            Err(error) => return Err(error),
        }
    }
    Err(CredentialError::Database)
}

pub(crate) fn get(
    connection: &Connection,
    dek: &SecretKey,
    vault_id: &[u8; ID_LEN],
    id: &str,
) -> Result<Credential, CredentialError> {
    decode_id(id)?;
    decrypt_record(dek, vault_id, id.to_owned(), read_fields(connection, id)?)
}

pub(crate) fn list(
    connection: &Connection,
    dek: &SecretKey,
    vault_id: &[u8; ID_LEN],
) -> Result<Vec<CredentialSummary>, CredentialError> {
    let mut statement = connection.prepare(
        "SELECT id, title, service, username, category, tags, updated_at, favorite
         FROM credentials ORDER BY id",
    )?;
    let rows = statement.query_map([], |row| {
        Ok((
            row.get::<_, String>(0)?,
            SealedSummaryFields {
                title: row.get(1)?,
                service: row.get(2)?,
                username: row.get(3)?,
                category: row.get(4)?,
                tags: row.get(5)?,
                updated_at: row.get(6)?,
                favorite: row.get(7)?,
            },
        ))
    })?;

    let mut credentials = Vec::new();
    for row in rows {
        let (id, fields) = row?;
        credentials.push(decrypt_summary(dek, vault_id, id, fields)?);
    }
    Ok(credentials)
}

pub(crate) fn update(
    connection: &mut Connection,
    dek: &SecretKey,
    vault_id: &[u8; ID_LEN],
    id: &str,
    input: CredentialInput,
) -> Result<Credential, CredentialError> {
    validate_input(&input)?;
    let record_id = decode_id(id)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let old = decrypt_record(dek, vault_id, id.to_owned(), read_fields(&transaction, id)?)?;
    let updated_at = now_millis()?;
    let fields = seal_input(
        dek,
        vault_id,
        &record_id,
        &input,
        old.created_at,
        updated_at,
    )?;
    let changed = transaction.execute(
        "UPDATE credentials
         SET title = ?1, service = ?2, username = ?3, password = ?4, url = ?5,
             notes = ?6, category = ?7, tags = ?8, created_at = ?9, updated_at = ?10,
             favorite = ?11
         WHERE id = ?12",
        (
            &fields.title,
            &fields.service,
            &fields.username,
            &fields.password,
            &fields.url,
            &fields.notes,
            &fields.category,
            &fields.tags,
            &fields.created_at,
            &fields.updated_at,
            &fields.favorite,
            id,
        ),
    )?;
    if changed != 1 {
        return Err(CredentialError::NotFound);
    }
    transaction.commit()?;
    decrypt_record(dek, vault_id, id.to_owned(), fields)
}

pub(crate) fn delete(connection: &mut Connection, id: &str) -> Result<(), CredentialError> {
    decode_id(id)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let changed = transaction.execute("DELETE FROM credentials WHERE id = ?1", [id])?;
    if changed != 1 {
        return Err(CredentialError::NotFound);
    }
    transaction.commit()?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::crypto::secret::SecretKey;

    fn input() -> CredentialInput {
        CredentialInput {
            title: "Correo personal".to_owned(),
            service: "mail.example".to_owned(),
            username: "usuario@example.test".to_owned(),
            password: "secreto-de-prueba".to_owned(),
            url: "https://mail.example".to_owned(),
            notes: "nota privada".to_owned(),
            category: Some("personal".to_owned()),
            tags: vec!["correo".to_owned(), "importante".to_owned()],
            favorite: true,
        }
    }

    fn key() -> SecretKey {
        SecretKey::from_bytes([0x42; 32])
    }

    #[test]
    fn aad_liga_campos_registros_y_bovedas() {
        let dek = key();
        let vault_id = [1; ID_LEN];
        let other_vault_id = [2; ID_LEN];
        let record_id = [3; ID_LEN];
        let other_record_id = [4; ID_LEN];
        let title = seal_field(&dek, &vault_id, &record_id, Field::Title, b"title").unwrap();

        assert_eq!(
            &open_field(&dek, &vault_id, &record_id, Field::Title, &title).unwrap()[..],
            b"title"
        );
        assert_eq!(
            open_field(&dek, &vault_id, &record_id, Field::Password, &title).unwrap_err(),
            CredentialError::Authentication
        );
        assert_eq!(
            open_field(&dek, &vault_id, &other_record_id, Field::Title, &title).unwrap_err(),
            CredentialError::Authentication
        );
        assert_eq!(
            open_field(&dek, &other_vault_id, &record_id, Field::Title, &title).unwrap_err(),
            CredentialError::Authentication
        );
    }

    #[test]
    fn valida_identificadores_hexadecimales() {
        let id = [0xab; ID_LEN];
        assert_eq!(decode_id(&encode_id(&id)).unwrap(), id);
        assert_eq!(decode_id("no-valido"), Err(CredentialError::InvalidId));
        assert_eq!(
            decode_id(&encode_id(&id).to_uppercase()),
            Err(CredentialError::InvalidId)
        );
    }

    #[test]
    fn valida_titulo_y_limites_de_entrada() {
        let mut invalid = input();
        invalid.title = " \t".to_owned();
        assert_eq!(validate_input(&invalid), Err(CredentialError::InvalidInput));

        let mut too_many_tags = input();
        too_many_tags.tags = vec!["tag".to_owned(); MAX_TAGS + 1];
        assert_eq!(
            validate_input(&too_many_tags),
            Err(CredentialError::InvalidInput)
        );
    }

    #[test]
    fn descifra_resumen_sin_incluir_campos_secretos() {
        let dek = key();
        let vault_id = [1; ID_LEN];
        let record_id = [2; ID_LEN];
        let id = encode_id(&record_id);
        let fields = SealedSummaryFields {
            title: seal_field(
                &dek,
                &vault_id,
                &record_id,
                Field::Title,
                &string_bytes("Correo").unwrap(),
            )
            .unwrap(),
            service: seal_field(
                &dek,
                &vault_id,
                &record_id,
                Field::Service,
                &string_bytes("mail.example").unwrap(),
            )
            .unwrap(),
            username: seal_field(
                &dek,
                &vault_id,
                &record_id,
                Field::Username,
                &string_bytes("usuario@example.test").unwrap(),
            )
            .unwrap(),
            category: seal_field(
                &dek,
                &vault_id,
                &record_id,
                Field::Category,
                &optional_string_bytes(&Some("personal".to_owned())).unwrap(),
            )
            .unwrap(),
            tags: seal_field(
                &dek,
                &vault_id,
                &record_id,
                Field::Tags,
                &serde_json::to_vec(&["correo"]).unwrap(),
            )
            .unwrap(),
            updated_at: seal_field(
                &dek,
                &vault_id,
                &record_id,
                Field::UpdatedAt,
                &42u64.to_le_bytes(),
            )
            .unwrap(),
            favorite: seal_field(&dek, &vault_id, &record_id, Field::Favorite, &[1]).unwrap(),
        };

        let summary = decrypt_summary(&dek, &vault_id, id.clone(), fields).unwrap();
        assert_eq!(summary.id, id);
        assert_eq!(summary.title, "Correo");
        assert_eq!(summary.service, "mail.example");
        assert_eq!(summary.username, "usuario@example.test");
        assert_eq!(summary.category.as_deref(), Some("personal"));
        assert_eq!(summary.tags, ["correo"]);
        assert_eq!(summary.updated_at, 42);
        assert!(summary.favorite);
    }
}
