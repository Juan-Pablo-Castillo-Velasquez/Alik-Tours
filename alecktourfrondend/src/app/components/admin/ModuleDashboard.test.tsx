// El tablero saluda con el nombre registrado, no con el usuario sacado del
// correo (hallazgo QA). Sesiones viejas sin "nombre" lo piden a /usuarios/me.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { server } from "../../../test/msw/server";
import { API } from "../../../test/msw/handlers";
import { renderWithProviders } from "../../../test/renderWithProviders";
import ModuleDashboard from "./ModuleDashboard";

vi.mock("./DashboardAdmin", () => ({
  default: ({ nombreUsuario }: { nombreUsuario?: string }) => <p>{`Hola, ${nombreUsuario}`}</p>,
}));
vi.mock("../../services/dashboard.service", () => ({
  dashboardService: { getResumen: () => Promise.resolve({}), getResumenEmpleado: () => Promise.resolve({}) },
}));
vi.mock("../../services/reserva.service", () => ({
  reservaDetailService: { getActividadReciente: () => Promise.resolve([]) },
}));

beforeAll(() => server.listen({ onUnhandledRequest: "bypass" }));
afterAll(() => server.close());
afterEach(() => {
  server.resetHandlers();
  localStorage.clear();
});

const props = { setActiveModule: () => {}, onVerReserva: () => {}, onFiltrarModulo: () => {} };

describe("saludo del tablero", () => {
  it("usa el primer nombre registrado", async () => {
    renderWithProviders(<ModuleDashboard {...props} />, {
      sesion: { username: "ana.perez@viajessol.co", roles: ["admin"], nombre: "Ana Pérez" },
    });
    expect(await screen.findByText("Hola, Ana")).toBeInTheDocument();
  });

  it("una sesión sin nombre lo pide a /usuarios/me", async () => {
    server.use(http.get(`${API}/api/usuarios/me`, () => HttpResponse.json({ username: "x", nombre: "Laura Gómez" })));
    renderWithProviders(<ModuleDashboard {...props} />, { sesion: { username: "lgomez@sol.co", roles: ["admin"] } });
    expect(await screen.findByText("Hola, Laura")).toBeInTheDocument();
  });

  it("sin nombre registrado cae al usuario", async () => {
    server.use(http.get(`${API}/api/usuarios/me`, () => HttpResponse.json({ username: "x", nombre: null })));
    renderWithProviders(<ModuleDashboard {...props} />, { sesion: { username: "lgomez@sol.co", roles: ["admin"] } });
    expect(await screen.findByText("Hola, lgomez")).toBeInTheDocument();
  });
});
