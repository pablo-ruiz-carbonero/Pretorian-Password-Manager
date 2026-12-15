mod commands;
mod credentials;
pub mod crypto;
mod password;
mod vault;

pub fn run() {
    tauri::Builder::default()
        .manage(commands::VaultState::default())
        .invoke_handler(tauri::generate_handler![
            commands::app_info,
            commands::vault::vault_create,
            commands::vault::vault_unlock,
            commands::vault::vault_lock,
            commands::vault::vault_change_password,
            commands::vault::credential_create,
            commands::vault::credential_get,
            commands::vault::credential_list,
            commands::vault::credential_update,
            commands::vault::credential_delete,
            commands::vault::password_generate
        ])
        .run(tauri::generate_context!())
        .expect("error al ejecutar Pretorian");
}
