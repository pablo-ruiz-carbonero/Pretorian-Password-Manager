import type { FormEvent, Dispatch, SetStateAction } from "react";
import type { CredentialInput } from "@/services/system";
import { Feedback } from "./Feedback";

interface CredentialEditorDialogProps {
  form: CredentialInput;
  editing: boolean;
  busy: boolean;
  error: string;
  notice: string;
  onFormChange: Dispatch<SetStateAction<CredentialInput>>;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onClose: () => void;
}

export function CredentialEditorDialog({
  form,
  editing,
  busy,
  error,
  notice,
  onFormChange,
  onSubmit,
  onClose,
}: CredentialEditorDialogProps) {
  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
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
            <p className="eyebrow">{editing ? "ACTUALIZAR" : "NUEVA ENTRADA"}</p>
            <h2 id="editor-title">{editing ? "Editar credencial" : "Crear credencial"}</h2>
          </div>
          <button
            type="button"
            className="icon-button close-button"
            aria-label="Cerrar formulario"
            onClick={onClose}
            disabled={busy}
          >
            ×
          </button>
        </div>
        <form className="form-stack editor-form" onSubmit={onSubmit}>
          <div className="form-columns">
            <label>
              Nombre
              <input
                autoFocus
                required
                maxLength={256}
                value={form.title}
                onChange={(event) =>
                  onFormChange((value) => ({ ...value, title: event.target.value }))
                }
              />
            </label>
            <label>
              Servicio o dominio
              <input
                maxLength={256}
                value={form.service}
                onChange={(event) =>
                  onFormChange((value) => ({ ...value, service: event.target.value }))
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
                  onFormChange((value) => ({ ...value, username: event.target.value }))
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
                  onFormChange((value) => ({ ...value, password: event.target.value }))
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
                  onFormChange((value) => ({ ...value, url: event.target.value }))
                }
              />
            </label>
            <label>
              Categoría
              <input
                maxLength={256}
                value={form.category ?? ""}
                onChange={(event) =>
                  onFormChange((value) => ({ ...value, category: event.target.value || null }))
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
                onFormChange((value) => ({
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
                onFormChange((value) => ({ ...value, notes: event.target.value }))
              }
            />
          </label>
          <label className="checkbox-option">
            <input
              type="checkbox"
              checked={form.favorite}
              onChange={(event) =>
                onFormChange((value) => ({ ...value, favorite: event.target.checked }))
              }
            />
            Guardar como favorito
          </label>
          <div className="dialog-actions">
            <button
              type="button"
              className="button button-secondary"
              onClick={onClose}
              disabled={busy}
            >
              Cancelar
            </button>
            <button type="submit" className="button button-primary" disabled={busy}>
              {busy ? "Guardando…" : editing ? "Guardar cambios" : "Guardar credencial"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
