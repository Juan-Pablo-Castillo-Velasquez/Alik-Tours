// Consola de la plataforma: métricas, filtros, acciones con confirmación y
// motivo, pagos manuales y auditoría (docs/API-SAAS.md §6).
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { API } from "../../../../test/msw/handlers";
import { agenciasApi, auditoriaApi, metricasApi, pagoPendiente } from "../../../../test/msw/saas";
import { server } from "../../../../test/msw/server";
import { modoSoporte } from "../../../api/v1/soporte";
import { AuthProvider } from "../../../context/AuthContext";
import { prepararSesion } from "../../../../test/renderWithProviders";
import ModulePlataforma from "./ModulePlataforma";

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  server.resetHandlers();
  vi.restoreAllMocks();
});
afterAll(() => server.close());

function consola() {
  server.use(
    http.get(`${API}/api/plataforma/metricas`, () => HttpResponse.json(metricasApi)),
    http.get(`${API}/api/plataforma/agencias`, () => HttpResponse.json(agenciasApi)),
    http.get(`${API}/api/plataforma/agencias/:id/detalle`, ({ params }) => {
      const a = agenciasApi.find((x) => x.id_agencia === Number(params.id))!;
      return HttpResponse.json({ agencia: a, suscripcion: null, pagos: [], admins: [], accesos_soporte: [] });
    }),
    http.get(`${API}/api/plataforma/pagos-suscripcion`, () => HttpResponse.json([pagoPendiente])),
    http.get(`${API}/api/plataforma/auditoria`, () => HttpResponse.json({ total: 1, items: auditoriaApi })),
  );
  prepararSesion({ username: "root@plataforma.test", roles: ["superadmin"] });
  return render(
    <AuthProvider>
      <ModulePlataforma />
    </AuthProvider>,
  );
}

describe("ModulePlataforma", () => {
  it("el resumen muestra MRR, estados, pruebas por vencer y pagos por verificar", async () => {
    consola();
    expect(await screen.findByText("$ 881.500")).toBeInTheDocument();
    expect(screen.getByText("25 %")).toBeInTheDocument();
    expect(screen.getByText(/El más antiguo espera hace 27 h/)).toBeInTheDocument();
    const porVencer = screen.getByRole("region", { name: "Pruebas por vencer" });
    expect(within(porVencer).getByText("2 días")).toBeInTheDocument();
    await userEvent.click(within(porVencer).getByRole("button", { name: "Caribe Sol" }));
    expect(await screen.findByRole("heading", { name: "Caribe Sol" })).toBeInTheDocument();
  });

  it("filtra la lista de agencias por estado de la suscripción", async () => {
    consola();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("tab", { name: "Agencias" }));
    expect(await screen.findByRole("button", { name: "Viajes Andes" })).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Estado"), "suspendida");
    await waitFor(() => expect(screen.queryByRole("button", { name: "Viajes Andes" })).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Llanos Tour" })).toBeInTheDocument();
  });

  it("suspender exige confirmación con motivo y envía el motivo", async () => {
    let cuerpo: unknown = null;
    consola();
    server.use(
      http.post(`${API}/api/plataforma/agencias/2/suspender`, async ({ request }) => {
        cuerpo = await request.json();
        return HttpResponse.json({ ...agenciasApi[0], estado: "suspendida" });
      }),
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole("tab", { name: "Agencias" }));
    await user.click(await screen.findByRole("button", { name: "Viajes Andes" }));
    await user.click(screen.getByRole("button", { name: "Suspender" }));
    const dialogo = await screen.findByRole("alertdialog", { name: "¿Suspender Viajes Andes?" });
    const confirmar = within(dialogo).getByRole("button", { name: "Suspender" });
    expect(confirmar).toBeDisabled();
    await user.type(within(dialogo).getByRole("textbox"), "Fraude con tarjetas");
    await user.click(confirmar);
    await waitFor(() => expect(cuerpo).toEqual({ motivo: "Fraude con tarjetas" }));
  });

  it("extender la prueba pide días y motivo; el tope de extensiones se explica", async () => {
    consola();
    server.use(
      http.post(`${API}/api/plataforma/agencias/3/extender-prueba`, () =>
        HttpResponse.json({ detail: "Máximo 2", codigo: "limite_extensiones" }, { status: 409 }),
      ),
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole("tab", { name: "Agencias" }));
    await user.click(await screen.findByRole("button", { name: "Caribe Sol" }));
    await user.click(screen.getByRole("button", { name: "Extender prueba" }));
    const dialogo = await screen.findByRole("dialog", { name: "Extender la prueba de Caribe Sol" });
    await user.click(within(dialogo).getByRole("button", { name: "Extender prueba" }));
    expect(within(dialogo).getByText(/Escribe el motivo/)).toBeInTheDocument();
    await user.type(within(dialogo).getByLabelText("Motivo"), "Pidió más tiempo");
    await user.click(within(dialogo).getByRole("button", { name: "Extender prueba" }));
    expect(await within(dialogo).findByText(/ya tuvo 2 extensiones/)).toBeInTheDocument();
  });

  it("entrar como soporte pide motivo, guarda la sesión de la pestaña y abre el panel de la agencia", async () => {
    const assign = vi.fn();
    vi.spyOn(window, "location", "get").mockReturnValue({ ...window.location, assign } as Location);
    consola();
    server.use(
      http.post(`${API}/api/plataforma/agencias/3/soporte`, () =>
        HttpResponse.json({
          token: "tok-soporte",
          sesion: { id: 5, id_agencia: 3, motivo: "Ticket 12", solo_lectura: true, inicio: "2026-12-04T10:00:00", expira_en: "2099-01-01T00:00:00" },
        }),
      ),
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole("tab", { name: "Agencias" }));
    await user.click(await screen.findByRole("button", { name: "Caribe Sol" }));
    await user.click(screen.getByRole("button", { name: "Entrar como soporte" }));
    const dialogo = await screen.findByRole("alertdialog");
    await user.type(within(dialogo).getByRole("textbox"), "Ticket 12");
    await user.click(within(dialogo).getByRole("button", { name: "Entrar" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/admin?agencia=caribe-sol"));
    expect(modoSoporte()).toMatchObject({ slug: "caribe-sol", token: "tok-soporte", id_sesion: 5, solo_lectura: true });
  });

  it("aprueba un pago con confirmación y el rechazo exige motivo", async () => {
    const llamadas: string[] = [];
    consola();
    server.use(
      http.post(`${API}/api/plataforma/pagos-suscripcion/7/aprobar`, () => {
        llamadas.push("aprobar");
        return HttpResponse.json({ ...pagoPendiente, estado: "aprobado" });
      }),
      http.post(`${API}/api/plataforma/pagos-suscripcion/7/rechazar`, async ({ request }) => {
        llamadas.push(`rechazar:${((await request.json()) as { motivo: string }).motivo}`);
        return HttpResponse.json({ ...pagoPendiente, estado: "rechazado" });
      }),
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole("tab", { name: "Pagos manuales" }));
    expect(await screen.findByText(/Caribe Sol · \$ 299\.000/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Rechazar" }));
    let dialogo = await screen.findByRole("alertdialog");
    expect(within(dialogo).getByRole("button", { name: "Rechazar" })).toBeDisabled();
    await user.type(within(dialogo).getByRole("textbox"), "Referencia no aparece");
    await user.click(within(dialogo).getByRole("button", { name: "Rechazar" }));
    await waitFor(() => expect(llamadas).toEqual(["rechazar:Referencia no aparece"]));

    await user.click(await screen.findByRole("button", { name: "Aprobar" }));
    dialogo = await screen.findByRole("alertdialog");
    expect(dialogo).toHaveTextContent("Caribe Sol queda activa en Profesional por un mes.");
    await user.click(within(dialogo).getByRole("button", { name: "Aprobar" }));
    await waitFor(() => expect(llamadas).toContain("aprobar"));
  });

  it("la auditoría lista los registros con antes y después", async () => {
    consola();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("tab", { name: "Auditoría" }));
    const tabla = await screen.findByRole("table", { name: /Registro de auditoría/ });
    expect(await within(tabla).findByText("agencia.suspender")).toBeInTheDocument();
    expect(within(tabla).getByText("Pago rechazado tres veces")).toBeInTheDocument();
    expect(within(tabla).getByText('{"estado":"activa"} → {"estado":"suspendida"}')).toBeInTheDocument();
  });
});
