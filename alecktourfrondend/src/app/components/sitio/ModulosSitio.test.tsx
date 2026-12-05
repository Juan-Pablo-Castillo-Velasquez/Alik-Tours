// Módulos del plan en el sitio público (hallazgo QA: una agencia en plan
// Inicial seguía ofreciendo Vuelos, Comunidad y Corporativo). Con
// GET /api/agencia/funciones el sitio oculta enlaces, la pestaña del buscador
// y las secciones de esos módulos, y sus rutas muestran "Esta sección no está
// disponible" sin hablar de planes.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { http, HttpResponse } from "msw";
import { server } from "../../../test/msw/server";
import { API } from "../../../test/msw/handlers";
import { renderWithProviders } from "../../../test/renderWithProviders";
import Footer from "../Footer";
import BuscadorInicio from "../inicio/BuscadorInicio";
import ModuloRequerido from "./ModuloRequerido";
import RenderSecciones from "./RenderSecciones";
import type { RegistroSecciones } from "./registroSecciones";
import { limpiarCacheFunciones, moduloDeRuta, moduloIncluido } from "../../hooks/useFuncionesAgencia";

vi.mock("../../context/TemaContext", () => ({ useTema: () => ({ temaActivo: null }) }));
vi.mock("../Navbar", () => ({ default: () => <nav>menú</nav> }));

const SIN_MODULOS = { modulo_vuelos: false, modulo_comunidad: false, modulo_empresas: false };

function plan(funciones: Record<string, boolean>, slug = "viajes-sol") {
  server.use(
    http.get(`${API}/api/agencia/funciones`, () =>
      HttpResponse.json({ slug, nombre: "Viajes Sol", plan: "inicial", estado: "activa", funciones }),
    ),
  );
}

beforeAll(() => server.listen({ onUnhandledRequest: "bypass" }));
afterAll(() => server.close());
afterEach(() => {
  server.resetHandlers();
  limpiarCacheFunciones();
  sessionStorage.clear();
});

describe("moduloDeRuta y moduloIncluido", () => {
  it("reconoce las rutas de cada módulo", () => {
    expect(moduloDeRuta("/vuelos")).toBe("vuelos");
    expect(moduloDeRuta("/vuelos/12?x=1")).toBe("vuelos");
    expect(moduloDeRuta("/comunidad/")).toBe("comunidad");
    expect(moduloDeRuta("/corporate")).toBe("corporativo");
    expect(moduloDeRuta("/vuelosx")).toBeNull();
    expect(moduloDeRuta("/packages")).toBeNull();
  });

  it("mientras carga: sí para la agencia 1, no para otra agencia (sin parpadeo)", () => {
    const cargando = { datos: null, cargando: true };
    expect(moduloIncluido("vuelos", cargando, true)).toBe(true);
    expect(moduloIncluido("vuelos", cargando, false)).toBe(false);
  });

  it("sin respuesta del backend se muestra como siempre; con respuesta, lo que diga el plan", () => {
    expect(moduloIncluido("vuelos", { datos: null, cargando: false }, false)).toBe(true);
    const datos = { slug: "s", nombre: "S", plan: "inicial", estado: "activa", funciones: { modulo_vuelos: false } };
    expect(moduloIncluido("vuelos", { datos, cargando: false }, true)).toBe(false);
    expect(moduloIncluido("comunidad", { datos, cargando: false }, false)).toBe(true);
  });
});

describe("sitio de una agencia cuyo plan no trae Vuelos, Comunidad ni Corporativo", () => {
  it("el pie no enlaza esos módulos", async () => {
    plan(SIN_MODULOS);
    renderWithProviders(<Footer />);
    await waitFor(() => expect(screen.queryByRole("link", { name: "Vuelos" })).not.toBeInTheDocument());
    expect(screen.getByRole("link", { name: "Contacto" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Comunidad y videos" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /corporativos/i })).not.toBeInTheDocument();
  });

  it("con el plan completo el pie sí los enlaza", async () => {
    plan({ modulo_vuelos: true, modulo_comunidad: true, modulo_empresas: true });
    renderWithProviders(<Footer />);
    expect(await screen.findByRole("link", { name: "Vuelos" })).toHaveAttribute("href", "/vuelos");
    expect(screen.getByRole("link", { name: "Comunidad y videos" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Viajes Corporativos" })).toBeInTheDocument();
  });

  it("el buscador del inicio no ofrece la pestaña Vuelos y arranca en Hoteles", async () => {
    plan(SIN_MODULOS);
    sessionStorage.setItem("agencia", "viajes-sol");
    renderWithProviders(<BuscadorInicio />);
    await waitFor(() => expect(screen.getByRole("tab", { name: "Hoteles" })).toHaveAttribute("aria-selected", "true"));
    expect(screen.queryByRole("tab", { name: "Vuelos" })).not.toBeInTheDocument();
  });

  it("la ruta de un módulo no incluido muestra 'Esta sección no está disponible', sin hablar de planes", async () => {
    plan(SIN_MODULOS);
    sessionStorage.setItem("agencia", "viajes-sol");
    renderWithProviders(
      <ModuloRequerido modulo="vuelos">
        <p>Página de vuelos</p>
      </ModuloRequerido>,
    );
    expect(await screen.findByRole("heading", { name: "Esta sección no está disponible" })).toBeInTheDocument();
    expect(screen.queryByText("Página de vuelos")).not.toBeInTheDocument();
    expect(screen.queryByText(/\bplan(es)?\b/i)).not.toBeInTheDocument();
  });

  it("mientras carga, otra agencia no pinta la página del módulo (ni la muestra y la quita)", () => {
    server.use(http.get(`${API}/api/agencia/funciones`, () => new Promise(() => {})));
    sessionStorage.setItem("agencia", "viajes-sol");
    renderWithProviders(
      <ModuloRequerido modulo="comunidad">
        <p>Página de comunidad</p>
      </ModuloRequerido>,
    );
    expect(screen.queryByText("Página de comunidad")).not.toBeInTheDocument();
    expect(screen.queryByText("Esta sección no está disponible")).not.toBeInTheDocument();
  });

  it("la agencia 1 (sin agencia en la URL) ve la página mientras carga, como siempre", () => {
    server.use(http.get(`${API}/api/agencia/funciones`, () => new Promise(() => {})));
    renderWithProviders(
      <ModuloRequerido modulo="vuelos">
        <p>Página de vuelos</p>
      </ModuloRequerido>,
    );
    expect(screen.getByText("Página de vuelos")).toBeInTheDocument();
  });

  it("el inicio no pinta las secciones de vuelos ni de videos de la comunidad", async () => {
    plan(SIN_MODULOS);
    const registro: RegistroSecciones = Object.fromEntries(
      ["inicio_hero", "inicio_ofertas_vuelos", "inicio_banner_combo", "inicio_videos", "destacados"].map((tipo) => [
        tipo,
        ({ datos }: { datos: Record<string, unknown> }) => <div data-testid="seccion">{`${tipo}:${String(datos.fuente ?? "")}`}</div>,
      ]),
    );
    const secciones = [
      { id: 1, tipo: "inicio_hero", orden: 0, visible: true, datos: {} },
      { id: 2, tipo: "inicio_ofertas_vuelos", orden: 1, visible: true, datos: {} },
      { id: 3, tipo: "inicio_banner_combo", orden: 2, visible: true, datos: {} },
      { id: 4, tipo: "inicio_videos", orden: 3, visible: true, datos: {} },
      { id: 5, tipo: "destacados", orden: 4, visible: true, datos: { fuente: "vuelos" } },
      { id: 6, tipo: "destacados", orden: 5, visible: true, datos: { fuente: "paquetes" } },
    ];
    render(
      <MemoryRouter>
        <RenderSecciones secciones={secciones} registro={registro} />
      </MemoryRouter>,
    );
    await waitFor(() =>
      expect(screen.getAllByTestId("seccion").map((e) => e.textContent)).toEqual(["inicio_hero:", "destacados:paquetes"]),
    );
  });
});
