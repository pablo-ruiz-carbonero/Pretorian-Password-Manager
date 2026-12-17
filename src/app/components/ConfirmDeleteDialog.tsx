import { useEffect, useRef } from "react";
import { Trash2, TriangleAlert } from "lucide-react";
import { Feedback } from "./Feedback";

interface ConfirmDeleteDialogProps {
  title: string;
  busy: boolean;
  error: string;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmDeleteDialog({
  title,
  busy,
  error,
  onCancel,
  onConfirm,
}: ConfirmDeleteDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className="confirm-dialog"
      role="alertdialog"
      aria-labelledby="confirm-delete-title"
      aria-describedby="confirm-delete-description"
      onKeyDown={(event) => {
        if (event.key === "Escape") event.stopPropagation();
      }}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onCancel();
      }}
      onClose={(event) => {
        // Sincroniza el estado si el navegador cierra el diálogo por su cuenta
        if (!event.currentTarget.open) onCancel();
      }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onCancel();
      }}
    >
      <div className="confirm-dialog-body">
        <TriangleAlert className="confirm-dialog-icon" size={32} aria-hidden="true" />
        <h2 id="confirm-delete-title">¿Eliminar credencial?</h2>
        <p id="confirm-delete-description">
          Vas a eliminar <strong>{title}</strong>. Esta acción no se puede deshacer.
        </p>
        <Feedback error={error} notice="" />
        <div className="dialog-actions">
          {/* Cancelar va primero para que reciba el foco al abrir */}
          <button
            type="button"
            className="button button-secondary"
            onClick={onCancel}
            disabled={busy}
          >
            Cancelar
          </button>
          <button
            type="button"
            className="button button-danger"
            onClick={onConfirm}
            disabled={busy}
          >
            <Trash2 size={16} aria-hidden="true" />
            {busy ? "Eliminando…" : "Eliminar"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
