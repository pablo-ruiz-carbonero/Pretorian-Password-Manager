//! Comandos Tauri expuestos al frontend. Cada comando debe ser explícito,
//! de alcance reducido y validar sus argumentos en Rust (spec §3.2).

pub mod vault;

use serde::Serialize;

pub use vault::VaultState;

#[derive(Debug, Serialize, PartialEq, Eq)]
pub struct AppInfo {
    pub name: String,
    pub version: String,
}

fn build_app_info() -> AppInfo {
    AppInfo {
        name: env!("CARGO_PKG_NAME").to_string(),
        version: env!("CARGO_PKG_VERSION").to_string(),
    }
}

/// Comando de prueba de Fase 0. No recibe argumentos ni toca secretos.
#[tauri::command]
pub fn app_info() -> AppInfo {
    build_app_info()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn app_info_devuelve_nombre_y_version_del_paquete() {
        let info = build_app_info();
        assert_eq!(info.name, "pretorian");
        assert_eq!(info.version, env!("CARGO_PKG_VERSION"));
    }

    #[test]
    fn app_info_se_serializa_como_json_esperado_por_el_frontend() {
        let json = serde_json::to_value(build_app_info()).unwrap();
        assert!(json.get("name").is_some() && json.get("version").is_some());
    }
}
