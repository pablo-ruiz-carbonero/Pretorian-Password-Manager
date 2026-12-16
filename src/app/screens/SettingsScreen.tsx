import type { FormEvent } from "react";

interface SettingsScreenProps {
  currentPassword: string;
  newPassword: string;
  inactivityMinutes: number;
  recoveryGenerated: string;
  busy: boolean;
  onCurrentPasswordChange: (password: string) => void;
  onNewPasswordChange: (password: string) => void;
  onInactivityChange: (minutes: number) => void;
  onPasswordChange: (event: FormEvent<HTMLFormElement>) => void;
  onBackup: () => void;
  onRestore: () => void;
  onCreateRecovery: () => void;
  onCopy: (value: string, label: string) => void;
}

export function SettingsScreen({
  currentPassword,
  newPassword,
  inactivityMinutes,
  recoveryGenerated,
  busy,
  onCurrentPasswordChange,
  onNewPasswordChange,
  onInactivityChange,
  onPasswordChange,
  onBackup,
  onRestore,
  onCreateRecovery,
  onCopy,
}: SettingsScreenProps) {
  return (
    <section className="content-panel settings-panel">
      <p className="eyebrow">PROTECCIÓN DE LA BÓVEDA</p>
      <h1>Ajustes de seguridad</h1>
      <p className="section-description">
        Cambia la contraseña maestra. Tus credenciales no necesitan volver a cifrarse.
      </p>
      <form className="form-stack settings-form" onSubmit={onPasswordChange}>
        <label>
          Contraseña actual
          <input
            type="password"
            autoComplete="current-password"
            minLength={12}
            required
            value={currentPassword}
            onChange={(event) => onCurrentPasswordChange(event.target.value)}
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
            onChange={(event) => onNewPasswordChange(event.target.value)}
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
            onChange={(event) => onInactivityChange(Number(event.target.value))}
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
            onClick={onBackup}
            disabled={busy}
          >
            Crear backup cifrado
          </button>
          <button
            className="button button-secondary"
            type="button"
            onClick={onRestore}
            disabled={busy}
          >
            Restaurar backup
          </button>
        </div>
      </div>
      <div className="settings-section">
        <h2>Recuperación independiente</h2>
        <p className="section-description">
          Genera una clave que protege una copia alternativa de la DEK. La clave se debe guardar
          fuera de este equipo.
        </p>
        <button
          className="button button-secondary"
          type="button"
          onClick={onCreateRecovery}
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
                onClick={() => onCopy(recoveryGenerated, "Clave de recuperación")}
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
  );
}
