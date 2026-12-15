import { useEffect, useState } from "react";
import { getAppInfo, type AppInfo } from "@/services/system";

type Status = { kind: "loading" } | { kind: "ready"; info: AppInfo } | { kind: "error" };

export function App() {
  const [status, setStatus] = useState<Status>({ kind: "loading" });

  useEffect(() => {
    let active = true;
    getAppInfo()
      .then((info) => active && setStatus({ kind: "ready", info }))
      .catch(() => active && setStatus({ kind: "error" }));
    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="flex min-h-screen items-center justify-center p-8">
      <section className="w-full max-w-md rounded-lg border border-border bg-card p-6">
        <h1 className="text-2xl font-semibold">Pretorian</h1>
        <p className="mt-1 text-sm text-muted-foreground">Gestor de contraseñas local y offline.</p>
        <p className="mt-6 text-sm" role="status">
          {status.kind === "loading" && "Conectando con el backend…"}
          {status.kind === "ready" &&
            `Backend Rust conectado: ${status.info.name} v${status.info.version}`}
          {status.kind === "error" && "No se pudo conectar con el backend."}
        </p>
      </section>
    </main>
  );
}
