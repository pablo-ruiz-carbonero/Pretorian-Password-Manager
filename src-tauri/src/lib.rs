mod commands;
pub mod crypto;
mod vault;

pub fn run() {
    tauri::Builder::default()
        .manage(commands::VaultState::default())
        .invoke_handler(tauri::generate_handler![
            commands::app_info,
            commands::vault::vault_create,
            commands::vault::vault_unlock,
            commands::vault::vault_lock,
            commands::vault::vault_change_password
        ])
        .run(tauri::generate_context!())
        .expect("error al ejecutar Pretorian");
}
