import type { CredentialSummary } from "@/services/system";
import { initials } from "@/app/utils";
import { ArrowUpRight, KeyRound, Plus, Search, Star } from "lucide-react";

interface CredentialsScreenProps {
  credentials: CredentialSummary[];
  visibleCredentials: CredentialSummary[];
  categories: string[];
  query: string;
  categoryFilter: string;
  favoritesOnly: boolean;
  busy: boolean;
  onQueryChange: (query: string) => void;
  onCategoryChange: (category: string) => void;
  onFavoritesChange: () => void;
  onCreate: () => void;
  onOpen: (id: string) => void;
  onToggleFavorite: (credential: CredentialSummary) => void;
}

// Filtering stays in the app controller; this screen only renders the results.
export function CredentialsScreen({
  credentials,
  visibleCredentials,
  categories,
  query,
  categoryFilter,
  favoritesOnly,
  busy,
  onQueryChange,
  onCategoryChange,
  onFavoritesChange,
  onCreate,
  onOpen,
  onToggleFavorite,
}: CredentialsScreenProps) {
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">TU COLECCIÓN</p>
          <h1>Credenciales</h1>
        </div>
        <div className="collection-total">
          <strong>{credentials.length.toString().padStart(2, "0")}</strong>
          <span>guardadas</span>
        </div>
      </div>
      <div className="toolbar">
        <label className="search-field">
          <Search size={18} aria-hidden="true" />
          <span className="sr-only">Buscar credenciales</span>
          <input
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder="Buscar por nombre, servicio o usuario"
            aria-label="Buscar credenciales"
          />
        </label>
        <label className="select-field">
          <span className="sr-only">Filtrar por categoría</span>
          <select value={categoryFilter} onChange={(event) => onCategoryChange(event.target.value)}>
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
          className={favoritesOnly ? "button button-filter selected" : "button button-filter"}
          aria-pressed={favoritesOnly}
          onClick={onFavoritesChange}
        >
          <Star size={16} fill={favoritesOnly ? "currentColor" : "none"} aria-hidden="true" />{" "}
          Favoritos
        </button>
      </div>

      {visibleCredentials.length === 0 ? (
        <div className="empty-state">
          <span className="empty-icon" aria-hidden="true">
            <KeyRound size={32} />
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
              onClick={onCreate}
              disabled={busy}
              type="button"
            >
              <Plus size={18} aria-hidden="true" /> Crear credencial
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
                onClick={() => onOpen(credential.id)}
                aria-label={`Ver ${credential.title}`}
              >
                <span className="credential-avatar">{initials(credential.title)}</span>
                <span className="credential-copy">
                  <strong>{credential.title}</strong>
                  <span>{credential.service || "Sin servicio indicado"}</span>
                </span>
                <span className="credential-arrow" aria-hidden="true">
                  <ArrowUpRight size={18} />
                </span>
              </button>
              <div className="credential-card-meta">
                <span className="username-preview">{credential.username || "Sin usuario"}</span>
                <button
                  type="button"
                  className={
                    credential.favorite ? "icon-button favorite active" : "icon-button favorite"
                  }
                  aria-label={
                    credential.favorite
                      ? `Quitar ${credential.title} de favoritos`
                      : `Marcar ${credential.title} como favorito`
                  }
                  aria-pressed={credential.favorite}
                  onClick={() => onToggleFavorite(credential)}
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
  );
}
