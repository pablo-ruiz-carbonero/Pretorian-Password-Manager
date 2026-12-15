fn main() {
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "app_info",
            "vault_create",
            "vault_unlock",
            "vault_lock",
            "vault_change_password",
        ]),
    ))
    .expect("fallo al configurar tauri-build");
}
