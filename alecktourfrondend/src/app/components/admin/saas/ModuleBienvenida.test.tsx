// Asistente de primeros pasos: el progreso sale de los endpoints reales
// (/admin/sitio, /pagos/configuracion, /facturacion/config, /admin/paginas)
// y de los productos del panel; cada paso lleva a su módulo; se oculta y reabre.
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { API } from "../../../../test/msw/handlers";
import { suscripcion } from "../../../../test/msw/saas";
import { server } from "../../../../test/msw/server";
import { SuscripcionProvider } from "../../../context/SuscripcionContext";
import ModuleBienvenida, { TarjetaPrimerosPasos } from "./ModuleBienvenida";

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const sitio = (parcial = {}) => ({
  nombre_comercial: "Viajes Sol",
  logo_url: "/uploads/logo.png",
  rnt: null,
  razon_social: "Viajes Sol SAS",
  nit: "900123456",
  ...parcial,
});

function datos({ pasarela = "simulada", faltantes = ["resolucion_numero"], rnt = null as string | null } = {}) {
  server.use(
    http.get(`${API}/api/mi-suscripcion`, () => HttpResponse.json(suscripcion())),
    http.get(`${API}/api/agencia/funciones`, () => HttpResponse.json({ detail: "x" }, { status: 404 })),
    http.get(`${API}/api/admin/sitio`, () => HttpResponse.json(sitio({ rnt }))),
    http.get(`${API}/api/pagos/configuracion`, () => HttpResponse.json({ pasarela, stripe_publishable_key: null })),
    http.get(`${API}/api/facturacion/config`, () => HttpResponse.json({ config: {}, faltantes, alertas: [], numeracion: {}, proveedores: [] })),
    http.get(`${API}/api/admin/paginas`, () =>
      HttpResponse.json([{ id: 1, slug: "inicio", titulo: "Inicio", estado: "publicada", es_inicio: true, en_menu: false, orden_menu: 0, descripcion_seo: null, fecha_actualizacion: null, total_secciones: 3 }]),
    ),
  );
}

const productos = { hoteles: [{ nombre_hotel: "Hotel Mar" }], paquetes: [{ nombre_paquete: "Ejemplo Tour", activo: true }] };

describe("ModuleBienvenida", () => {
  it("calcula el progreso con los datos reales y enlaza cada paso a su módulo", async () => {
    datos();
    const onIr = vi.fn();
    render(
      <SuscripcionProvider activo>
        <ModuleBienvenida {...productos} onIr={onIr} />
      </SuscripcionProvider>,
    );
    const barra = await screen.findByRole("progressbar", { name: "Avance de los primeros pasos" });
    // Hechos: marca y primer producto (hotel propio). Pendientes: legal (RNT), pagos, facturación, página, publicar.
    await waitFor(() => expect(barra).toHaveAttribute("aria-valuetext", "2 de 7 pasos completos"));
    expect(screen.getByText("Falta: RNT")).toBeInTheDocument();
    expect(screen.getByText(/Para publicar te falta: datos legales y rnt, métodos de pago/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Completar datos legales/ }));
    expect(onIr).toHaveBeenCalledWith("sitio");
    await userEvent.click(screen.getByRole("button", { name: /Abrir Facturación/ }));
    expect(onIr).toHaveBeenCalledWith("facturacion");
  });

  it("el paso de pagos se puede confirmar a mano cuando se cobra por transferencia", async () => {
    datos({ rnt: "12345", faltantes: [] });
    render(
      <SuscripcionProvider activo>
        <ModuleBienvenida {...productos} onIr={() => {}} />
      </SuscripcionProvider>,
    );
    const barra = await screen.findByRole("progressbar");
    await waitFor(() => expect(barra).toHaveAttribute("aria-valuenow", "4"));
    await userEvent.click(screen.getByRole("checkbox", { name: /Ya cobro por transferencia o Nequi/ }));
    await waitFor(() => expect(barra).toHaveAttribute("aria-valuenow", "6"));
    // Con lo obligatorio listo y el inicio publicado, "Publicar tu sitio" también queda hecho.
    expect(screen.getByText(/Lo obligatorio está completo/)).toBeInTheDocument();
  });

  it("la tarjeta del Dashboard se oculta y se vuelve a mostrar desde Primeros pasos", async () => {
    datos();
    const user = userEvent.setup();
    const { unmount } = render(
      <SuscripcionProvider activo>
        <TarjetaPrimerosPasos {...productos} onIr={() => {}} />
      </SuscripcionProvider>,
    );
    const tarjeta = await screen.findByRole("region", { name: "Primeros pasos" });
    expect(within(tarjeta).getByText("Sigue: datos legales y rnt")).toBeInTheDocument();
    await user.click(within(tarjeta).getByRole("button", { name: "Ocultar" }));
    expect(screen.queryByRole("region", { name: "Primeros pasos" })).not.toBeInTheDocument();
    unmount();

    render(
      <SuscripcionProvider activo>
        <ModuleBienvenida {...productos} onIr={() => {}} />
      </SuscripcionProvider>,
    );
    await user.click(await screen.findByRole("button", { name: "Mostrarla otra vez" }));
    expect(screen.getByText(/El avance también se ve en el Dashboard/)).toBeInTheDocument();
  });
});
