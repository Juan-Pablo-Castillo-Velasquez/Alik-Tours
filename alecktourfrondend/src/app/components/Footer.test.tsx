// Sitio de una agencia del SaaS: el pie y la franja de confianza no deben
// mostrar datos de Alik Tours (RNT, fundadores) en el sitio de otra agencia,
// y sí la marca de la plataforma y la franja de prueba según
// GET /api/agencia/funciones (docs/API-SAAS.md §2.3). Hallazgo de QA e2e.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { server } from "../../test/msw/server";
import { API } from "../../test/msw/handlers";
import { renderWithProviders } from "../../test/renderWithProviders";
import Footer from "./Footer";
import FranjaConfianza from "./inicio/FranjaConfianza";
import { limpiarCacheFunciones } from "../hooks/useFuncionesAgencia";

vi.mock("../context/TemaContext", () => ({ useTema: () => ({ temaActivo: null }) }));

const sitioSinRnt = vi.hoisted(() => ({ rnt: "" as string }));
vi.mock("../context/SitioContext", async (original) => {
  const real = await original<typeof import("../context/SitioContext")>();
  return {
    ...real,
    useSitio: () => {
      const base = real.useSitio();
      return { ...base, sitio: { ...base.sitio, nombre_comercial: "Viajes Sol", rnt: sitioSinRnt.rnt } };
    },
  };
});

function funciones(datos: Record<string, unknown>) {
  server.use(http.get(`${API}/api/agencia/funciones`, () => HttpResponse.json({ funciones: {}, plan: "prueba", estado: "prueba", ...datos })));
}

beforeAll(() => server.listen({ onUnhandledRequest: "bypass" }));
afterAll(() => server.close());
afterEach(() => {
  server.resetHandlers();
  limpiarCacheFunciones();
  sitioSinRnt.rnt = "";
});

describe("pie del sitio de una agencia del SaaS", () => {
  it("una agencia en prueba muestra 'Hecho con AlikTours' y la franja de prueba, sin los fundadores de Alik Tours", async () => {
    funciones({ slug: "viajes-sol", nombre: "Viajes Sol", mostrar_marca_plataforma: true, sitio_en_prueba: true });
    renderWithProviders(<Footer />);
    expect(await screen.findByText("Sitio en periodo de prueba")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "AlikTours" })).toHaveAttribute("href", "/para-agencias");
    expect(screen.queryByText(/fundada por/i)).not.toBeInTheDocument();
  });

  it("Alik Tours (agencia 1) conserva los fundadores y no lleva marca de plataforma ni franja", async () => {
    funciones({ slug: "aliktours", nombre: "Alik Tours", plan: "fundador", estado: "activa", mostrar_marca_plataforma: false, sitio_en_prueba: false });
    renderWithProviders(<Footer />);
    await waitFor(() => expect(screen.getByText(/fundada por/i)).toBeInTheDocument());
    expect(screen.queryByText("Sitio en periodo de prueba")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "AlikTours" })).not.toBeInTheDocument();
  });
});

describe("franja de confianza", () => {
  it("sin RNT registrado no muestra el RNT de Alik Tours", () => {
    renderWithProviders(<FranjaConfianza />);
    expect(screen.queryByText(/224224/)).not.toBeInTheDocument();
    expect(screen.queryByText("Agencia registrada")).not.toBeInTheDocument();
  });

  it("muestra el RNT que la agencia registró", () => {
    sitioSinRnt.rnt = "98765";
    renderWithProviders(<FranjaConfianza />);
    expect(screen.getByText("Registro Nacional de Turismo 98765")).toBeInTheDocument();
  });
});
