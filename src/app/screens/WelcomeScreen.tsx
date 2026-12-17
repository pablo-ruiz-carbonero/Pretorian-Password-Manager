import { useState, type FormEvent } from "react";
import type { VaultMode } from "@/app/types";
import { Feedback } from "../components/Feedback";
import logo from "../../assets/img/pretorin_logo_trans.png";
import { Folder } from "lucide-react";

interface WelcomeScreenProps {
  vaultMode: VaultMode;
  vaultPath: string;
  masterPassword: string;
  recoveryCode: string;
  recoveryFileSelected: boolean;
  busy: boolean;
  error: string;
  notice: string;
  onModeChange: (mode: VaultMode) => void;
  onMasterPasswordChange: (password: string) => void;
  onRecoveryCodeChange: (code: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onChoosePath: () => void;
}

// Keep vault creation, unlock, and recovery in one dedicated entry screen.
export function WelcomeScreen({
  vaultMode,
  vaultPath,
  masterPassword,
  recoveryCode,
  recoveryFileSelected,
  busy,
  error,
  notice,
  onModeChange,
  onMasterPasswordChange,
  onRecoveryCodeChange,
  onSubmit,
  onChoosePath,
}: WelcomeScreenProps) {
  const [guideStep, setGuideStep] = useState<number | null>(null);

  function changeMode(mode: VaultMode) {
    setGuideStep(null);
    onModeChange(mode);
  }

  return (
    <main className="welcome-shell">
      <section className="welcome-card" aria-labelledby="welcome-title">
        <div className="brand-lockup">
          <img src={logo} alt="Pretorian" className="brand-logo" />
        </div>
        <p className="eyebrow">Tu gestor de contraseñas, seguro y compacto.</p>
        <h1 id="welcome-title">Pretorian</h1>
        <p className="welcome-copy">Seleccione la acción que desea realizar.</p>

        <div className="segmented-control" aria-label="Acción de bóveda">
          <button
            type="button"
            className={vaultMode === "unlock" ? "selected" : ""}
            onClick={() => changeMode("unlock")}
          >
            Abrir existente
          </button>
          <button
            type="button"
            className={vaultMode === "create" ? "selected" : ""}
            onClick={() => changeMode("create")}
          >
            Crear bóveda
          </button>
          <button
            type="button"
            className={vaultMode === "recover" ? "selected" : ""}
            onClick={() => changeMode("recover")}
          >
            Recuperar
          </button>
        </div>

        {vaultMode === "create" && (
          <button
            type="button"
            className="text-button create-guide-trigger"
            onClick={() => setGuideStep(0)}
          >
            <p className="field-hint-guide">¿Es tu primera vez? Ver guía paso a paso</p>
          </button>
        )}

        <form className="form-stack" onSubmit={onSubmit}>
          <label>
            {vaultMode === "create"
              ? "Ubicación de la nueva bóveda"
              : vaultMode === "recover"
                ? "Archivo de bóveda que quieres recuperar"
                : "Archivo de bóveda"}
            <div className="path-input-row">
              <input
                autoComplete="off"
                required
                readOnly
                value={vaultPath}
                placeholder={
                  vaultMode === "create" ? "Se guardará en Documentos" : "Elige el archivo .vault"
                }
                aria-describedby="vault-path-help"
              />
              <button
                type="button"
                className="button button-secondary"
                aria-label={vaultMode === "create" ? "Elegir carpeta" : "Elegir archivo"}
                onClick={onChoosePath}
              >
                <Folder size={16} />
              </button>
            </div>
          </label>
          <p className="field-hint" id="vault-path-help">
            {vaultMode === "create"
              ? "Por defecto se usará la carpeta Documentos de tu sistema. Puedes elegir otra carpeta; Pretorian creará allí pretorian.vault."
              : "Selecciona el archivo .vault desde el explorador."}
          </p>
          {vaultMode === "recover" ? (
            recoveryFileSelected ? (
              <>
                <p className="field-hint recovery-file-confirmation" role="status">
                  Estructura de bóveda Pretorian reconocida. Introduce la clave de recuperación para
                  continuar.
                </p>
                <label>
                  Clave de recuperación
                  <input
                    autoComplete="off"
                    required
                    value={recoveryCode}
                    onChange={(event) => onRecoveryCodeChange(event.target.value)}
                    placeholder="52 caracteres A-Z o 2-7"
                  />
                </label>
              </>
            ) : (
              <p className="field-hint">
                Primero selecciona el archivo de la bóveda. Después aparecerá el campo para la clave
                de recuperación.
              </p>
            )
          ) : (
            <label>
              Contraseña maestra
              <input
                autoComplete="new-password"
                required
                minLength={12}
                type="password"
                value={masterPassword}
                onChange={(event) => {
                  event.target.setCustomValidity("");
                  onMasterPasswordChange(event.target.value);
                }}
                onInvalid={(event) => {
                  const input = event.currentTarget;

                  if (input.validity.valueMissing) {
                    input.setCustomValidity("Debes introducir una contraseña maestra.");
                  } else if (input.validity.tooShort) {
                    input.setCustomValidity("La contraseña debe tener al menos 12 caracteres.");
                  }
                }}
                placeholder="************"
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

      {guideStep !== null && (
        <div className="dialog-backdrop guide-backdrop">
          <section
            className="dialog-card create-guide"
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-guide-title"
          >
            <div className="dialog-heading">
              <div>
                <p className="eyebrow">PRIMERA CONFIGURACIÓN · PASO {guideStep + 1} DE 3</p>
                <h2 id="create-guide-title">
                  {guideStep === 0
                    ? "Elige dónde guardar la bóveda"
                    : guideStep === 1
                      ? "Crea una contraseña maestra segura"
                      : "Guarda la ruta para volver a abrirla"}
                </h2>
              </div>
              <button
                type="button"
                className="icon-button close-button"
                aria-label="Cerrar guía"
                onClick={() => setGuideStep(null)}
              >
                ×
              </button>
            </div>
            {guideStep === 0 ? (
              <div className="guide-step-content">
                <p>
                  La bóveda es el archivo cifrado que contiene tus credenciales. Por defecto
                  proponemos <strong>Documentos</strong>; el sistema elegirá la carpeta correcta
                  para tu idioma y equipo.
                </p>
                <p>
                  Puedes dejar esa ubicación o pulsar <strong>Elegir carpeta</strong> para guardarla
                  en otro sitio. No la guardes en una carpeta temporal.
                </p>
              </div>
            ) : guideStep === 1 ? (
              <div className="guide-step-content">
                <p>
                  La contraseña maestra cifra la bóveda y debe tener al menos{" "}
                  <strong>12 caracteres</strong>. Elige una frase larga que puedas recordar.
                </p>
                <p className="guide-warning">
                  Pretorian no puede recuperar esta contraseña. Anótala y guárdala en un lugar
                  seguro, separado del dispositivo.
                </p>
              </div>
            ) : (
              <div className="guide-step-content">
                <p>
                  Al crear la bóveda entrarás en la aplicación. Cuando vuelvas a abrir Pretorian,
                  selecciona <strong>Abrir existente</strong>, elige el archivo{" "}
                  <strong>pretorian.vault</strong> y escribe tu contraseña maestra.
                </p>
                <p>
                  También puedes crear una clave de recuperación desde Ajustes y guardarla por
                  separado.
                </p>
              </div>
            )}
            <div className="dialog-actions">
              <button
                type="button"
                className="button button-secondary"
                onClick={() =>
                  setGuideStep((step) => (step === null ? null : Math.max(0, step - 1)))
                }
                disabled={guideStep === 0}
              >
                Anterior
              </button>
              <button
                type="button"
                className="button button-primary"
                onClick={() =>
                  setGuideStep((step) => (step !== null && step < 2 ? step + 1 : null))
                }
              >
                {guideStep === 2 ? "Entendido" : "Siguiente"}
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
