// Reembolsos desde el módulo de Pagos (solo admin): diálogo total/parcial
// con confirmación y lista con la acción de ejecutar.
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { API } from "../../../../test/msw/handlers";
import { server } from "../../../../test/msw/server";
import DialogoReembolso from "./DialogoReembolso";
import PanelReembolsos from "./PanelReembolsos";
import { validarReembolso } from "./reembolsos";
import ModulePagos from "../ModulePagos";
import type { Pago } from "../types";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const reembolso = (over = {}) => ({
  id_reembolso: 3,
  id_pago: 10,
  id_reserva: 7,
  monto: 40000,
  motivo: "Reembolso parcial desde el panel: cliente desistió",
  estado: "pendiente",
  referencia_externa: null,
  fecha_creacion: "2026-12-01T10:00:00",
  fecha_resolucion: null,
  ...over,
});

const resumen = (over = {}) => ({ id_pago: 10, monto_pago: 100000, reembolsado: 0, disponible: 100000, reembolsos: [], ...over });

describe("validarReembolso", () => {
  it("revisa motivo, monto y saldo disponible", () => {
    expect(validarReembolso("total", "", "Motivo válido", 0)).toMatch(/no tiene saldo/);
    expect(validarReembolso("total", "", "no", 100)).toMatch(/motivo/);
    expect(validarReembolso("parcial", "", "Motivo válido", 100)).toMatch(/monto/);
    expect(validarReembolso("parcial", "101", "Motivo válido", 100)).toMatch(/supera/);
    expect(validarReembolso("parcial", "100", "Motivo válido", 100)).toBeNull();
    expect(validarReembolso("total", "", "Motivo válido", 100)).toBeNull();
  });
});

describe("DialogoReembolso", () => {
  const pago = { id_pago: 10, id_reserva: 7, monto: 100000 };

  it("reembolso parcial: pide confirmación y envía monto y motivo", async () => {
    let cuerpo: unknown = null;
    server.use(
      http.get(`${API}/api/pagos/10/reembolsos`, () => HttpResponse.json(resumen({ reembolsado: 20000, disponible: 80000 }))),
      http.post(`${API}/api/pagos/10/reembolsos`, async ({ request }) => {
        cuerpo = await request.json();
        return HttpResponse.json(reembolso(), { status: 201 });
      }),
    );
    const onCerrar = vi.fn();
    const onReembolsado = vi.fn();
    render(<DialogoReembolso pago={pago} onCerrar={onCerrar} onReembolsado={onReembolsado} />);

    expect(await screen.findByText(/Total \(\$80\.000\)/)).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Parcial"));
    fireEvent.change(screen.getByLabelText("Monto a reembolsar (COP)"), { target: { value: "90000" } });
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Cliente desistió" } });
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(await screen.findByText(/supera lo disponible/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Monto a reembolsar (COP)"), { target: { value: "40000" } });
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(await screen.findByText(/Es parcial: la factura no se anula/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Sí, reembolsar \$40\.000/ }));

    await waitFor(() => expect(onReembolsado).toHaveBeenCalled());
    expect(cuerpo).toEqual({ motivo: "Cliente desistió", monto: 40000 });
    expect(onCerrar).toHaveBeenCalled();
  });

  it("reembolso total: no envía monto y avisa la nota crédito", async () => {
    let cuerpo: unknown = null;
    server.use(
      http.get(`${API}/api/pagos/10/reembolsos`, () => HttpResponse.json(resumen())),
      http.post(`${API}/api/pagos/10/reembolsos`, async ({ request }) => {
        cuerpo = await request.json();
        return HttpResponse.json(reembolso({ monto: 100000 }), { status: 201 });
      }),
    );
    render(<DialogoReembolso pago={pago} onCerrar={() => {}} />);
    await screen.findByText(/Total \(\$100\.000\)/);
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Cancelación aprobada" } });
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(await screen.findByText(/nota crédito/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Sí, reembolsar/ }));
    await waitFor(() => expect(cuerpo).toEqual({ motivo: "Cancelación aprobada" }));
  });

  it("muestra el error del servidor y vuelve al formulario", async () => {
    server.use(
      http.get(`${API}/api/pagos/10/reembolsos`, () => HttpResponse.json(resumen())),
      http.post(`${API}/api/pagos/10/reembolsos`, () => HttpResponse.json({ detail: "Solo se puede reembolsar un pago aprobado" }, { status: 409 })),
    );
    render(<DialogoReembolso pago={pago} onCerrar={() => {}} />);
    await screen.findByText(/Total/);
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Motivo de prueba" } });
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    fireEvent.click(await screen.findByRole("button", { name: /Sí, reembolsar/ }));
    expect(await screen.findByText("Solo se puede reembolsar un pago aprobado")).toBeInTheDocument();
    expect(screen.getByLabelText("Motivo")).toBeInTheDocument();
  });

  it("sin saldo disponible no deja continuar", async () => {
    server.use(http.get(`${API}/api/pagos/10/reembolsos`, () => HttpResponse.json(resumen({ reembolsado: 100000, disponible: 0 }))));
    render(<DialogoReembolso pago={pago} onCerrar={() => {}} />);
    expect(await screen.findByText("Este pago ya no tiene saldo por reembolsar.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continuar" })).toBeDisabled();
  });
});

describe("PanelReembolsos", () => {
  it("lista los reembolsos con su estado y ejecuta uno pendiente con referencia", async () => {
    let ejecutado: unknown = null;
    let estado: string | null = null;
    server.use(
      http.get(`${API}/api/reembolsos`, ({ request }) => {
        estado = new URL(request.url).searchParams.get("estado");
        return HttpResponse.json([reembolso(), reembolso({ id_reembolso: 2, estado: "completado", referencia_externa: "TRF-1" })]);
      }),
      http.post(`${API}/api/reembolsos/3/ejecutar`, async ({ request }) => {
        ejecutado = await request.json();
        return HttpResponse.json(reembolso({ estado: "completado", referencia_externa: "TRF-9" }));
      }),
    );
    render(<PanelReembolsos />);
    const filas = await screen.findAllByRole("row");
    expect(filas).toHaveLength(3);
    expect(within(filas[1]).getByText("Por devolver")).toBeInTheDocument();
    expect(within(filas[2]).getByText("Devuelto")).toBeInTheDocument();
    expect(within(filas[2]).getByText("Ref. TRF-1")).toBeInTheDocument();
    expect(within(filas[2]).queryByRole("button")).toBeNull();

    fireEvent.click(within(filas[1]).getByRole("button", { name: "Ejecutar" }));
    fireEvent.change(screen.getByLabelText("Referencia de la transferencia"), { target: { value: "TRF-9" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar devolución" }));
    await waitFor(() => expect(ejecutado).toEqual({ referencia: "TRF-9" }));

    fireEvent.change(screen.getByLabelText("Estado"), { target: { value: "fallido" } });
    await waitFor(() => expect(estado).toBe("fallido"));
  });

  it("muestra el error del servidor al ejecutar", async () => {
    server.use(
      http.get(`${API}/api/reembolsos`, () => HttpResponse.json([reembolso({ estado: "fallido" })])),
      http.post(`${API}/api/reembolsos/3/ejecutar`, () =>
        HttpResponse.json({ detail: "Escribe la referencia de la transferencia" }, { status: 422 }),
      ),
    );
    render(<PanelReembolsos />);
    fireEvent.click(await screen.findByRole("button", { name: "Reintentar" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar devolución" }));
    expect(await screen.findByText(/Escribe la referencia/)).toBeInTheDocument();
  });

  it("lista vacía y error de carga", async () => {
    server.use(http.get(`${API}/api/reembolsos`, () => HttpResponse.json([])));
    const { unmount } = render(<PanelReembolsos />);
    expect(await screen.findByText("Sin reembolsos")).toBeInTheDocument();
    unmount();
    server.use(http.get(`${API}/api/reembolsos`, () => HttpResponse.json({ detail: "No autorizado" }, { status: 403 })));
    render(<PanelReembolsos />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });
});

describe("ModulePagos: reembolsos solo para admin", () => {
  const pagos = [
    { id_pago: 10, id_reserva: 7, monto: 100000, estado: "pagado", fecha_pago: "2026-12-01T10:00:00", metodo_pago: { nombre_metodo: "Efectivo" } },
    { id_pago: 11, id_reserva: 7, monto: 5000, estado: "pendiente", fecha_pago: "2026-12-01T10:00:00", metodo_pago: { nombre_metodo: "Efectivo" } },
  ] as unknown as Pago[];
  const props = { pagos, onUpdateEstado: async () => {}, onDelete: () => {} };

  it("un empleado no ve la pestaña ni la acción Reembolsar", () => {
    render(<ModulePagos {...props} />);
    expect(screen.queryByRole("tab", { name: "Reembolsos" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Reembolsar pago/ })).toBeNull();
  });

  it("un admin reembolsa solo pagos aprobados y ve la pestaña", async () => {
    server.use(
      http.get(`${API}/api/pagos/10/reembolsos`, () => HttpResponse.json(resumen())),
      http.get(`${API}/api/reembolsos`, () => HttpResponse.json([])),
    );
    render(<ModulePagos {...props} esAdmin />);
    expect(screen.getByRole("button", { name: "Reembolsar pago #10" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reembolsar pago #11" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Reembolsar pago #10" }));
    expect(await screen.findByText("Reembolsar pago #10")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    fireEvent.click(screen.getByRole("tab", { name: "Reembolsos" }));
    expect(await screen.findByText("Sin reembolsos")).toBeInTheDocument();
  });
});
