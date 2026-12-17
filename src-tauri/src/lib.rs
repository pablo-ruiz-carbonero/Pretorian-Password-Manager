mod commands;
mod credentials;
pub mod crypto;
mod password;
mod vault;

use tauri::Manager;

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .manage(commands::VaultState::default())
        .setup(|app| {
            if let Some(window) = app.get_webview_window("main") {
                window.set_icon(tauri::include_image!("icons/128x128.png"))?;
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::app_info,
            commands::vault::vault_create,
            commands::vault::vault_unlock,
            commands::vault::vault_lock,
            commands::vault::vault_change_password,
            commands::vault::vault_recovery_create,
            commands::vault::vault_recover,
            commands::vault::vault_validate_file,
            commands::vault::vault_backup,
            commands::vault::vault_restore,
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
