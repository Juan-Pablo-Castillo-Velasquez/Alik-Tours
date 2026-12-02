// Componente: pago de una reserva ya creada (paquetes, anticipo, saldo).
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { API } from "../../../test/msw/handlers";
import { server } from "../../../test/msw/server";
import PagoDeReserva from "./PagoDeReserva";
import { reiniciarConfiguracionPagos } from "../../hooks/useConfiguracionPagos";

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  server.resetHandlers();
  reiniciarConfiguracionPagos();
});
afterAll(() => server.close());

const METODOS = [
  { id_metodo: 1, nombre_metodo: "Tarjeta", codigo: "tarjeta_credito" },
  { id_metodo: 2, nombre_metodo: "PayPal", codigo: "paypal" },
  { id_metodo: 3, nombre_metodo: "Nequi", codigo: "nequi" },
];

function backend({ guardados = [] as unknown[], estadoPago = "pagado", verificaPin = true } = {}) {
  const pagos: unknown[] = [];
  server.use(
    http.get(`${API}/api/metodos-pago`, () => HttpResponse.json(METODOS)),
    http.get(`${API}/api/metodos-pago-guardados`, () => HttpResponse.json(guardados)),
    http.post(`${API}/api/metodos-pago-guardados`, async ({ request }) => {
      const b = (await request.json()) as Record<string, unknown>;
      return HttpResponse.json({ id_metodo_guardado: 9, alias: b.alias, tipo: b.tipo, ultimos4: b.ultimos4 ?? null, predeterminado: false }, { status: 201 });
    }),
    http.post(`${API}/api/metodos-pago-guardados/:id/verificar`, () => HttpResponse.json({ valido: verificaPin })),
    http.post(`${API}/api/reservas/7/pagar`, async ({ request }) => {
      const b = await request.json();
      pagos.push(b);
      return HttpResponse.json({
        pago: { id_pago: 1, id_reserva: 7, id_metodo_pago: 2, monto: 500000, fecha_pago: "2030-01-01", referencia: "PAY-1", estado: estadoPago, metodo_pago: METODOS[1] },
        reserva: { id_reserva: 7 },
      });
    }),
  );
  return pagos;
}

describe("PagoDeReserva", () => {
  it("si ya está pagada no ofrece pagar otra vez", () => {
    backend();
    render(<PagoDeReserva idReserva={7} total={1000} totalPagado={1000} />);

    expect(screen.getByText(/ya está pagada en su totalidad/)).toBeInTheDocument();
  });

  it("solo ofrece Nequi y PayPal y avisa que los pagos son simulados", async () => {
    backend();
    render(<PagoDeReserva idReserva={7} total={1000000} totalPagado={0} />);

    expect(await screen.findByRole("radio", { name: /PayPal/ })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Nequi/ })).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: /Tarjeta/ })).not.toBeInTheDocument();
    expect(screen.getByText(/modo de prueba/)).toBeInTheDocument();
  });

  it("paga el anticipo del 50% con PayPal creando el PIN la primera vez", async () => {
    const pagos = backend();
    const onPagado = vi.fn();
    render(<PagoDeReserva idReserva={7} total={1000000} totalPagado={0} onPagado={onPagado} />);
    await userEvent.click(await screen.findByRole("radio", { name: /PayPal/ }));
    await userEvent.click(screen.getByRole("radio", { name: /Anticipo del 50%/ }));

    const pins = document.querySelectorAll<HTMLInputElement>('input[inputmode="numeric"]');
    await userEvent.type(pins[0], "1234");
    await userEvent.type(pins[1], "1234");
    await userEvent.click(screen.getByRole("button", { name: /Pagar \$500\.000/ }));

    await waitFor(() => expect(screen.getByText("Pago aprobado")).toBeInTheDocument());
    expect(pagos[0]).toMatchObject({ id_metodo_pago: 2, tipo_pago: "parcial" });
    expect(onPagado).toHaveBeenCalled();
  });

  it("con saldo pendiente paga el saldo usando el método guardado", async () => {
    const pagos = backend({ guardados: [{ id_metodo_guardado: 4, alias: "PayPal", tipo: "paypal", ultimos4: null, predeterminado: true }] });
    render(<PagoDeReserva idReserva={7} total={1000000} totalPagado={500000} />);

    expect(await screen.findByText(/Falta el saldo/)).toBeInTheDocument();
    await screen.findByText(/Usaremos tu PayPal guardado/);
    const pin = document.querySelector<HTMLInputElement>('input[inputmode="numeric"]')!;
    await userEvent.type(pin, "1234");
    await userEvent.click(screen.getByRole("button", { name: /Pagar/ }));

    await waitFor(() => expect(pagos[0]).toMatchObject({ tipo_pago: "saldo", id_metodo_guardado: 4 }));
  });

  it("si el PIN no coincide con el guardado no cobra", async () => {
    const pagos = backend({ guardados: [{ id_metodo_guardado: 4, alias: "PayPal", tipo: "paypal", ultimos4: null, predeterminado: true }], verificaPin: false });
    render(<PagoDeReserva idReserva={7} total={1000000} totalPagado={0} />);
    await screen.findByText(/Usaremos tu PayPal guardado/);
    await userEvent.type(document.querySelector<HTMLInputElement>('input[inputmode="numeric"]')!, "9999");
    await userEvent.click(screen.getByRole("button", { name: /Pagar/ }));

    await waitFor(() => expect(screen.getByRole("button", { name: /Pagar/ })).toBeEnabled());
    expect(pagos).toHaveLength(0);
  });

  it("un pago rechazado deja reintentar", async () => {
    backend({ estadoPago: "rechazado" });
    render(<PagoDeReserva idReserva={7} total={1000000} totalPagado={0} />);
    await userEvent.click(await screen.findByRole("radio", { name: /PayPal/ }));
    const pins = document.querySelectorAll<HTMLInputElement>('input[inputmode="numeric"]');
    await userEvent.type(pins[0], "1234");
    await userEvent.type(pins[1], "1234");
    await userEvent.click(screen.getByRole("button", { name: /Pagar/ }));

    expect(await screen.findByText("Pago rechazado")).toBeInTheDocument();
  });

  it("muestra el anticipo que calcula el backend", async () => {
    backend();
    render(<PagoDeReserva idReserva={7} total={150001} totalPagado={0} anticipo={75001} />);
    await screen.findByRole("radio", { name: /PayPal/ });
    expect(screen.getByRole("radio", { name: /Anticipo del 50%/ }).closest("label")).toHaveTextContent("75.001");
  });

  it("si el pago queda para verificación del equipo no intenta autoconfirmarlo", async () => {
    const confirmaciones: unknown[] = [];
    backend({ estadoPago: "procesando" });
    server.use(
      http.post(`${API}/api/reservas/7/pagar`, () =>
        HttpResponse.json({
          pago: { id_pago: 1, id_reserva: 7, id_metodo_pago: 2, monto: 1000000, fecha_pago: "2030-01-01", referencia: "PAY-1", estado: "procesando", metodo_pago: METODOS[1] },
          reserva: { id_reserva: 7 },
          requiere_confirmacion_equipo: true,
        }),
      ),
      http.post(`${API}/api/pagos/1/confirmar`, () => {
        confirmaciones.push(1);
        return HttpResponse.json({}, { status: 403 });
      }),
    );
    render(<PagoDeReserva idReserva={7} total={1000000} totalPagado={0} avisoVence="Vence el 3 de diciembre si no se paga." />);
    await userEvent.click(await screen.findByRole("radio", { name: /PayPal/ }));
    const pins = document.querySelectorAll<HTMLInputElement>('input[inputmode="numeric"]');
    await userEvent.type(pins[0], "1234");
    await userEvent.type(pins[1], "1234");
    await userEvent.click(screen.getByRole("button", { name: /Pagar/ }));

    expect(await screen.findByText("Pago pendiente de verificación")).toBeInTheDocument();
    expect(screen.getByText(/Vence el 3 de diciembre/)).toBeInTheDocument();
    expect(confirmaciones).toHaveLength(0);
  });

  it("con Stripe activo ofrece tarjeta y redirige a la página de pago sin pedir PIN", async () => {
    backend();
    const abrirPagina = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign: abrirPagina });
    let pedido: unknown = null;
    server.use(
      http.get(`${API}/api/pagos/configuracion`, () => HttpResponse.json({ pasarela: "stripe", stripe_publishable_key: "pk_test_x" })),
      http.post(`${API}/api/reservas/7/pagar/pasarela`, async ({ request }) => {
        pedido = await request.json();
        return HttpResponse.json({ pago: { id_pago: 3, estado: "procesando" }, url: "https://checkout.stripe.test/c/1" });
      }),
    );
    render(<PagoDeReserva idReserva={7} total={1000000} totalPagado={0} />);
    await userEvent.click(await screen.findByRole("radio", { name: /Tarjeta \(Stripe\)/ }));
    expect(document.querySelectorAll('input[inputmode="numeric"]')).toHaveLength(0);
    await userEvent.click(screen.getByRole("button", { name: /con tarjeta/ }));

    await waitFor(() => expect(abrirPagina).toHaveBeenCalledWith("https://checkout.stripe.test/c/1"));
    expect(pedido).toEqual({ tipo_pago: "completo" });
    vi.unstubAllGlobals();
  });
});
