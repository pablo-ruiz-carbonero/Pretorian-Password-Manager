fn main() {
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "app_info",
            "vault_create",
            "vault_unlock",
            "vault_lock",
            "vault_change_password",
            "vault_recovery_create",
            "vault_recover",
            "vault_validate_file",
            "vault_backup",
            "vault_restore",
            "credential_create",
            "credential_get",
            "credential_list",
            "credential_update",
            "credential_delete",
            "password_generate",
        ]),
    ))
    .expect("fallo al configurar tauri-build");
}
