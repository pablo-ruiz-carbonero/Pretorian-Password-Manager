use std::path::PathBuf;
use std::sync::Mutex;

use tauri::State;
use zeroize::Zeroizing;

use crate::vault::{Vault, VaultError};

#[derive(Default)]
pub struct VaultState {
    active: Mutex<Option<Vault>>,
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
