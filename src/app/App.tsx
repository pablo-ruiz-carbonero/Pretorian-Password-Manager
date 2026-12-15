import { open, save } from "@tauri-apps/plugin-dialog";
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
  type Credential,
  type CredentialInput,
  type CredentialSummary,
  type PasswordOptions,
} from "@/services/system";

type Screen = "welcome" | "vault";
type Section = "credentials" | "generator" | "settings";
type VaultMode = "create" | "unlock" | "recover";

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

function messageFrom(error: unknown): string {
  if (typeof error === "string" && error.trim()) return error;
  if (error instanceof Error && error.message.trim()) return error.message;
  return "No se pudo completar la operación. Inténtalo de nuevo.";
}

function formatDate(timestamp: number): string {
  return new Intl.DateTimeFormat("es", { dateStyle: "medium" }).format(timestamp);
}

function initials(title: string): string {
  return title
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toLocaleUpperCase() ?? "")
    .join("");
}

export function App() {
  const [screen, setScreen] = useState<Screen>("welcome");
  const [section, setSection] = useState<Section>("credentials");
  const [vaultMode, setVaultMode] = useState<VaultMode>("create");
  const [vaultPath, setVaultPath] = useState("");
  const [masterPassword, setMasterPassword] = useState("");
  const [credentials, setCredentials] = useState<CredentialSummary[]>([]);
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [error, setError] = useState("");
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
    if (vaultMode !== "recover" && [...masterPassword].length < 12) {
      setError("La contraseña maestra debe tener al menos 12 caracteres.");
      return;
    }
    setBusy(true);
    try {
      if (vaultMode === "create") {
        await createVault(vaultPath.trim(), masterPassword);
      } else if (vaultMode === "unlock") {
        await unlockVault(vaultPath.trim(), masterPassword);
      } else {
        await recoverVault(vaultPath.trim(), recoveryCode.trim().toUpperCase());
      }
      setMasterPassword("");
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

  async function chooseVaultPath() {
    try {
      const selected = await open({
        filters: [{ name: "Bóveda Pretorian", extensions: ["vault"] }],
        multiple: false,
        directory: false,
      });
      if (typeof selected === "string") setVaultPath(selected);
    } catch {
      setError("No se pudo abrir el selector de archivos.");
    }
  }

  if (screen === "welcome") {
    return (
      <main className="welcome-shell">
        <section className="welcome-card" aria-labelledby="welcome-title">
          <div className="brand-lockup">
            <span className="brand-mark" aria-hidden="true">
              P
            </span>
            <span>Pretorian</span>
          </div>
          <p className="eyebrow">TU ESPACIO PRIVADO</p>
          <h1 id="welcome-title">
            Tus claves.
            <br />
            Bajo tu control.
          </h1>
          <p className="welcome-copy">
            Una bóveda local y cifrada. Tus datos permanecen en este dispositivo.
          </p>

          <div className="segmented-control" aria-label="Acción de bóveda">
            <button
              type="button"
              className={vaultMode === "create" ? "selected" : ""}
              onClick={() => {
                clearFeedback();
                setVaultMode("create");
              }}
            >
              Crear bóveda
            </button>
            <button
              type="button"
              className={vaultMode === "unlock" ? "selected" : ""}
              onClick={() => {
                clearFeedback();
                setVaultMode("unlock");
              }}
            >
              Abrir existente
            </button>
            <button
              type="button"
              className={vaultMode === "recover" ? "selected" : ""}
              onClick={() => {
                clearFeedback();
                setVaultMode("recover");
              }}
            >
              Recuperar
            </button>
          </div>

          <form className="form-stack" onSubmit={handleVaultSubmit}>
            <label>
              Archivo de bóveda
              <div className="path-input-row">
                <input
                  autoComplete="off"
                  required
                  value={vaultPath}
                  onChange={(event) => setVaultPath(event.target.value)}
                  placeholder="Ej.: /home/usuario/pretorian.vault"
                  aria-describedby="vault-path-help"
                />
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => void chooseVaultPath()}
                >
                  Elegir
                </button>
              </div>
            </label>
            <p className="field-hint" id="vault-path-help">
              Indica la ruta completa de un archivo .vault.
            </p>
            {vaultMode === "recover" ? (
              <label>
                Clave de recuperación
                <input
                  autoComplete="off"
                  required
                  value={recoveryCode}
                  onChange={(event) => setRecoveryCode(event.target.value)}
                  placeholder="52 caracteres A-Z o 2-7"
                />
              </label>
            ) : (
              <label>
                Contraseña maestra
                <input
                  autoComplete="new-password"
                  required
                  minLength={12}
                  type="password"
                  value={masterPassword}
                  onChange={(event) => setMasterPassword(event.target.value)}
                  placeholder="Mínimo 12 caracteres"
                />
              </label>
            )}
            <button className="button button-primary button-wide" type="submit" disabled={busy}>
              {busy
                ? "Un momento…"
                : vaultMode === "create"
                  ? "Crear bóveda segura"
                  : vaultMode === "unlock"
                    ? "Desbloquear bóveda"
                    : "Recuperar bóveda"}
            </button>
          </form>

          <div className="security-note">
            <span aria-hidden="true">◆</span>
            <span>El cifrado y las claves se gestionan localmente.</span>
          </div>
          <Feedback error={error} notice={notice} />
        </section>
      </main>
    );
  }

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <div className="brand-lockup sidebar-brand">
          <span className="brand-mark" aria-hidden="true">
            P
          </span>
          <span>Pretorian</span>
        </div>
        <div className="vault-indicator">
          <span className="status-dot" />
          <span>Bóveda desbloqueada</span>
        </div>
        <nav className="main-nav" aria-label="Secciones principales">
          <button
            type="button"
            className={section === "credentials" ? "nav-item active" : "nav-item"}
            onClick={() => setSection("credentials")}
          >
            <span aria-hidden="true">▦</span> Credenciales
            <span className="nav-count">{credentials.length}</span>
          </button>
          <button
            type="button"
            className={section === "generator" ? "nav-item active" : "nav-item"}
            onClick={() => setSection("generator")}
          >
            <span aria-hidden="true">✳</span> Generador
          </button>
        </nav>
        <div className="sidebar-bottom">
          <button
            type="button"
            className={section === "settings" ? "nav-item active" : "nav-item"}
            onClick={() => setSection("settings")}
          >
            <span aria-hidden="true">⚙</span> Ajustes
          </button>
          <button
            type="button"
            className="nav-item lock-item"
            onClick={() => void handleLock()}
            disabled={busy}
          >
            <span aria-hidden="true">↪</span> Bloquear bóveda
          </button>
          <p className="offline-label">
            <span className="status-dot" /> Almacenamiento local · Sin conexión
          </p>
        </div>
      </aside>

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
            <>
              <div className="page-heading">
                <div>
                  <p className="eyebrow">TU COLECCIÓN</p>
                  <h1>Credenciales</h1>
                  <p>Accede a tus cuentas sin perder de vista tu privacidad.</p>
                </div>
                <div className="collection-total">
                  <strong>{credentials.length.toString().padStart(2, "0")}</strong>
                  <span>guardadas</span>
                </div>
              </div>
              <div className="toolbar">
                <label className="search-field">
                  <span aria-hidden="true">⌕</span>
                  <span className="sr-only">Buscar credenciales</span>
                  <input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Buscar por nombre, servicio o usuario"
                    aria-label="Buscar credenciales"
                  />
                </label>
                <label className="select-field">
                  <span className="sr-only">Filtrar por categoría</span>
                  <select
                    value={categoryFilter}
                    onChange={(event) => setCategoryFilter(event.target.value)}
                  >
                    <option value="all">Todas las categorías</option>
                    {categories.map((category) => (
                      <option key={category} value={category}>
                        {category}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  className={
                    favoritesOnly ? "button button-filter selected" : "button button-filter"
                  }
                  aria-pressed={favoritesOnly}
                  onClick={() => setFavoritesOnly((value) => !value)}
                >
                  <span aria-hidden="true">★</span> Favoritos
                </button>
              </div>

              {visibleCredentials.length === 0 ? (
                <div className="empty-state">
                  <span className="empty-icon" aria-hidden="true">
                    ◈
                  </span>
                  <h2>
                    {credentials.length
                      ? "No encontramos coincidencias"
                      : "Empieza con tu primera credencial"}
                  </h2>
                  <p>
                    {credentials.length
                      ? "Prueba otra búsqueda o cambia los filtros."
                      : "Tus datos se cifrarán antes de guardarse en la bóveda."}
                  </p>
                  {!credentials.length && (
                    <button
                      className="button button-primary"
                      onClick={openNewCredential}
                      disabled={busy}
                      type="button"
                    >
                      Crear credencial
                    </button>
                  )}
                </div>
              ) : (
                <div className="credential-grid">
                  {visibleCredentials.map((credential) => (
                    <article className="credential-card" key={credential.id}>
                      <button
                        type="button"
                        className="credential-card-main"
                        onClick={() => void openCredential(credential.id)}
                        aria-label={`Ver ${credential.title}`}
                      >
                        <span className="credential-avatar">{initials(credential.title)}</span>
                        <span className="credential-copy">
                          <strong>{credential.title}</strong>
                          <span>{credential.service || "Sin servicio indicado"}</span>
                        </span>
                        <span className="credential-arrow" aria-hidden="true">
                          ↗
                        </span>
                      </button>
                      <div className="credential-card-meta">
                        <span className="username-preview">
                          {credential.username || "Sin usuario"}
                        </span>
                        <button
                          type="button"
                          className={
                            credential.favorite
                              ? "icon-button favorite active"
                              : "icon-button favorite"
                          }
                          aria-label={
                            credential.favorite
                              ? `Quitar ${credential.title} de favoritos`
                              : `Marcar ${credential.title} como favorito`
                          }
                          aria-pressed={credential.favorite}
                          onClick={() => void toggleFavorite(credential)}
                          disabled={busy}
                        >
                          ★
                        </button>
                      </div>
                      <div className="credential-card-tags">
                        {credential.category && (
                          <span className="category-chip">{credential.category}</span>
                        )}
                        {credential.tags.slice(0, 2).map((tag) => (
                          <span className="tag-chip" key={tag}>
                            {tag}
                          </span>
                        ))}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </>
          )}

          {section === "generator" && (
            <section className="content-panel generator-panel">
              <p className="eyebrow">ALEATORIEDAD DEL SISTEMA</p>
              <h1>Generador de contraseñas</h1>
              <p className="section-description">
                Crea una clave aleatoria de forma local con el generador criptográfico del sistema.
              </p>
              <form className="generator-form" onSubmit={(event) => void handleGenerate(event)}>
                <label className="range-label">
                  <span>
                    Longitud <strong>{generatorOptions.length} caracteres</strong>
                  </span>
                  <input
                    type="range"
                    min="8"
                    max="64"
                    value={generatorOptions.length}
                    onChange={(event) =>
                      setGeneratorOptions((options) => ({
                        ...options,
                        length: Number(event.target.value),
                      }))
                    }
                  />
                </label>
                <div className="option-grid">
                  <ToggleOption
                    checked={generatorOptions.uppercase}
                    label="Mayúsculas"
                    onChange={(uppercase) =>
                      setGeneratorOptions((options) => ({ ...options, uppercase }))
                    }
                  />
                  <ToggleOption
                    checked={generatorOptions.lowercase}
                    label="Minúsculas"
                    onChange={(lowercase) =>
                      setGeneratorOptions((options) => ({ ...options, lowercase }))
                    }
                  />
                  <ToggleOption
                    checked={generatorOptions.digits}
                    label="Números"
                    onChange={(digits) =>
                      setGeneratorOptions((options) => ({ ...options, digits }))
                    }
                  />
                  <ToggleOption
                    checked={generatorOptions.symbols}
                    label="Símbolos"
                    onChange={(symbols) =>
                      setGeneratorOptions((options) => ({ ...options, symbols }))
                    }
                  />
                  <ToggleOption
                    checked={generatorOptions.excludeAmbiguous}
                    label="Excluir caracteres ambiguos"
                    onChange={(excludeAmbiguous) =>
                      setGeneratorOptions((options) => ({ ...options, excludeAmbiguous }))
                    }
                  />
                </div>
                <button className="button button-primary" type="submit" disabled={busy}>
                  {busy ? "Generando…" : "Generar contraseña"}
                </button>
              </form>
              {generatedPassword && (
                <div className="generated-result">
                  <label htmlFor="generated-password">Tu nueva contraseña</label>
                  <div className="generated-value-row">
                    <input
                      id="generated-password"
                      type="text"
                      readOnly
                      value={generatedPassword}
                      autoComplete="off"
                      spellCheck={false}
                    />
                    <button
                      type="button"
                      className="button button-secondary"
                      onClick={() => void copyToClipboard(generatedPassword, "Contraseña")}
                    >
                      Copiar
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}

          {section === "settings" && (
            <section className="content-panel settings-panel">
              <p className="eyebrow">PROTECCIÓN DE LA BÓVEDA</p>
              <h1>Ajustes de seguridad</h1>
              <p className="section-description">
                Cambia la contraseña maestra. Tus credenciales no necesitan volver a cifrarse.
              </p>
              <form
                className="form-stack settings-form"
                onSubmit={(event) => void handlePasswordChange(event)}
              >
                <label>
                  Contraseña actual
                  <input
                    type="password"
                    autoComplete="current-password"
                    minLength={12}
                    required
                    value={currentPassword}
                    onChange={(event) => setCurrentPassword(event.target.value)}
                  />
                </label>
                <label>
                  Nueva contraseña maestra
                  <input
                    type="password"
                    autoComplete="new-password"
                    minLength={12}
                    required
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                  />
                </label>
                <p className="field-hint">
                  Utiliza al menos 12 caracteres. No se guarda en el dispositivo.
                </p>
                <button className="button button-primary" type="submit" disabled={busy}>
                  Actualizar contraseña
                </button>
              </form>
              <div className="settings-section">
                <h2>Bloqueo automático</h2>
                <label className="range-label">
                  <span>
                    Bloquear tras <strong>{inactivityMinutes} minutos</strong>
                  </span>
                  <input
                    type="range"
                    min="1"
                    max="60"
                    value={inactivityMinutes}
                    onChange={(event) => setInactivityMinutes(Number(event.target.value))}
                  />
                </label>
              </div>
              <div className="settings-section">
                <h2>Backup y restauración</h2>
                <p className="section-description">
                  El backup conserva el archivo cifrado y su envoltorio de claves.
                </p>
                <div className="settings-actions">
                  <button
                    className="button button-secondary"
                    type="button"
                    onClick={() => void handleBackup()}
                    disabled={busy}
                  >
                    Crear backup cifrado
                  </button>
                  <button
                    className="button button-secondary"
                    type="button"
                    onClick={() => void handleRestore()}
                    disabled={busy}
                  >
                    Restaurar backup
                  </button>
                </div>
              </div>
              <div className="settings-section">
                <h2>Recuperación independiente</h2>
                <p className="section-description">
                  Genera una clave que protege una copia alternativa de la DEK. La clave se debe
                  guardar fuera de este equipo.
                </p>
                <button
                  className="button button-secondary"
                  type="button"
                  onClick={() => void handleCreateRecovery()}
                  disabled={busy}
                >
                  Crear clave de recuperación
                </button>
                {recoveryGenerated && (
                  <div className="generated-result">
                    <label htmlFor="recovery-code">Clave de recuperación — guárdala ahora</label>
                    <div className="generated-value-row">
                      <input id="recovery-code" readOnly value={recoveryGenerated} />
                      <button
                        className="button button-secondary"
                        type="button"
                        onClick={() =>
                          void copyToClipboard(recoveryGenerated, "Clave de recuperación")
                        }
                      >
                        Copiar
                      </button>
                    </div>
                  </div>
                )}
              </div>
              <div className="settings-note">
                <strong>Almacenamiento cifrado</strong>
                <span>
                  Fechas, categorías, etiquetas y datos de acceso permanecen cifrados en el archivo.
                </span>
              </div>
            </section>
          )}
        </div>
      </section>

      {editorOpen && (
        <div
          className="dialog-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !busy) closeEditor();
          }}
        >
          <section
            className="dialog-card editor-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="editor-title"
          >
            <Feedback error={error} notice={notice} />
            <div className="dialog-heading">
              <div>
                <p className="eyebrow">{editingId ? "ACTUALIZAR" : "NUEVA ENTRADA"}</p>
                <h2 id="editor-title">{editingId ? "Editar credencial" : "Crear credencial"}</h2>
              </div>
              <button
                type="button"
                className="icon-button close-button"
                aria-label="Cerrar formulario"
                onClick={closeEditor}
                disabled={busy}
              >
                ×
              </button>
            </div>
            <form
              className="form-stack editor-form"
              onSubmit={(event) => void handleCredentialSubmit(event)}
            >
              <div className="form-columns">
                <label>
                  Nombre
                  <input
                    autoFocus
                    required
                    maxLength={256}
                    value={form.title}
                    onChange={(event) =>
                      setForm((value) => ({ ...value, title: event.target.value }))
                    }
                  />
                </label>
                <label>
                  Servicio o dominio
                  <input
                    maxLength={256}
                    value={form.service}
                    onChange={(event) =>
                      setForm((value) => ({ ...value, service: event.target.value }))
                    }
                  />
                </label>
                <label>
                  Usuario
                  <input
                    autoComplete="username"
                    maxLength={256}
                    value={form.username}
                    onChange={(event) =>
                      setForm((value) => ({ ...value, username: event.target.value }))
                    }
                  />
                </label>
                <label>
                  Contraseña
                  <input
                    autoComplete="new-password"
                    type="password"
                    required
                    maxLength={4096}
                    value={form.password}
                    onChange={(event) =>
                      setForm((value) => ({ ...value, password: event.target.value }))
                    }
                  />
                </label>
                <label>
                  URL
                  <input
                    type="url"
                    maxLength={2048}
                    value={form.url}
                    onChange={(event) =>
                      setForm((value) => ({ ...value, url: event.target.value }))
                    }
                  />
                </label>
                <label>
                  Categoría
                  <input
                    maxLength={256}
                    value={form.category ?? ""}
                    onChange={(event) =>
                      setForm((value) => ({ ...value, category: event.target.value || null }))
                    }
                    placeholder="Personal, trabajo…"
                  />
                </label>
              </div>
              <label>
                Etiquetas <span className="optional-label">separadas por comas</span>
                <input
                  maxLength={2048}
                  value={form.tags.join(", ")}
                  onChange={(event) =>
                    setForm((value) => ({
                      ...value,
                      tags: event.target.value.split(",").slice(0, 100),
                    }))
                  }
                  placeholder="correo, importante"
                />
              </label>
              <label>
                Notas
                <textarea
                  rows={3}
                  maxLength={65536}
                  value={form.notes}
                  onChange={(event) =>
                    setForm((value) => ({ ...value, notes: event.target.value }))
                  }
                />
              </label>
              <label className="checkbox-option">
                <input
                  type="checkbox"
                  checked={form.favorite}
                  onChange={(event) =>
                    setForm((value) => ({ ...value, favorite: event.target.checked }))
                  }
                />
                Guardar como favorito
              </label>
              <div className="dialog-actions">
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={closeEditor}
                  disabled={busy}
                >
                  Cancelar
                </button>
                <button type="submit" className="button button-primary" disabled={busy}>
                  {busy ? "Guardando…" : editingId ? "Guardar cambios" : "Guardar credencial"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {detail && (
        <div
          className="dialog-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !busy) {
              setDetail(null);
              setShowDetailPassword(false);
            }
          }}
        >
          <section
            className="dialog-card detail-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="detail-title"
          >
            <Feedback error={error} notice={notice} />
            <div className="dialog-heading">
              <div className="detail-title-block">
                <span className="credential-avatar large">{initials(detail.title)}</span>
                <div>
                  <p className="eyebrow">DETALLE DE CREDENCIAL</p>
                  <h2 id="detail-title">{detail.title}</h2>
                  <p>{detail.service || "Servicio sin indicar"}</p>
                </div>
              </div>
              <button
                type="button"
                className="icon-button close-button"
                aria-label="Cerrar detalle"
                onClick={() => {
                  setDetail(null);
                  setShowDetailPassword(false);
                }}
              >
                ×
              </button>
            </div>
            <dl className="detail-fields">
              <DetailField label="Usuario" value={detail.username} />
              <div className="detail-field">
                <dt>Contraseña</dt>
                <dd className="secret-value">
                  <span>{showDetailPassword ? detail.password : "••••••••••••"}</span>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => setShowDetailPassword((value) => !value)}
                  >
                    {showDetailPassword ? "Ocultar" : "Mostrar"}
                  </button>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => void copyToClipboard(detail.password, "Contraseña")}
                  >
                    Copiar
                  </button>
                </dd>
              </div>
              <DetailField label="URL" value={detail.url} />
              <DetailField label="Categoría" value={detail.category ?? ""} />
              <DetailField label="Etiquetas" value={detail.tags.join(", ")} />
              <DetailField label="Notas" value={detail.notes} />
              <DetailField label="Creada" value={formatDate(detail.created_at)} />
              <DetailField label="Modificada" value={formatDate(detail.updated_at)} />
            </dl>
            <div className="dialog-actions">
              <button
                type="button"
                className="button button-danger"
                onClick={() => void handleDeleteCredential(detail.id)}
                disabled={busy}
              >
                Eliminar
              </button>
              <button
                type="button"
                className="button button-secondary"
                onClick={() => void copyToClipboard(detail.username, "Usuario")}
              >
                Copiar usuario
              </button>
              <button
                type="button"
                className="button button-primary"
                onClick={() => void openEditCredential(detail.id)}
                disabled={busy}
              >
                Editar credencial
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}

function Feedback({ error, notice }: { error: string; notice: string }) {
  if (!error && !notice) return null;
  return (
    <div
      className={error ? "feedback error-feedback" : "feedback notice-feedback"}
      role={error ? "alert" : "status"}
    >
      <span>{error || notice}</span>
    </div>
  );
}

function DetailField({ label, value }: { label: string; value: string }) {
  if (!value) return null;
  return (
    <div className="detail-field">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function ToggleOption({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="checkbox-option">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      {label}
    </label>
  );
}
