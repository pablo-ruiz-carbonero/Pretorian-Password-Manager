import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { App } from "./App";

vi.mock("@/services/system", () => ({
  getAppInfo: vi.fn(),
}));
import { getAppInfo } from "@/services/system";

describe("App (Fase 0)", () => {
  it("muestra la información devuelta por el backend", async () => {
    vi.mocked(getAppInfo).mockResolvedValue({ name: "pretorian", version: "0.0.1" });
    render(<App />);
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Backend Rust conectado: pretorian v0.0.1",
    );
  });

  it("muestra un error comprensible si el backend falla", async () => {
    vi.mocked(getAppInfo).mockRejectedValue(new Error("fallo"));
    render(<App />);
    expect(await screen.findByText("No se pudo conectar con el backend.")).toBeInTheDocument();
  });

  it("no usa almacenamiento web local", () => {
    const spy = vi.spyOn(Storage.prototype, "setItem");
    render(<App />);
    expect(spy).not.toHaveBeenCalled();
  });
});
