import type { Section } from "@/app/types";
import logo from "@/assets/img/pretorin_logo_trans.png";
import { KeyRound, Lock, Settings, Sparkles } from "lucide-react";

interface SidebarProps {
  section: Section;
  credentialCount: number;
  busy: boolean;
  onSectionChange: (section: Section) => void;
  onLock: () => void;
}

export function Sidebar({ section, credentialCount, busy, onSectionChange, onLock }: SidebarProps) {
  return (
    <aside className="sidebar">
      <div className="brand-lockup sidebar-brand">
        <button
          type="button"
          className="brand-home-btn"
          onClick={() => onSectionChange("credentials")}
          aria-label="Ir a Credenciales"
          title="Ir a Credenciales"
        >
          <img src={logo} alt="Pretorian" className="brand-logo" />
        </button>
      </div>

      <hr className="sidebar-divider" />

      <nav className="main-nav" aria-label="Secciones principales">
        <button
          type="button"
          className={section === "credentials" ? "nav-item active" : "nav-item"}
          onClick={() => onSectionChange("credentials")}
        >
          <KeyRound className="nav-icon" size={15} strokeWidth={1.9} aria-hidden="true" />
          <span>Credenciales</span>
          <span key={credentialCount} className="nav-count">
            {credentialCount}
          </span>
        </button>

        <button
          type="button"
          className={section === "generator" ? "nav-item active" : "nav-item"}
          onClick={() => onSectionChange("generator")}
        >
          <Sparkles className="nav-icon" size={15} strokeWidth={1.9} aria-hidden="true" />
          <span>Generador</span>
        </button>
      </nav>

      <div className="sidebar-bottom">
        <button
          type="button"
          className={section === "settings" ? "nav-item active" : "nav-item"}
          onClick={() => onSectionChange("settings")}
        >
          <Settings
            className="nav-icon nav-icon--gear"
            size={15}
            strokeWidth={1.9}
            aria-hidden="true"
          />
          <span>Ajustes</span>
        </button>

        <button type="button" className="nav-item lock-item" onClick={onLock} disabled={busy}>
          <Lock
            className="nav-icon nav-icon--lock"
            size={15}
            strokeWidth={1.9}
            aria-hidden="true"
          />
          <span>Bloquear bóveda</span>
        </button>

        <p className="offline-label">
          <span className="status-dot" />{" "}
          <span className="offline-text">Almacenamiento local · Sin conexión</span>
        </p>
      </div>
    </aside>
  );
}
