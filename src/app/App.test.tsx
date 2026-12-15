import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";

vi.mock("@tauri-apps/plugin-dialog", () => ({
  open: vi.fn(),
  save: vi.fn(),
}));

vi.mock("@/services/system", () => ({
  backupVault: vi.fn(),
  changeVaultPassword: vi.fn(),
  createCredential: vi.fn(),
  createRecoveryKey: vi.fn(),
  createVault: vi.fn(),
  deleteCredential: vi.fn(),
  generatePassword: vi.fn(),
  getCredential: vi.fn(),
  listCredentials: vi.fn(),
  lockVault: vi.fn(),
  recoverVault: vi.fn(),
  restoreVault: vi.fn(),
  unlockVault: vi.fn(),
  updateCredential: vi.fn(),
}));

import {
  backupVault,
  createCredential,
  createRecoveryKey,
  createVault,
  generatePassword,
  getCredential,
  listCredentials,
  unlockVault,
  updateCredential,
} from "@/services/system";
import { save } from "@tauri-apps/plugin-dialog";

const summary = {
  id: "0123456789abcdef0123456789abcdef",
  title: "Correo",
  service: "mail.example",
  username: "user@example.test",
  category: "Personal",
  tags: ["correo"],
  updated_at: 1_700_000_000_000,
  favorite: false,
};

const detail = {
  ...summary,
  password: "secreto-demo-123",
  url: "https://mail.example",
  notes: "nota privada",
  created_at: 1_690_000_000_000,
};

describe("App (Fase 4)", () => {
  afterEach(cleanup);

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(listCredentials).mockResolvedValue([]);
    vi.mocked(createVault).mockResolvedValue();
    vi.mocked(createCredential).mockResolvedValue(summary);
    vi.mocked(updateCredential).mockResolvedValue({ ...summary, favorite: true });
    vi.mocked(getCredential).mockResolvedValue(detail);
    vi.mocked(generatePassword).mockResolvedValue("G3nerada-segura!");
    vi.mocked(save).mockResolvedValue("/tmp/pretorian-backup.vault");
    vi.mocked(createRecoveryKey).mockResolvedValue("A".repeat(52));
  });

  it("valida la longitud mínima antes de solicitar crear una bóveda", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByLabelText("Archivo de bóveda"), "/tmp/prueba.vault");
    await user.type(screen.getByLabelText("Contraseña maestra"), "corta");
    await user.click(screen.getByRole("button", { name: "Crear bóveda segura" }));
    expect(createVault).not.toHaveBeenCalled();
  });

  it("muestra errores de creación sin avanzar a la bóveda", async () => {
    const user = userEvent.setup();
    vi.mocked(createVault).mockRejectedValueOnce("ya existe un archivo en esa ubicación");
    render(<App />);
    await user.type(screen.getByLabelText("Archivo de bóveda"), "/tmp/prueba.vault");
    await user.type(screen.getByLabelText("Contraseña maestra"), "clave maestra de prueba");
    await user.click(screen.getByRole("button", { name: "Crear bóveda segura" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("ya existe un archivo");
    expect(screen.getByRole("heading", { name: /tus claves/i })).toBeInTheDocument();
  });

  it("desbloquea un archivo existente", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Abrir existente" }));
    await user.type(screen.getByLabelText("Archivo de bóveda"), "/tmp/existente.vault");
    await user.type(screen.getByLabelText("Contraseña maestra"), "clave maestra de prueba");
    await user.click(screen.getByRole("button", { name: "Desbloquear bóveda" }));
    expect(await screen.findByRole("heading", { name: "Credenciales" })).toBeInTheDocument();
    expect(unlockVault).toHaveBeenCalledWith("/tmp/existente.vault", "clave maestra de prueba");
  });

  it("crea la bóveda e inicia el dashboard vacío", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByLabelText("Archivo de bóveda"), "/tmp/prueba.vault");
    await user.type(screen.getByLabelText("Contraseña maestra"), "clave maestra de prueba");
    await user.click(screen.getByRole("button", { name: "Crear bóveda segura" }));
    expect(await screen.findByRole("heading", { name: "Credenciales" })).toBeInTheDocument();
    expect(createVault).toHaveBeenCalledWith("/tmp/prueba.vault", "clave maestra de prueba");
    expect(listCredentials).toHaveBeenCalledOnce();
  });

  it("guarda los datos de credencial y no enseña la contraseña en el listado", async () => {
    const user = userEvent.setup();
    vi.mocked(listCredentials).mockResolvedValueOnce([]).mockResolvedValueOnce([summary]);
    render(<App />);
    await user.type(screen.getByLabelText("Archivo de bóveda"), "/tmp/prueba.vault");
    await user.type(screen.getByLabelText("Contraseña maestra"), "clave maestra de prueba");
    await user.click(screen.getByRole("button", { name: "Crear bóveda segura" }));
    await user.click(await screen.findByRole("button", { name: /nueva credencial/i }));

    await user.type(screen.getByLabelText("Nombre"), "Correo");
    await user.type(screen.getByLabelText("Servicio o dominio"), "mail.example");
    await user.type(screen.getByLabelText("Usuario"), "user@example.test");
    await user.type(screen.getByLabelText("Contraseña", { selector: "input" }), "secreto-demo-123");
    await user.click(screen.getByRole("button", { name: "Guardar credencial" }));

    expect(createCredential).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Correo",
        password: "secreto-demo-123",
        category: null,
      }),
    );
    expect(await screen.findByRole("button", { name: "Ver Correo" })).toBeInTheDocument();
    expect(screen.queryByText("secreto-demo-123")).not.toBeInTheDocument();
  });

  it("mantiene la contraseña oculta hasta una acción explícita en el detalle", async () => {
    const user = userEvent.setup();
    vi.mocked(listCredentials).mockResolvedValue([summary]);
    render(<App />);
    await user.type(screen.getByLabelText("Archivo de bóveda"), "/tmp/prueba.vault");
    await user.type(screen.getByLabelText("Contraseña maestra"), "clave maestra de prueba");
    await user.click(screen.getByRole("button", { name: "Crear bóveda segura" }));
    await user.click(await screen.findByRole("button", { name: "Ver Correo" }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).queryByText("secreto-demo-123")).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Mostrar" }));
    expect(within(dialog).getByText("secreto-demo-123")).toBeInTheDocument();
    expect(getCredential).toHaveBeenCalledWith(summary.id);
  });

  it("busca por servicio y permite marcar una credencial como favorita", async () => {
    const user = userEvent.setup();
    vi.mocked(listCredentials).mockResolvedValue([summary]);
    render(<App />);
    await user.type(screen.getByLabelText("Archivo de bóveda"), "/tmp/prueba.vault");
    await user.type(screen.getByLabelText("Contraseña maestra"), "clave maestra de prueba");
    await user.click(screen.getByRole("button", { name: "Crear bóveda segura" }));

    await user.type(screen.getByRole("textbox", { name: "Buscar credenciales" }), "inexistente");
    expect(screen.getByText("No encontramos coincidencias")).toBeInTheDocument();
    await user.clear(screen.getByRole("textbox", { name: "Buscar credenciales" }));
    await user.click(screen.getByRole("button", { name: "Marcar Correo como favorito" }));
    expect(updateCredential).toHaveBeenCalledWith(
      summary.id,
      expect.objectContaining({ favorite: true, password: detail.password }),
    );
  });

  it("genera una contraseña con el backend y no guarda datos en storage web", async () => {
    const user = userEvent.setup();
    const storageSpy = vi.spyOn(Storage.prototype, "setItem");
    render(<App />);
    await user.type(screen.getByLabelText("Archivo de bóveda"), "/tmp/prueba.vault");
    await user.type(screen.getByLabelText("Contraseña maestra"), "clave maestra de prueba");
    await user.click(screen.getByRole("button", { name: "Crear bóveda segura" }));
    await user.click(await screen.findByRole("button", { name: "Generador" }));
    await user.click(screen.getByRole("button", { name: "Generar contraseña" }));
    expect(await screen.findByDisplayValue("G3nerada-segura!")).toBeInTheDocument();
    await waitFor(() =>
      expect(generatePassword).toHaveBeenCalledWith(
        expect.objectContaining({ length: 20, uppercase: true, excludeAmbiguous: true }),
      ),
    );
    expect(storageSpy).not.toHaveBeenCalled();
  });

  it("acepta cambios del campo de longitud del generador", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByLabelText("Archivo de bóveda"), "/tmp/prueba.vault");
    await user.type(screen.getByLabelText("Contraseña maestra"), "clave maestra de prueba");
    await user.click(screen.getByRole("button", { name: "Crear bóveda segura" }));
    await user.click(await screen.findByRole("button", { name: "Generador" }));
    fireEvent.change(screen.getByRole("slider"), { target: { value: "32" } });
    expect(screen.getByText("32 caracteres")).toBeInTheDocument();
  });

  it("invoca el comando de backup con la ruta elegida", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByLabelText("Archivo de bóveda"), "/tmp/prueba.vault");
    await user.type(screen.getByLabelText("Contraseña maestra"), "clave maestra de prueba");
    await user.click(screen.getByRole("button", { name: "Crear bóveda segura" }));
    await user.click(await screen.findByRole("button", { name: "Ajustes" }));
    await user.click(screen.getByRole("button", { name: "Crear backup cifrado" }));

    await waitFor(() => {
      expect(backupVault).toHaveBeenCalledWith("/tmp/pretorian-backup.vault");
    });
    expect(await screen.findByText("Backup cifrado creado correctamente.")).toBeInTheDocument();
  });

  it("genera la clave de recuperación sin invocar el comando de backup", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByLabelText("Archivo de bóveda"), "/tmp/prueba.vault");
    await user.type(screen.getByLabelText("Contraseña maestra"), "clave maestra de prueba");
    await user.click(screen.getByRole("button", { name: "Crear bóveda segura" }));
    await user.click(await screen.findByRole("button", { name: "Ajustes" }));
    await user.click(screen.getByRole("button", { name: "Crear clave de recuperación" }));

    expect(await screen.findByDisplayValue("A".repeat(52))).toBeInTheDocument();
    expect(createRecoveryKey).toHaveBeenCalledOnce();
    expect(backupVault).not.toHaveBeenCalled();
  });
});
