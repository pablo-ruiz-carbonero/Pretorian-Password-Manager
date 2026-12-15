import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";

export default tseslint.config(
  { ignores: ["dist", "src-tauri/target", "src-tauri/gen", "node_modules"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: { globals: globals.browser },
    plugins: { "react-hooks": reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      // Regla del proyecto (spec §9.3): nada de secretos en almacenamiento web ni consola.
      "no-restricted-globals": ["error", "localStorage", "sessionStorage"],
      "no-restricted-properties": [
        "error",
        { object: "window", property: "localStorage" },
        { object: "window", property: "sessionStorage" },
        {
          object: "Math",
          property: "random",
          message: "Usa el CSPRNG de Rust para secretos (spec §8.3).",
        },
        {
          object: "console",
          property: "log",
          message: "No registrar datos en consola (spec §4.2).",
        },
      ],
    },
  },
  { files: ["*.config.{js,ts}"], languageOptions: { globals: globals.node } },
);
