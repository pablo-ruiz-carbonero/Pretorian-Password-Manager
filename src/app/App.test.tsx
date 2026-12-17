import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";

vi.mock("@tauri-apps/api/core", () => ({
  isTauri: vi.fn(() => true),
}));

vi.mock("@tauri-apps/plugin-dialog", () => ({
  open: vi.fn(),
  save: vi.fn(),
}));

vi.mock("@tauri-apps/api/path", () => ({
  documentDir: vi.fn().mockResolvedValue("/home/test/Documents"),
  join: vi.fn(async (...parts: string[]) => parts.join("/")),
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
  validateVaultFile: vi.fn(),
}));

import {
  backupVault,
  createCredential,
  createRecoveryKey,
  createVault,
  generatePassword,
  getCredential,
  listCredentials,
  recoverVault,
  unlockVault,
  updateCredential,
  validateVaultFile,
} from "@/services/system";
import { open, save } from "@tauri-apps/plugin-dialog";
import { documentDir } from "@tauri-apps/api/path";
import { isTauri } from "@tauri-apps/api/core";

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
    vi.mocked(isTauri).mockReturnValue(true);
    vi.mocked(open).mockResolvedValue(null);
    vi.mocked(listCredentials).mockResolvedValue([]);
    vi.mocked(createVault).mockResolvedValue();
    vi.mocked(recoverVault).mockResolvedValue();
    vi.mocked(createCredential).mockResolvedValue(summary);
    vi.mocked(updateCredential).mockResolvedValue({ ...summary, favorite: true });
    vi.mocked(getCredential).mockResolvedValue(detail);
    vi.mocked(generatePassword).mockResolvedValue("G3nerada-segura!");
    vi.mocked(save).mockResolvedValue("/tmp/pretorian-backup.vault");
    vi.mocked(createRecoveryKey).mockResolvedValue("A".repeat(52));
    vi.mocked(validateVaultFile).mockResolvedValue();
  });

  async function startCreateMode(user: ReturnType<typeof userEvent.setup>) {
    vi.mocked(open).mockResolvedValueOnce("/tmp");
    await user.click(screen.getByRole("button", { name: /^Crear bóveda$/ }));
    await user.click(screen.getByRole("button", { name: "Elegir carpeta" }));
    expect(await screen.findByDisplayValue("/tmp/pretorian.vault")).toBeInTheDocument();
  }

  it("muestra abrir una bóveda como opción inicial", () => {
    render(<App />);
    expect(screen.getByLabelText("Archivo de bóveda")).toHaveAttribute("readonly");
    expect(screen.getByLabelText("Contraseña maestra")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /ver guía paso a paso/i })).not.toBeInTheDocument();
  });

  it("explica que la app necesita Tauri cuando se abre en un navegador", () => {
    vi.mocked(isTauri).mockReturnValue(false);

    render(<App />);

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Pretorian debe ejecutarse como aplicación de escritorio. Iníciala con «npm run tauri dev».",
    );
    expect(documentDir).not.toHaveBeenCalled();
  });

  it("mantiene la ruta de creación como solo lectura y solo permite elegir carpeta", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: /^Crear bóveda$/ }));
    expect(screen.getByLabelText("Ubicación de la nueva bóveda")).toHaveAttribute("readonly");
    expect(screen.getByLabelText("Ubicación de la nueva bóveda")).toHaveValue(
      "/home/test/Documents/pretorian.vault",
    );
  });

  it("muestra una guía opcional al entrar en crear bóveda", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: /^Crear bóveda$/ }));
    await user.click(screen.getByRole("button", { name: /ver guía paso a paso/i }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Elige dónde guardar la bóveda");
    await user.click(screen.getByRole("button", { name: "Siguiente" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Crea una contraseña maestra segura");
    expect(screen.getByRole("dialog")).toHaveTextContent("no puede recuperar esta contraseña");
  });

  it("permite elegir una carpeta para crear la bóveda en Documentos u otra ubicación", async () => {
    const user = userEvent.setup();
    vi.mocked(open).mockResolvedValueOnce("/mnt/Disco personal");
    render(<App />);
    await user.click(screen.getByRole("button", { name: /^Crear bóveda$/ }));
    await user.click(screen.getByRole("button", { name: "Elegir carpeta" }));
    expect(
      await screen.findByDisplayValue("/mnt/Disco personal/pretorian.vault"),
    ).toBeInTheDocument();
    expect(open).toHaveBeenCalledWith({ directory: true, multiple: false });
  });

  it("solo muestra la clave de recuperación tras elegir un archivo .vault", async () => {
    const user = userEvent.setup();
    vi.mocked(open).mockResolvedValueOnce("/tmp/copia.vault");
    render(<App />);
    await user.click(screen.getByRole("button", { name: /^Recuperar$/ }));
    expect(screen.queryByLabelText("Clave de recuperación")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Elegir archivo" }));
    expect(await screen.findByLabelText("Clave de recuperación")).toBeInTheDocument();
    expect(validateVaultFile).toHaveBeenCalledWith("/tmp/copia.vault");
    await user.type(screen.getByLabelText("Clave de recuperación"), "A".repeat(52));
    await user.click(screen.getByRole("button", { name: "Recuperar bóveda" }));
    expect(recoverVault).toHaveBeenCalledWith("/tmp/copia.vault", "A".repeat(52));
  });

  it("rechaza archivos de recuperación que no terminen en .vault", async () => {
    const user = userEvent.setup();
    vi.mocked(open).mockResolvedValueOnce("/tmp/notas.txt");
    render(<App />);
    await user.click(screen.getByRole("button", { name: /^Recuperar$/ }));
    await user.click(screen.getByRole("button", { name: "Elegir archivo" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("extensión .vault");
    expect(screen.queryByLabelText("Clave de recuperación")).not.toBeInTheDocument();
    expect(recoverVault).not.toHaveBeenCalled();
    expect(validateVaultFile).not.toHaveBeenCalled();
  });

  it("no muestra la clave si el archivo .vault no tiene estructura reconocida", async () => {
    const user = userEvent.setup();
    vi.mocked(open).mockResolvedValueOnce("/tmp/not-a-vault.vault");
    vi.mocked(validateVaultFile).mockRejectedValueOnce("archivo inválido");
    render(<App />);
    await user.click(screen.getByRole("button", { name: /^Recuperar$/ }));
    await user.click(screen.getByRole("button", { name: "Elegir archivo" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "no tiene una estructura de bóveda Pretorian reconocida",
    );
    expect(screen.queryByLabelText("Clave de recuperación")).not.toBeInTheDocument();
    expect(recoverVault).not.toHaveBeenCalled();
  });

  it("valida la longitud mínima antes de solicitar crear una bóveda", async () => {
    const user = userEvent.setup();
    render(<App />);
    await startCreateMode(user);
    await user.type(screen.getByLabelText("Contraseña maestra"), "corta");
    await user.click(screen.getByRole("button", { name: "Crear bóveda segura" }));
    expect(createVault).not.toHaveBeenCalled();
  });

  it("muestra errores de creación sin avanzar a la bóveda", async () => {
    const user = userEvent.setup();
    vi.mocked(createVault).mockRejectedValueOnce("ya existe un archivo en esa ubicación");
    render(<App />);
    await startCreateMode(user);
    await user.type(screen.getByLabelText("Contraseña maestra"), "clave maestra de prueba");
    await user.click(screen.getByRole("button", { name: "Crear bóveda segura" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("ya existe un archivo");
    expect(screen.getByRole("heading", { name: "Pretorian" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Credenciales" })).not.toBeInTheDocument();
  });

  it("desbloquea un archivo existente", async () => {
    const user = userEvent.setup();
    vi.mocked(open).mockResolvedValueOnce("/tmp/existente.vault");
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Elegir archivo" }));
    expect(await screen.findByLabelText("Archivo de bóveda")).toHaveValue("/tmp/existente.vault");
    await user.type(screen.getByLabelText("Contraseña maestra"), "clave maestra de prueba");
    await user.click(screen.getByRole("button", { name: "Desbloquear bóveda" }));
    expect(await screen.findByRole("heading", { name: "Credenciales" })).toBeInTheDocument();
    expect(unlockVault).toHaveBeenCalledWith("/tmp/existente.vault", "clave maestra de prueba");
  });

  it("crea la bóveda e inicia el dashboard vacío", async () => {
    const user = userEvent.setup();
    render(<App />);
    await startCreateMode(user);
    await user.type(screen.getByLabelText("Contraseña maestra"), "clave maestra de prueba");
    await user.click(screen.getByRole("button", { name: "Crear bóveda segura" }));
    expect(await screen.findByRole("heading", { name: "Credenciales" })).toBeInTheDocument();
    expect(createVault).toHaveBeenCalledWith("/tmp/pretorian.vault", "clave maestra de prueba");
    expect(listCredentials).toHaveBeenCalledOnce();
  });

  it("guarda los datos de credencial y no enseña la contraseña en el listado", async () => {
    const user = userEvent.setup();
    vi.mocked(listCredentials).mockResolvedValueOnce([]).mockResolvedValueOnce([summary]);
    render(<App />);
    await startCreateMode(user);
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
    await startCreateMode(user);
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
    await startCreateMode(user);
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
    await startCreateMode(user);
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
    await startCreateMode(user);
    await user.type(screen.getByLabelText("Contraseña maestra"), "clave maestra de prueba");
    await user.click(screen.getByRole("button", { name: "Crear bóveda segura" }));
    await user.click(await screen.findByRole("button", { name: "Generador" }));
    fireEvent.change(screen.getByRole("slider"), { target: { value: "32" } });
    expect(screen.getByText("32 caracteres")).toBeInTheDocument();
  });

  it("invoca el comando de backup con la ruta elegida", async () => {
    const user = userEvent.setup();
    render(<App />);
    await startCreateMode(user);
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
    await startCreateMode(user);
    await user.type(screen.getByLabelText("Contraseña maestra"), "clave maestra de prueba");
    await user.click(screen.getByRole("button", { name: "Crear bóveda segura" }));
    await user.click(await screen.findByRole("button", { name: "Ajustes" }));
    await user.click(screen.getByRole("button", { name: "Crear clave de recuperación" }));

    expect(await screen.findByDisplayValue("A".repeat(52))).toBeInTheDocument();
    expect(createRecoveryKey).toHaveBeenCalledOnce();
    expect(backupVault).not.toHaveBeenCalled();
  });
});
