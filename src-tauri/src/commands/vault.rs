use std::path::PathBuf;
use std::sync::Mutex;

use tauri::State;
use zeroize::Zeroizing;

use crate::credentials::{Credential, CredentialInput, CredentialSummary};
use crate::password;
use crate::vault::{Vault, VaultError};

#[derive(Default)]
pub struct VaultState {
    active: Mutex<Option<Vault>>,
}

#[tauri::command]
pub fn vault_validate_file(path: String) -> Result<(), String> {
    Vault::validate_file(&PathBuf::from(path)).map_err(|error| error.to_string())
}

fn lock_state(state: &VaultState) -> Result<std::sync::MutexGuard<'_, Option<Vault>>, VaultError> {
    state.active.lock().map_err(|_| VaultError::State)
}

#[tauri::command]
pub fn vault_create(
    state: State<'_, VaultState>,
    path: String,
    password: String,
) -> Result<(), String> {
    let password = Zeroizing::new(password);
    let mut active = lock_state(&state).map_err(|error| error.to_string())?;
    if active.is_some() {
        return Err(VaultError::AlreadyUnlocked.to_string());
    }
    *active =
        Some(Vault::create(&PathBuf::from(path), password).map_err(|error| error.to_string())?);
    Ok(())
}

#[tauri::command]
pub fn vault_unlock(
    state: State<'_, VaultState>,
    path: String,
    password: String,
) -> Result<(), String> {
    let password = Zeroizing::new(password);
    let mut active = lock_state(&state).map_err(|error| error.to_string())?;
    if active.is_some() {
        return Err(VaultError::AlreadyUnlocked.to_string());
    }
    *active =
        Some(Vault::unlock(&PathBuf::from(path), password).map_err(|error| error.to_string())?);
    Ok(())
}

#[tauri::command]
pub fn vault_lock(state: State<'_, VaultState>) -> Result<(), String> {
    *lock_state(&state).map_err(|error| error.to_string())? = None;
    Ok(())
}

#[tauri::command]
pub fn vault_change_password(
    state: State<'_, VaultState>,
    current_password: String,
    new_password: String,
) -> Result<(), String> {
    let current_password = Zeroizing::new(current_password);
    let new_password = Zeroizing::new(new_password);
    let mut active = lock_state(&state).map_err(|error| error.to_string())?;
    let vault = active
        .as_mut()
        .ok_or_else(|| VaultError::NotUnlocked.to_string())?;
    vault
        .change_password(current_password, new_password)
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn vault_recovery_create(state: State<'_, VaultState>) -> Result<String, String> {
    let mut active = lock_state(&state).map_err(|error| error.to_string())?;
    let vault = active
        .as_mut()
        .ok_or_else(|| VaultError::NotUnlocked.to_string())?;
    vault
        .create_recovery_key()
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn vault_recover(
    state: State<'_, VaultState>,
    path: String,
    recovery_code: String,
) -> Result<(), String> {
    let mut active = lock_state(&state).map_err(|error| error.to_string())?;
    if active.is_some() {
        return Err(VaultError::AlreadyUnlocked.to_string());
    }
    *active = Some(
        Vault::recover(&PathBuf::from(path), &recovery_code).map_err(|error| error.to_string())?,
    );
    Ok(())
}

#[tauri::command]
pub fn vault_backup(state: State<'_, VaultState>, destination: String) -> Result<(), String> {
    let active = lock_state(&state).map_err(|error| error.to_string())?;
    let vault = active
        .as_ref()
        .ok_or_else(|| VaultError::NotUnlocked.to_string())?;
    vault
        .backup(&PathBuf::from(destination))
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn vault_restore(source: String, destination: String) -> Result<(), String> {
    Vault::restore(&PathBuf::from(source), &PathBuf::from(destination))
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn credential_create(
    state: State<'_, VaultState>,
    input: CredentialInput,
) -> Result<CredentialSummary, String> {
    let active = lock_state(&state).map_err(|error| error.to_string())?;
    let vault = active
        .as_ref()
        .ok_or_else(|| VaultError::NotUnlocked.to_string())?;
    vault
        .create_credential(input)
        .map(Credential::into_summary)
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn credential_get(state: State<'_, VaultState>, id: String) -> Result<Credential, String> {
    let active = lock_state(&state).map_err(|error| error.to_string())?;
    let vault = active
        .as_ref()
        .ok_or_else(|| VaultError::NotUnlocked.to_string())?;
    vault.get_credential(&id).map_err(|error| error.to_string())
}

#[tauri::command]
pub fn credential_list(state: State<'_, VaultState>) -> Result<Vec<CredentialSummary>, String> {
    let active = lock_state(&state).map_err(|error| error.to_string())?;
    let vault = active
        .as_ref()
        .ok_or_else(|| VaultError::NotUnlocked.to_string())?;
    vault.list_credentials().map_err(|error| error.to_string())
}

#[tauri::command]
pub fn credential_update(
    state: State<'_, VaultState>,
    id: String,
    input: CredentialInput,
) -> Result<CredentialSummary, String> {
    let active = lock_state(&state).map_err(|error| error.to_string())?;
    let vault = active
        .as_ref()
        .ok_or_else(|| VaultError::NotUnlocked.to_string())?;
    vault
        .update_credential(&id, input)
        .map(Credential::into_summary)
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn credential_delete(state: State<'_, VaultState>, id: String) -> Result<(), String> {
    let active = lock_state(&state).map_err(|error| error.to_string())?;
    let vault = active
        .as_ref()
        .ok_or_else(|| VaultError::NotUnlocked.to_string())?;
    vault
        .delete_credential(&id)
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn password_generate(
    length: usize,
    uppercase: bool,
    lowercase: bool,
    digits: bool,
    symbols: bool,
    exclude_ambiguous: bool,
) -> Result<String, String> {
    password::generate(
        length,
        uppercase,
        lowercase,
        digits,
        symbols,
        exclude_ambiguous,
    )
    .map_err(|error| error.to_string())
}
