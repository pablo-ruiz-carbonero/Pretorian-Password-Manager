import type { Credential } from "@/services/system";
import { DetailField } from "./DetailField";
import { Feedback } from "./Feedback";
import { formatDate, initials } from "@/app/utils";

interface CredentialDetailDialogProps {
  credential: Credential;
  showPassword: boolean;
  busy: boolean;
  error: string;
  notice: string;
  onClose: () => void;
  onTogglePassword: () => void;
  onCopy: (value: string, label: string) => void;
  onDelete: (id: string) => void;
  onEdit: (id: string) => void;
}

export function CredentialDetailDialog({
  credential,
  showPassword,
  busy,
  error,
  notice,
  onClose,
  onTogglePassword,
  onCopy,
  onDelete,
  onEdit,
}: CredentialDetailDialogProps) {
  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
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
            <span className="credential-avatar large">{initials(credential.title)}</span>
            <div>
              <p className="eyebrow">DETALLE DE CREDENCIAL</p>
              <h2 id="detail-title">{credential.title}</h2>
              <p>{credential.service || "Servicio sin indicar"}</p>
            </div>
          </div>
          <button
            type="button"
            className="icon-button close-button"
            aria-label="Cerrar detalle"
            onClick={onClose}
          >
            ×
          </button>
        </div>
        <dl className="detail-fields">
          <DetailField label="Usuario" value={credential.username} />
          <div className="detail-field">
            <dt>Contraseña</dt>
            <dd className="secret-value">
              <span>{showPassword ? credential.password : "••••••••••••"}</span>
              <button type="button" className="text-button" onClick={onTogglePassword}>
                {showPassword ? "Ocultar" : "Mostrar"}
              </button>
              <button
                type="button"
                className="text-button"
                onClick={() => onCopy(credential.password, "Contraseña")}
              >
                Copiar
              </button>
            </dd>
          </div>
          <DetailField label="URL" value={credential.url} />
          <DetailField label="Categoría" value={credential.category ?? ""} />
          <DetailField label="Etiquetas" value={credential.tags.join(", ")} />
          <DetailField label="Notas" value={credential.notes} />
          <DetailField label="Creada" value={formatDate(credential.created_at)} />
          <DetailField label="Modificada" value={formatDate(credential.updated_at)} />
        </dl>
        <div className="dialog-actions">
          <button
            type="button"
            className="button button-danger"
            onClick={() => onDelete(credential.id)}
            disabled={busy}
          >
            Eliminar
          </button>
          <button
            type="button"
            className="button button-secondary"
            onClick={() => onCopy(credential.username, "Usuario")}
          >
            Copiar usuario
          </button>
          <button
            type="button"
            className="button button-primary"
            onClick={() => onEdit(credential.id)}
            disabled={busy}
          >
            Editar credencial
          </button>
        </div>
      </section>
    </div>
  );
}
