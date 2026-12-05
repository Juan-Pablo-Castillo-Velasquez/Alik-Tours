// Modo soporte: "Habilitar escritura" pide un segundo motivo y llama
// POST /api/plataforma/soporte/{id}/escritura con la sesión NORMAL del
// superadmin (la consola no acepta el token de soporte). Hallazgo de QA.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "../../../../test/msw/server";
import { API } from "../../../../test/msw/handlers";
import { entrarModoSoporte, modoSoporte } from "../../../api/v1/soporte";
import BannerModoSoporte from "./BannerModoSoporte";

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

beforeAll(() => server.listen({ onUnhandledRequest: "bypass" }));
afterAll(() => server.close());
afterEach(() => {
  server.resetHandlers();
  sessionStorage.clear();
  localStorage.clear();
});

function entrar(soloLectura = true) {
  localStorage.setItem("token", "token-superadmin");
  entrarModoSoporte({
    slug: "viajes-sol",
    agencia: "Viajes Sol",
    operador: "qa-superadmin@e2e.alektours.com",
    token: "token-soporte",
    expira_en: new Date(Date.now() + 30 * 60_000).toISOString(),
    id_sesion: 7,
    solo_lectura: soloLectura,
  });
}

describe("banner de modo soporte", () => {
  it("habilita la escritura con un motivo y lo refleja en el banner", async () => {
    entrar();
    let peticion: { auth: string | null; cuerpo: unknown } | null = null;
    server.use(
      http.post(`${API}/api/plataforma/soporte/7/escritura`, async ({ request }) => {
        peticion = { auth: request.headers.get("Authorization"), cuerpo: await request.json() };
        return HttpResponse.json({
          id: 7,
          id_agencia: 3,
          motivo: "Revisar",
          motivo_escritura: "Corregir pasarela",
          solo_lectura: false,
          inicio: new Date().toISOString(),
          expira_en: new Date(Date.now() + 30 * 60_000).toISOString(),
          activa: true,
        });
      }),
    );
    render(<BannerModoSoporte />);
    const banner = screen.getByRole("status");
    expect(banner).toHaveTextContent("solo lectura");

    await userEvent.click(screen.getByRole("button", { name: "Habilitar escritura" }));
    const dlg = screen.getByRole("alertdialog", { name: "¿Habilitar escritura en Viajes Sol?" });
    expect(dlg).toHaveTextContent(/queda en la auditoría/);
    const confirmar = screen.getAllByRole("button", { name: "Habilitar escritura" }).at(-1)!;
    await userEvent.type(screen.getByLabelText(/Motivo para escribir/), "ok");
    expect(confirmar).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/Motivo para escribir/), " Corregir pasarela");
    await userEvent.click(confirmar);

    expect(await screen.findByText("escritura habilitada")).toBeInTheDocument();
    expect(peticion).toEqual({ auth: "Bearer token-superadmin", cuerpo: { motivo: "ok Corregir pasarela" } });
    expect(modoSoporte()?.solo_lectura).toBe(false);
    expect(modoSoporte()?.token).toBe("token-soporte");
    expect(screen.queryByRole("button", { name: "Habilitar escritura" })).not.toBeInTheDocument();
  });

  it("con la escritura ya habilitada no ofrece el botón", () => {
    entrar(false);
    render(<BannerModoSoporte />);
    expect(screen.getByRole("status")).toHaveTextContent("escritura habilitada");
    expect(screen.queryByRole("button", { name: "Habilitar escritura" })).not.toBeInTheDocument();
  });
});
