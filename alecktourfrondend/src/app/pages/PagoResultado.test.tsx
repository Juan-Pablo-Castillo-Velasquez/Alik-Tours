// Vuelta desde Stripe Checkout: consulta el pago en el backend (que lo
// aprueba solo con el webhook) y muestra éxito, pendiente o fallo.
import { render, screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { API } from "../../test/msw/handlers";
import { server } from "../../test/msw/server";
import PagoResultado from "./PagoResultado";

vi.mock("../components/Navbar", () => ({ default: () => null }));
vi.mock("../components/Footer", () => ({ default: () => null }));

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const pago = (estado: string) => ({
  id_pago: 5,
  id_reserva: 7,
  id_metodo_pago: 1,
  monto: 75001,
  fecha_pago: "2026-12-01",
  referencia: "PAY-1",
  estado,
  pasarela: "stripe",
});

function abrir(ruta: string) {
  return render(
    <MemoryRouter initialEntries={[ruta]}>
      <PagoResultado />
    </MemoryRouter>,
  );
}

describe("PagoResultado", () => {
  it("muestra el pago aprobado cuando el webhook ya lo confirmó", async () => {
    server.use(http.get(`${API}/api/pagos/5`, () => HttpResponse.json(pago("pagado"))));
    abrir("/pago/resultado?pago=5");
    expect(await screen.findByText("¡Pago aprobado!")).toBeInTheDocument();
    expect(screen.getByText(/75\.001/)).toBeInTheDocument();
  });

  it("sigue consultando mientras está en proceso y luego muestra el resultado", async () => {
    let consultas = 0;
    server.use(
      http.get(`${API}/api/pagos/5`, () => {
        consultas += 1;
        return HttpResponse.json(pago(consultas < 2 ? "procesando" : "pagado"));
      }),
    );
    abrir("/pago/resultado?pago=5");
    expect(screen.getByText("Confirmando tu pago…")).toBeInTheDocument();
    expect(await screen.findByText("¡Pago aprobado!", {}, { timeout: 5000 })).toBeInTheDocument();
    expect(consultas).toBe(2);
  });

  it("un pago rechazado ofrece intentar de nuevo", async () => {
    server.use(http.get(`${API}/api/pagos/5`, () => HttpResponse.json(pago("rechazado"))));
    abrir("/pago/resultado?pago=5");
    expect(await screen.findByText("El pago no fue aprobado")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Intentar de nuevo" })).toHaveAttribute("href", "/pagar/7");
  });

  it("al volver sin pagar cierra la sesión de la pasarela", async () => {
    const cerradas: string[] = [];
    server.use(
      http.post(`${API}/api/pagos/5/cancelar-sesion`, () => {
        cerradas.push("5");
        return HttpResponse.json(pago("cancelado"));
      }),
      http.get(`${API}/api/pagos/5`, () => HttpResponse.json(pago("cancelado"))),
    );
    abrir("/pago/resultado?pago=5&cancelado=1");
    expect(await screen.findByText("No se realizó el pago")).toBeInTheDocument();
    expect(cerradas).toEqual(["5"]);
  });

  it("sin id de pago muestra un error claro", async () => {
    abrir("/pago/resultado");
    expect(await screen.findByText("No pudimos consultar tu pago")).toBeInTheDocument();
  });
});
