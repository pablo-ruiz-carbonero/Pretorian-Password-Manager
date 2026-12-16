import { invoke } from "@tauri-apps/api/core";

export interface AppInfo {
  name: string;
  version: string;
}

export interface CredentialInput {
  title: string;
  service: string;
  username: string;
  password: string;
  url: string;
  notes: string;
  category: string | null;
  tags: string[];
  favorite: boolean;
}

export interface CredentialSummary {
  id: string;
  title: string;
  service: string;
  username: string;
  category: string | null;
  tags: string[];
  updated_at: number;
  favorite: boolean;
}

export interface Credential extends CredentialSummary {
  password: string;
  url: string;
  notes: string;
  created_at: number;
}

/** Comando de prueba de Fase 0: comprueba el puente React -> Rust. No maneja secretos. */
export function getAppInfo(): Promise<AppInfo> {
  return invoke<AppInfo>("app_info");
}

export function createVault(path: string, password: string): Promise<void> {
  return invoke("vault_create", { path, password });
}

export function unlockVault(path: string, password: string): Promise<void> {
  return invoke("vault_unlock", { path, password });
}

export function lockVault(): Promise<void> {
  return invoke("vault_lock");
}

export function createRecoveryKey(): Promise<string> {
  return invoke("vault_recovery_create");
}

export function recoverVault(path: string, recoveryCode: string): Promise<void> {
  return invoke("vault_recover", { path, recoveryCode });
}

export function validateVaultFile(path: string): Promise<void> {
  return invoke("vault_validate_file", { path });
}

export function backupVault(destination: string): Promise<void> {
  return invoke("vault_backup", { destination });
}

export function restoreVault(source: string, destination: string): Promise<void> {
  return invoke("vault_restore", { source, destination });
}

export function changeVaultPassword(currentPassword: string, newPassword: string): Promise<void> {
  return invoke("vault_change_password", { currentPassword, newPassword });
}

export function listCredentials(): Promise<CredentialSummary[]> {
  return invoke("credential_list");
}

export function getCredential(id: string): Promise<Credential> {
  return invoke("credential_get", { id });
}

export function createCredential(input: CredentialInput): Promise<CredentialSummary> {
  return invoke("credential_create", { input });
}

export function updateCredential(id: string, input: CredentialInput): Promise<CredentialSummary> {
  return invoke("credential_update", { id, input });
}

export function deleteCredential(id: string): Promise<void> {
  return invoke("credential_delete", { id });
}

export interface PasswordOptions {
  length: number;
  uppercase: boolean;
  lowercase: boolean;
  digits: boolean;
  symbols: boolean;
  excludeAmbiguous: boolean;
}

export function generatePassword(options: PasswordOptions): Promise<string> {
  return invoke("password_generate", {
    length: options.length,
    uppercase: options.uppercase,
    lowercase: options.lowercase,
    digits: options.digits,
    symbols: options.symbols,
    excludeAmbiguous: options.excludeAmbiguous,
  });
}
