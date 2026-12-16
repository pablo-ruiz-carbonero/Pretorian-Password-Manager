import { open, save } from "@tauri-apps/plugin-dialog";
import { isTauri } from "@tauri-apps/api/core";
import { documentDir, join } from "@tauri-apps/api/path";
import { clear, readText, writeText } from "@tauri-apps/plugin-clipboard-manager";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  backupVault,
  changeVaultPassword,
  createRecoveryKey,
  createCredential,
  createVault,
  deleteCredential,
  generatePassword,
  getCredential,
  listCredentials,
  lockVault,
  recoverVault,
  restoreVault,
  unlockVault,
  updateCredential,
  validateVaultFile,
  type Credential,
  type CredentialInput,
  type CredentialSummary,
  type PasswordOptions,
} from "@/services/system";
import { CredentialDetailDialog } from "@/app/components/CredentialDetailDialog";
import { CredentialEditorDialog } from "@/app/components/CredentialEditorDialog";
import { Feedback } from "@/app/components/Feedback";
import { Sidebar } from "@/app/components/Sidebar";
import type { Screen, Section, VaultMode } from "@/app/types";
import { CredentialsScreen } from "@/app/screens/CredentialsScreen";
import { GeneratorScreen } from "@/app/screens/GeneratorScreen";
import { SettingsScreen } from "@/app/screens/SettingsScreen";
import { WelcomeScreen } from "@/app/screens/WelcomeScreen";

const EMPTY_FORM: CredentialInput = {
  title: "",
  service: "",
  username: "",
  password: "",
  url: "",
  notes: "",
  category: null,
  tags: [],
  favorite: false,
};

const DEFAULT_GENERATOR: PasswordOptions = {
  length: 20,
  uppercase: true,
  lowercase: true,
  digits: true,
  symbols: true,
  excludeAmbiguous: true,
};

const TAURI_REQUIRED_MESSAGE =
  "Pretorian debe ejecutarse como aplicación de escritorio. Iníciala con «npm run tauri dev».";

function messageFrom(error: unknown): string {
  if (typeof error === "string" && error.trim()) return error;
  if (error instanceof Error && error.message.trim()) return error.message;
  return "No se pudo completar la operación. Inténtalo de nuevo.";
}

export function App() {
  const [screen, setScreen] = useState<Screen>("welcome");
  const [section, setSection] = useState<Section>("credentials");
  const [vaultMode, setVaultMode] = useState<VaultMode>("unlock");
  const [vaultPath, setVaultPath] = useState("");
  const [newVaultPath, setNewVaultPath] = useState("");
  const [recoveryFileSelected, setRecoveryFileSelected] = useState(false);
  const [masterPassword, setMasterPassword] = useState("");
  const [credentials, setCredentials] = useState<CredentialSummary[]>([]);
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [error, setError] = useState(() => (isTauri() ? "" : TAURI_REQUIRED_MESSAGE));
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<CredentialInput>(EMPTY_FORM);
  const [detail, setDetail] = useState<Credential | null>(null);
  const [showDetailPassword, setShowDetailPassword] = useState(false);
  const [generatorOptions, setGeneratorOptions] = useState(DEFAULT_GENERATOR);
  const [generatedPassword, setGeneratedPassword] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [recoveryGenerated, setRecoveryGenerated] = useState("");
  const [inactivityMinutes, setInactivityMinutes] = useState(15);

  useEffect(() => {
    if (!isTauri()) return;

    let active = true;
    void documentDir()
      .then((directory) => join(directory, "pretorian.vault"))
      .then((defaultPath) => {
        if (active) setNewVaultPath((current) => current || defaultPath);
      })
      .catch((pathError: unknown) => {
        if (active) setError(messageFrom(pathError));
      });

    return () => {
      active = false;
    };
  }, []);

  const categories = useMemo(
    () =>
      [...new Set(credentials.map((credential) => credential.category).filter(Boolean))].sort(
        (a, b) => a!.localeCompare(b!, "es"),
      ) as string[],
    [credentials],
  );
  const visibleCredentials = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase("es");
    return credentials.filter((credential) => {
      if (favoritesOnly && !credential.favorite) return false;
      if (categoryFilter !== "all" && credential.category !== categoryFilter) return false;
      if (!needle) return true;
      return [credential.title, credential.service, credential.username, ...credential.tags]
        .join(" ")
        .toLocaleLowerCase("es")
        .includes(needle);
    });
  }, [categoryFilter, credentials, favoritesOnly, query]);

  useEffect(() => {
    if (!showDetailPassword) return;
    const timer = window.setTimeout(() => setShowDetailPassword(false), 15_000);
    return () => window.clearTimeout(timer);
  }, [showDetailPassword, detail?.id]);

  function clearFeedback() {
    setError("");
    setNotice("");
  }

  async function refreshCredentials() {
    setCredentials(await listCredentials());
  }

  async function handleVaultSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearFeedback();
    if (!isTauri()) {
      setError(TAURI_REQUIRED_MESSAGE);
      return;
    }

    const selectedPath = vaultMode === "create" ? newVaultPath.trim() : vaultPath.trim();
    if (!selectedPath.toLowerCase().endsWith(".vault")) {
      setError("Selecciona o indica un archivo con extensión .vault.");
      return;
    }
    if (vaultMode === "recover" && !recoveryFileSelected) {
      setError("Primero selecciona el archivo .vault que quieres recuperar.");
      return;
    }
    if (vaultMode !== "recover" && [...masterPassword].length < 12) {
      setError("La contraseña maestra debe tener al menos 12 caracteres.");
      return;
    }
    setBusy(true);
    try {
      if (vaultMode === "create") {
        await createVault(selectedPath, masterPassword);
      } else if (vaultMode === "unlock") {
        await unlockVault(selectedPath, masterPassword);
      } else {
        await recoverVault(selectedPath, recoveryCode.trim().toUpperCase());
      }
      setMasterPassword("");
      setRecoveryCode("");
      setRecoveryFileSelected(false);
      setScreen("vault");
      setSection("credentials");
      await refreshCredentials();
    } catch (operationError) {
      setError(messageFrom(operationError));
    } finally {
      setBusy(false);
    }
  }

  function closeEditor() {
    setEditorOpen(false);
    setEditingId(null);
    setForm({ ...EMPTY_FORM });
  }

  const handleLock = useCallback(async () => {
    clearFeedback();
    setBusy(true);
    try {
      await lockVault();
      setCredentials([]);
      setDetail(null);
      setShowDetailPassword(false);
      setGeneratedPassword("");
      setEditorOpen(false);
      setForm({ ...EMPTY_FORM });
      setCurrentPassword("");
      setNewPassword("");
      setQuery("");
      setCategoryFilter("all");
      setFavoritesOnly(false);
      setSection("credentials");
      setMasterPassword("");
      setRecoveryCode("");
      setRecoveryFileSelected(false);
      setScreen("welcome");
      setNotice("Bóveda bloqueada.");
    } catch (operationError) {
      setError(messageFrom(operationError));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (screen !== "vault") return;
    let timeout: number;
    const reset = () => {
      window.clearTimeout(timeout);
      timeout = window.setTimeout(() => {
        void handleLock();
      }, inactivityMinutes * 60_000);
    };
    const onVisibility = () => {
      if (document.hidden) void handleLock();
      else reset();
    };
    reset();
    document.addEventListener("pointerdown", reset);
    document.addEventListener("keydown", reset);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearTimeout(timeout);
      document.removeEventListener("pointerdown", reset);
      document.removeEventListener("keydown", reset);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [handleLock, screen, inactivityMinutes]);

  function openNewCredential() {
    clearFeedback();
    setEditingId(null);
    setForm({ ...EMPTY_FORM });
    setEditorOpen(true);
  }

  async function openEditCredential(id: string) {
    clearFeedback();
    setBusy(true);
    try {
      const credential = await getCredential(id);
      setEditingId(id);
      setForm({
        title: credential.title,
        service: credential.service,
        username: credential.username,
        password: credential.password,
        url: credential.url,
        notes: credential.notes,
        category: credential.category,
        tags: credential.tags,
        favorite: credential.favorite,
      });
      setDetail(null);
      setShowDetailPassword(false);
      setEditorOpen(true);
    } catch (operationError) {
      setError(messageFrom(operationError));
    } finally {
      setBusy(false);
    }
  }

  async function openCredential(id: string) {
    clearFeedback();
    setBusy(true);
    try {
      setDetail(await getCredential(id));
      setShowDetailPassword(false);
    } catch (operationError) {
      setError(messageFrom(operationError));
    } finally {
      setBusy(false);
    }
  }

  async function handleCredentialSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearFeedback();
    setBusy(true);
    const input: CredentialInput = {
      ...form,
      title: form.title.trim(),
      service: form.service.trim(),
      username: form.username.trim(),
      url: form.url.trim(),
      category: form.category?.trim() || null,
      tags: form.tags.map((tag) => tag.trim()).filter(Boolean),
    };
    try {
      if (editingId) {
        await updateCredential(editingId, input);
        setNotice("Credencial actualizada.");
      } else {
        await createCredential(input);
        setNotice("Credencial guardada.");
      }
      closeEditor();
      await refreshCredentials();
    } catch (operationError) {
      setError(messageFrom(operationError));
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteCredential(id: string) {
    if (!window.confirm("¿Eliminar esta credencial? Esta acción no se puede deshacer.")) return;
    clearFeedback();
    setBusy(true);
    try {
      await deleteCredential(id);
      setDetail(null);
      setShowDetailPassword(false);
      await refreshCredentials();
      setNotice("Credencial eliminada.");
    } catch (operationError) {
      setError(messageFrom(operationError));
    } finally {
      setBusy(false);
    }
  }

  async function toggleFavorite(credential: CredentialSummary) {
    clearFeedback();
    setBusy(true);
    try {
      const full = await getCredential(credential.id);
      await updateCredential(credential.id, {
        title: full.title,
        service: full.service,
        username: full.username,
        password: full.password,
        url: full.url,
        notes: full.notes,
        category: full.category,
        tags: full.tags,
        favorite: !full.favorite,
      });
      await refreshCredentials();
    } catch (operationError) {
      setError(messageFrom(operationError));
    } finally {
      setBusy(false);
    }
  }

  async function handleGenerate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearFeedback();
    setBusy(true);
    try {
      setGeneratedPassword(await generatePassword(generatorOptions));
    } catch (operationError) {
      setError(messageFrom(operationError));
    } finally {
      setBusy(false);
    }
  }

  async function copyToClipboard(value: string, label: string) {
    clearFeedback();
    try {
      await writeText(value);
      window.setTimeout(() => {
        void (async () => {
          try {
            if ((await readText()) === value) await clear();
          } catch {
            // No borrar si el sistema no permite comprobar el contenido actual.
          }
        })();
      }, 30_000);
      setNotice(`${label} copiado. Se limpiará después de 30 segundos si el contenido no cambió.`);
    } catch {
      setError("No se pudo acceder al portapapeles. Comprueba los permisos del sistema.");
    }
  }

  async function handleCreateRecovery() {
    clearFeedback();
    setBusy(true);
    try {
      setRecoveryGenerated(await createRecoveryKey());
      setNotice("Clave de recuperación creada. Guárdala fuera de este equipo.");
    } catch (operationError) {
      setError(messageFrom(operationError));
    } finally {
      setBusy(false);
    }
  }

  async function handleBackup() {
    clearFeedback();
    try {
      const destination = await save({
        filters: [{ name: "Backup Pretorian", extensions: ["vault"] }],
        defaultPath: "pretorian-backup.vault",
      });
      if (typeof destination !== "string") return;
      setBusy(true);
      await backupVault(destination);
      setNotice("Backup cifrado creado correctamente.");
    } catch (operationError) {
      setError(messageFrom(operationError));
    } finally {
      setBusy(false);
    }
  }

  async function handleRestore() {
    clearFeedback();
    try {
      const source = await open({
        filters: [{ name: "Backup Pretorian", extensions: ["vault"] }],
        multiple: false,
        directory: false,
      });
      if (typeof source !== "string") return;
      const destination = await save({
        filters: [{ name: "Bóveda Pretorian", extensions: ["vault"] }],
        defaultPath: "pretorian-restored.vault",
      });
      if (typeof destination !== "string") return;
      setBusy(true);
      await restoreVault(source, destination);
      setNotice("Backup restaurado correctamente. Bloquea y abre la bóveda restaurada.");
    } catch (operationError) {
      setError(messageFrom(operationError));
    } finally {
      setBusy(false);
    }
  }

  async function handlePasswordChange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearFeedback();
    if ([...newPassword].length < 12) {
      setError("La nueva contraseña maestra debe tener al menos 12 caracteres.");
      return;
    }
    setBusy(true);
    try {
      await changeVaultPassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setNotice("Contraseña maestra actualizada.");
    } catch (operationError) {
      setError(messageFrom(operationError));
    } finally {
      setBusy(false);
    }
  }

  async function chooseVaultLocation() {
    if (!isTauri()) {
      setError(TAURI_REQUIRED_MESSAGE);
      return;
    }

    try {
      if (vaultMode === "create") {
        const directory = await open({ directory: true, multiple: false });
        if (typeof directory === "string") {
          setNewVaultPath(await join(directory, "pretorian.vault"));
        }
        return;
      }

      const selected = await open({
        filters: [{ name: "Bóveda Pretorian", extensions: ["vault"] }],
        multiple: false,
        directory: false,
      });
      if (typeof selected !== "string") return;
      if (!selected.toLowerCase().endsWith(".vault")) {
        setVaultPath("");
        setRecoveryFileSelected(false);
        setRecoveryCode("");
        setError("El archivo seleccionado debe tener la extensión .vault.");
        return;
      }
      if (vaultMode === "recover") {
        setBusy(true);
        try {
          await validateVaultFile(selected);
          setVaultPath(selected);
          setRecoveryCode("");
          setRecoveryFileSelected(true);
        } catch (validationError) {
          setVaultPath("");
          setRecoveryCode("");
          setRecoveryFileSelected(false);
          setError(
            `El archivo no tiene una estructura de bóveda Pretorian reconocida. ${messageFrom(validationError)}`,
          );
        } finally {
          setBusy(false);
        }
        return;
      }
      setVaultPath(selected);
    } catch (pathError) {
      setError(messageFrom(pathError));
    }
  }

  if (screen === "welcome") {
    return (
      <WelcomeScreen
        vaultMode={vaultMode}
        vaultPath={vaultMode === "create" ? newVaultPath : vaultPath}
        masterPassword={masterPassword}
        recoveryCode={recoveryCode}
        recoveryFileSelected={recoveryFileSelected}
        busy={busy}
        error={error}
        notice={notice}
        onModeChange={(mode) => {
          clearFeedback();
          setVaultMode(mode);
          setVaultPath("");
          setRecoveryCode("");
          setRecoveryFileSelected(false);
        }}
        onMasterPasswordChange={setMasterPassword}
        onRecoveryCodeChange={setRecoveryCode}
        onSubmit={(event) => void handleVaultSubmit(event)}
        onChoosePath={() => void chooseVaultLocation()}
      />
    );
  }

  return (
    <main className="app-shell">
      <Sidebar
        section={section}
        credentialCount={credentials.length}
        busy={busy}
        onSectionChange={setSection}
        onLock={() => void handleLock()}
      />

      <section className="workspace">
        <header className="topbar">
          <div className="breadcrumbs">
            <span>Bóveda</span>
            <span className="breadcrumb-divider">/</span>
            <strong>
              {section === "credentials"
                ? "Credenciales"
                : section === "generator"
                  ? "Generador"
                  : "Ajustes"}
            </strong>
          </div>
          <div className="topbar-actions">
            <span className="topbar-status">
              <span className="status-dot" /> Protegida
            </span>
            {section === "credentials" && (
              <button
                className="button button-primary"
                type="button"
                onClick={openNewCredential}
                disabled={busy}
              >
                <span aria-hidden="true">＋</span> Nueva credencial
              </button>
            )}
          </div>
        </header>

        <div className="page-content">
          <Feedback
            error={editorOpen || detail ? "" : error}
            notice={editorOpen || detail ? "" : notice}
          />

          {section === "credentials" && (
            <CredentialsScreen
              credentials={credentials}
              visibleCredentials={visibleCredentials}
              categories={categories}
              query={query}
              categoryFilter={categoryFilter}
              favoritesOnly={favoritesOnly}
              busy={busy}
              onQueryChange={setQuery}
              onCategoryChange={setCategoryFilter}
              onFavoritesChange={() => setFavoritesOnly((value) => !value)}
              onCreate={openNewCredential}
              onOpen={(id) => void openCredential(id)}
              onToggleFavorite={(credential) => void toggleFavorite(credential)}
            />
          )}

          {section === "generator" && (
            <GeneratorScreen
              options={generatorOptions}
              generatedPassword={generatedPassword}
              busy={busy}
              onOptionsChange={setGeneratorOptions}
              onGenerate={(event) => void handleGenerate(event)}
              onCopy={(value, label) => void copyToClipboard(value, label)}
            />
          )}

          {section === "settings" && (
            <SettingsScreen
              currentPassword={currentPassword}
              newPassword={newPassword}
              inactivityMinutes={inactivityMinutes}
              recoveryGenerated={recoveryGenerated}
              busy={busy}
              onCurrentPasswordChange={setCurrentPassword}
              onNewPasswordChange={setNewPassword}
              onInactivityChange={setInactivityMinutes}
              onPasswordChange={(event) => void handlePasswordChange(event)}
              onBackup={() => void handleBackup()}
              onRestore={() => void handleRestore()}
              onCreateRecovery={() => void handleCreateRecovery()}
              onCopy={(value, label) => void copyToClipboard(value, label)}
            />
          )}
        </div>
      </section>

      {editorOpen && (
        <CredentialEditorDialog
          form={form}
          editing={editingId !== null}
          busy={busy}
          error={error}
          notice={notice}
          onFormChange={setForm}
          onSubmit={(event) => void handleCredentialSubmit(event)}
          onClose={closeEditor}
        />
      )}

      {detail && (
        <CredentialDetailDialog
          credential={detail}
          showPassword={showDetailPassword}
          busy={busy}
          error={error}
          notice={notice}
          onClose={() => {
            setDetail(null);
            setShowDetailPassword(false);
          }}
          onTogglePassword={() => setShowDetailPassword((value) => !value)}
          onCopy={(value, label) => void copyToClipboard(value, label)}
          onDelete={(id) => void handleDeleteCredential(id)}
          onEdit={(id) => void openEditCredential(id)}
        />
      )}
    </main>
  );
}
