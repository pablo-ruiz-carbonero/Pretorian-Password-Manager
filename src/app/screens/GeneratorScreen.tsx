import { useState, type FormEvent } from "react";
import type { PasswordOptions } from "@/services/system";
import { ToggleOption } from "../components/ToggleOption";
import { Eye, EyeOff } from "lucide-react";

interface GeneratorScreenProps {
  options: PasswordOptions;
  generatedPassword: string;
  busy: boolean;
  onOptionsChange: (options: PasswordOptions) => void;
  onGenerate: (event: FormEvent<HTMLFormElement>) => void;
  onCopy: (value: string, label: string) => void;
}

export function GeneratorScreen({
  options,
  generatedPassword,
  busy,
  onOptionsChange,
  onGenerate,
  onCopy,
}: GeneratorScreenProps) {
  function updateOption<Key extends keyof PasswordOptions>(key: Key, value: PasswordOptions[Key]) {
    onOptionsChange({ ...options, [key]: value });
  }

  const [showPassword, setShowPassword] = useState(false);
  return (
    <section className="content-panel generator-panel">
      <p className="eyebrow">ALEATORIEDAD DEL SISTEMA</p>
      <h1>Generador de contraseñas</h1>
      <p className="section-description">
        Crea una clave aleatoria de forma local con el generador criptográfico del sistema.
      </p>
      <form
        className="generator-form"
        onSubmit={(event) => {
          setShowPassword(false);
          onGenerate(event);
        }}
      >
        <label className="range-label">
          <span>
            Longitud <strong>{options.length} caracteres</strong>
          </span>
          <input
            type="range"
            min="8"
            max="64"
            value={options.length}
            onChange={(event) => updateOption("length", Number(event.target.value))}
          />
        </label>
        <div className="option-grid">
          <ToggleOption
            checked={options.uppercase}
            label="Mayúsculas"
            onChange={(value) => updateOption("uppercase", value)}
          />
          <ToggleOption
            checked={options.lowercase}
            label="Minúsculas"
            onChange={(value) => updateOption("lowercase", value)}
          />
          <ToggleOption
            checked={options.digits}
            label="Números"
            onChange={(value) => updateOption("digits", value)}
          />
          <ToggleOption
            checked={options.symbols}
            label="Símbolos"
            onChange={(value) => updateOption("symbols", value)}
          />
          <ToggleOption
            checked={options.excludeAmbiguous}
            label="Excluir caracteres ambiguos"
            onChange={(value) => updateOption("excludeAmbiguous", value)}
          />
        </div>
        <button className="button button-primary" type="submit" disabled={busy}>
          {busy ? "Generando…" : "Generar contraseña"}
        </button>
      </form>
      {generatedPassword && (
        <div className="generated-value-row">
          <input
            id="generated-password"
            type={showPassword ? "text" : "password"}
            readOnly
            value={generatedPassword}
            autoComplete="off"
            spellCheck={false}
          />
          <button
            type="button"
            className="button button-secondary"
            aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
            title={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
            onClick={() => setShowPassword((visible) => !visible)}
          >
            {showPassword ? (
              <EyeOff size={16} aria-hidden="true" />
            ) : (
              <Eye size={16} aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            className="button button-secondary"
            onClick={() => onCopy(generatedPassword, "Contraseña")}
          >
            Copiar
          </button>
        </div>
      )}
    </section>
  );
}
