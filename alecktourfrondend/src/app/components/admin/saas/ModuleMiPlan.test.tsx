// "Mi plan": uso vs. límites, pago con tarjeta (redirige a Checkout), pago
// manual con referencia, cambio de plan y cancelación con confirmación.
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { API } from "../../../../test/msw/handlers";
import { saasHandlers, suscripcion } from "../../../../test/msw/saas";
import { server } from "../../../../test/msw/server";
import { SuscripcionProvider } from "../../../context/SuscripcionContext";
import { saasService, type MiSuscripcion } from "../../../services/saas.service";
import ModuleMiPlan from "./ModuleMiPlan";

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  server.resetHandlers();
  vi.restoreAllMocks();
});
afterAll(() => server.close());

function abrir(s: MiSuscripcion) {
  server.use(
    http.get(`${API}/api/mi-suscripcion`, () => HttpResponse.json(s)),
    http.get(`${API}/api/agencia/funciones`, () => HttpResponse.json({ detail: "x" }, { status: 404 })),
    ...saasHandlers(),
  );
  return render(
    <SuscripcionProvider activo>
      <ModuleMiPlan />
    </SuscripcionProvider>,
  );
}

describe("ModuleMiPlan", () => {
  it("muestra el plan, la fecha de fin de prueba y el uso contra los límites", async () => {
    abrir(suscripcion());
    expect(await screen.findByRole("heading", { name: /Plan Prueba gratis/ })).toBeInTheDocument();
    expect(screen.getByText("En prueba")).toBeInTheDocument();
    expect(screen.getByText("16 de diciembre de 2026")).toBeInTheDocument();
    const medidor = screen.getByRole("meter", { name: "Productos (hoteles, paquetes y vuelos)" });
    expect(medidor).toHaveAttribute("aria-valuenow", "4");
    expect(medidor).toHaveAttribute("aria-valuemax", "10");
    expect(screen.getByText("Aún no se mide")).toBeInTheDocument();
  });

  it("pagar con tarjeta pide la sesión de Checkout y redirige a su URL", async () => {
    const assign = vi.fn();
    vi.spyOn(window, "location", "get").mockReturnValue({ ...window.location, assign, search: "" } as Location);
    let cuerpo: unknown;
    abrir(suscripcion());
    server.use(
      http.post(`${API}/api/mi-suscripcion/checkout`, async ({ request }) => {
        cuerpo = await request.json();
        return HttpResponse.json({ url: "https://checkout.stripe.com/c/pay/cs_test", id_sesion: "cs_test" });
      }),
    );
    const user = userEvent.setup();
    await screen.findByRole("heading", { name: "Elige tu plan" });
    await user.click(screen.getByRole("radio", { name: /Anual/ }));
    await user.click(screen.getByRole("radio", { name: /Empresarial/ }));
    await user.click(screen.getByRole("button", { name: "Pagar con tarjeta" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("https://checkout.stripe.com/c/pay/cs_test"));
    expect(cuerpo).toEqual({ plan: "empresarial", ciclo: "anual" });
  });

  it("sin Stripe configurado explica que se pague por transferencia", async () => {
    abrir(suscripcion());
    server.use(
      http.post(`${API}/api/mi-suscripcion/checkout`, () =>
        HttpResponse.json({ detail: "No configurado", codigo: "stripe_no_configurado" }, { status: 503 }),
      ),
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Pagar con tarjeta" }));
    expect(await screen.findByText(/Paga por transferencia o Nequi/)).toBeInTheDocument();
  });

  it("reporta un pago manual con referencia obligatoria y comprobante válido", async () => {
    const reportar = vi
      .spyOn(saasService, "reportarPagoManual")
      .mockResolvedValue({ id: 9, metodo: "nequi", monto_cop: 299000, estado: "pendiente_verificacion" });
    abrir(suscripcion({ stripe_disponible: false }));
    server.use(
      http.get(`${API}/api/mi-suscripcion/pago-manual`, ({ request }) => {
        const u = new URL(request.url);
        return HttpResponse.json({
          plan: u.searchParams.get("plan"),
          ciclo: u.searchParams.get("ciclo"),
          monto_cop: 299000,
          datos_pago: { banco: "Banco Ejemplo", tipo_cuenta: "Ahorros", numero_cuenta: "123-456", titular: "Plataforma SAS", nequi: "3000000000" },
          instrucciones: "Escribe el nombre de tu agencia en la referencia.",
        });
      }),
    );
    const user = userEvent.setup({ applyAccept: false });
    await screen.findByRole("heading", { name: "Elige tu plan" });
    expect(screen.queryByRole("button", { name: "Pagar con tarjeta" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Pagar por transferencia o Nequi" }));
    const form = screen.getByRole("form", { name: "Pagar por transferencia o Nequi" });
    expect(await within(form).findByText("123-456")).toBeInTheDocument();
    expect(within(form).getByText("$ 299.000")).toBeInTheDocument();

    await user.click(within(form).getByRole("button", { name: "Reportar pago" }));
    expect(within(form).getByText(/Escribe la referencia/)).toBeInTheDocument();
    expect(reportar).not.toHaveBeenCalled();

    await user.click(within(form).getByRole("radio", { name: "Nequi" }));
    await user.type(within(form).getByLabelText("Referencia del pago"), "M123456");
    const malo = new File(["x"], "virus.exe", { type: "application/x-msdownload" });
    await user.upload(within(form).getByLabelText(/Comprobante/), malo);
    await user.click(within(form).getByRole("button", { name: "Reportar pago" }));
    expect(within(form).getByText(/El comprobante debe ser JPG, PNG o PDF/)).toBeInTheDocument();

    const pdf = new File(["%PDF"], "comprobante.pdf", { type: "application/pdf" });
    await user.upload(within(form).getByLabelText(/Comprobante/), pdf);
    await user.click(within(form).getByRole("button", { name: "Reportar pago" }));
    await waitFor(() => expect(reportar).toHaveBeenCalledTimes(1));
    const datos = reportar.mock.calls[0][0];
    expect(datos).toMatchObject({ plan: "profesional", ciclo: "mensual", metodo: "nequi", referencia: "M123456" });
    expect(datos.comprobante?.name).toBe("comprobante.pdf");
  });

  it("activa: cambia de plan y muestra el error de bajada que excede límites", async () => {
    abrir(suscripcion({ estado: "activa", plan: { clave: "profesional", nombre: "Profesional", precio_mensual_cop: 299000, precio_anual_cop: 2990000, limites: {} }, ciclo: "mensual", metodo_cobro: "manual", periodo_fin: "2027-01-02T15:00:00", aviso: null }));
    server.use(
      http.post(`${API}/api/mi-suscripcion/cambiar-plan`, () =>
        HttpResponse.json({ detail: "Tienes 40 productos; Inicial permite 30.", codigo: "bajada_excede_limites", excesos: [] }, { status: 409 }),
      ),
    );
    const user = userEvent.setup();
    expect(await screen.findByRole("button", { name: "Es tu plan actual" })).toBeDisabled();
    await user.click(screen.getByRole("radio", { name: /Inicial/ }));
    await user.click(screen.getByRole("button", { name: "Cambiar a Inicial" }));
    expect(await screen.findByText("Tienes 40 productos; Inicial permite 30.")).toBeInTheDocument();
  });

  it("cancelar pide confirmación antes de llamar a la API", async () => {
    let cancelada = false;
    abrir(suscripcion({ estado: "activa", plan: { clave: "inicial", nombre: "Inicial", precio_mensual_cop: 1, precio_anual_cop: 1, limites: {} }, periodo_fin: "2027-01-02T15:00:00", aviso: null }));
    server.use(
      http.post(`${API}/api/mi-suscripcion/cancelar`, () => {
        cancelada = true;
        return HttpResponse.json(suscripcion({ estado: "activa", cancelar_al_final_periodo: true, plan: { clave: "inicial", nombre: "Inicial", precio_mensual_cop: 1, precio_anual_cop: 1, limites: {} }, periodo_fin: "2027-01-02T15:00:00" }));
      }),
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Cancelar suscripción" }));
    const dialogo = await screen.findByRole("alertdialog");
    expect(dialogo).toHaveTextContent("Tu plan seguirá activo hasta el 2 de enero de 2027");
    expect(cancelada).toBe(false);
    await user.click(within(dialogo).getByRole("button", { name: "No, volver" }));
    expect(cancelada).toBe(false);
    await user.click(screen.getByRole("button", { name: "Cancelar suscripción" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Sí, cancelar" }));
    await waitFor(() => expect(cancelada).toBe(true));
    expect(await screen.findByRole("button", { name: /No cancelar, seguir con mi plan/ })).toBeInTheDocument();
  });
});
