// Integración del SaaS en el panel: la consola solo para superadmin, el
// banner de la suscripción, el bloqueo por suspensión, ?modulo= y los módulos
// que el plan no incluye.
import { screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { API } from "../../test/msw/handlers";
import { agenciasApi, metricasApi, saasHandlers, suscripcion } from "../../test/msw/saas";
import { server } from "../../test/msw/server";
import { renderWithProviders } from "../../test/renderWithProviders";
import type { MiSuscripcion } from "../services/saas.service";
import AdminDashboard from "./Admindashboard";
import ConsolaPlataforma from "./ConsolaPlataforma";
import { entrarModoSoporte, salirModoSoporte } from "../api/v1/soporte";

vi.mock("../context/TemaContext", () => ({ useTema: () => ({ refrescarTemaActivo: async () => {} }) }));
// Pantallas del panel ajenas a esta prueba (tienen sus propias pruebas).
vi.mock("../components/admin/ModuleDashboard", () => ({ default: () => <p>Tablero</p> }));
vi.mock("../components/admin/AdminHeader", () => ({ default: () => <header>Encabezado</header> }));
window.scrollTo = () => {};

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function backend(s: MiSuscripcion | null, funciones: Record<string, boolean> = {}) {
  server.use(
    http.get(`${API}/api/mi-suscripcion`, () =>
      s ? HttpResponse.json(s) : HttpResponse.json({ detail: "Sin suscripción" }, { status: 404 }),
    ),
    http.get(`${API}/api/agencia/funciones`, () =>
      HttpResponse.json({ slug: "a", nombre: "A", plan: "inicial", estado: "activa", funciones }),
    ),
    http.get(`${API}/api/plataforma/metricas`, () => HttpResponse.json(metricasApi)),
    http.get(`${API}/api/plataforma/agencias`, () => HttpResponse.json(agenciasApi)),
    ...saasHandlers(),
    // Todo lo demás del panel (listados, contadores): vacío.
    http.get(`${API}/*`, () => HttpResponse.json([])),
  );
}

describe("Panel con SaaS", () => {
  it("un admin de agencia no ve la consola de la plataforma; sí Primeros pasos y Mi plan", async () => {
    backend(suscripcion());
    renderWithProviders(<AdminDashboard />, { sesion: { username: "admin@sol.test", roles: ["admin"] } });
    await waitFor(() => expect(screen.getByRole("button", { name: /Mi plan/ })).toBeInTheDocument());
    expect(screen.getByRole("button", { name: /Primeros pasos/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Consola de la plataforma/ })).not.toBeInTheDocument();
  });

  it("?modulo=plataforma no abre la consola sin el rol", async () => {
    backend(suscripcion());
    renderWithProviders(<AdminDashboard />, { sesion: { roles: ["admin"] }, ruta: "/admin?modulo=plataforma" });
    window.history.pushState({}, "", "/admin?modulo=plataforma");
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Consola de la plataforma" })).not.toBeInTheDocument());
    window.history.pushState({}, "", "/");
  });

  it("el superadmin tiene su propia consola (/consola), aparte del panel de las agencias", async () => {
    backend(null);
    renderWithProviders(<ConsolaPlataforma />, { sesion: { username: "root", roles: ["superadmin"] }, ruta: "/consola" });
    expect(await screen.findByRole("heading", { name: "Consola de la plataforma" })).toBeInTheDocument();
    expect(await screen.findByText("$ 881.500")).toBeInTheDocument();
    // Sin los módulos de una agencia.
    expect(screen.queryByRole("button", { name: /Mi agencia/ })).not.toBeInTheDocument();
  });

  it("el panel de una agencia nunca muestra la consola de la plataforma", async () => {
    backend(suscripcion({ aviso: null }));
    renderWithProviders(<AdminDashboard />, { sesion: { roles: ["admin"] }, ruta: "/admin?modulo=plataforma" });
    await screen.findAllByRole("button", { name: /Mi agencia/ });
    expect(screen.queryByRole("button", { name: /Consola de la plataforma/ })).not.toBeInTheDocument();
  });

  it("muestra el banner de prueba y oculta los módulos que el plan no incluye", async () => {
    backend(suscripcion({ aviso: null, dias_restantes: 5 }), { modulo_vuelos: false, modulo_comunidad: true });
    renderWithProviders(<AdminDashboard />, { sesion: { roles: ["admin"] } });
    expect(await screen.findByText("Te quedan 5 días de prueba.")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("button", { name: /^Vuelos$/ })).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: /Comunidad y videos/ })).toBeInTheDocument();
  });

  it("agencia suspendida: los módulos quedan bloqueados salvo Mi plan", async () => {
    backend(suscripcion({ estado: "suspendida", aviso: null }));
    renderWithProviders(<AdminDashboard />, { sesion: { roles: ["admin"] } });
    expect(await screen.findByRole("heading", { name: "Tu cuenta está suspendida" })).toBeInTheDocument();
    const bloqueo = screen.getByRole("region", { name: "Tu cuenta está suspendida" });
    within(bloqueo).getByRole("button", { name: "Pagar mi plan" }).click();
    expect(await screen.findByRole("heading", { name: "Mi plan" })).toBeInTheDocument();
  });

  it("la agencia fundadora (sin suscripción) no ve banner ni Mi plan", async () => {
    backend(suscripcion({ es_fundador: true, estado: "activa", aviso: null }));
    renderWithProviders(<AdminDashboard />, { sesion: { roles: ["admin"] } });
    await waitFor(() => expect(screen.getByRole("button", { name: /Reservas/ })).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: /Mi plan/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/días de prueba/)).not.toBeInTheDocument();
  });

  it("en modo soporte el panel muestra 'Soporte de plataforma', no 'Administrador'", async () => {
    backend(suscripcion({ aviso: null }));
    entrarModoSoporte({
      slug: "sol",
      agencia: "Viajes Sol",
      operador: "root",
      token: "t-soporte",
      expira_en: new Date(Date.now() + 30 * 60_000).toISOString(),
      id_sesion: 3,
      solo_lectura: true,
    });
    try {
      renderWithProviders(<AdminDashboard />, { sesion: { username: "root", roles: ["superadmin"] } });
      expect(await screen.findAllByText("Soporte de plataforma")).not.toHaveLength(0);
      expect(screen.queryByText("Administrador")).not.toBeInTheDocument();
    } finally {
      salirModoSoporte();
    }
  });
});
