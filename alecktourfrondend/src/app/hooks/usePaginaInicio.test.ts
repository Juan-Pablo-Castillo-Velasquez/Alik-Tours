// Constructor de sitio: secciones del inicio con respaldo si el API falla.
import { renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { API } from "../../test/msw/handlers";
import { server } from "../../test/msw/server";
import { SECCIONES_INICIO_POR_DEFECTO } from "../components/sitio/seccionesInicio";
import { INICIO_CACHE_KEY, usePaginaInicio } from "./usePaginaInicio";

const configurada = {
  slug: "inicio",
  titulo: "Inicio",
  descripcion_seo: "Viajes a tu medida",
  es_inicio: true,
  secciones: [
    { id: 5, tipo: "inicio_resenas", orden: 0, visible: true, datos: {} },
    { id: 6, tipo: "inicio_hero", orden: 1, visible: true, datos: {} },
  ],
};

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe("usePaginaInicio", () => {
  it("mientras carga usa el orden de siempre y luego el configurado", async () => {
    server.use(http.get(`${API}/api/paginas/inicio`, () => HttpResponse.json(configurada)));
    const { result } = renderHook(() => usePaginaInicio());
    expect(result.current.secciones).toEqual(SECCIONES_INICIO_POR_DEFECTO);
    await waitFor(() => expect(result.current.secciones.map((s) => s.id)).toEqual([5, 6]));
    expect(result.current.descripcion).toBe("Viajes a tu medida");
    expect(JSON.parse(localStorage.getItem(INICIO_CACHE_KEY) ?? "{}").secciones).toHaveLength(2);
  });

  it("si el API falla se queda con el orden de siempre (nunca en blanco)", async () => {
    server.use(http.get(`${API}/api/paginas/inicio`, () => HttpResponse.json({ detail: "x" }, { status: 500 })));
    const { result } = renderHook(() => usePaginaInicio());
    await new Promise((r) => setTimeout(r, 30));
    expect(result.current.secciones).toEqual(SECCIONES_INICIO_POR_DEFECTO);
    expect(result.current.descripcion).toBeNull();
  });

  it("arranca con la última configuración guardada (sin saltos al recargar)", () => {
    localStorage.setItem(INICIO_CACHE_KEY, JSON.stringify({ descripcion_seo: null, secciones: configurada.secciones }));
    server.use(http.get(`${API}/api/paginas/inicio`, () => HttpResponse.json({ detail: "x" }, { status: 500 })));
    const { result } = renderHook(() => usePaginaInicio());
    expect(result.current.secciones.map((s) => s.tipo)).toEqual(["inicio_resenas", "inicio_hero"]);
  });

  it("ignora un guardado corrupto", () => {
    localStorage.setItem(INICIO_CACHE_KEY, "{no es json");
    server.use(http.get(`${API}/api/paginas/inicio`, () => HttpResponse.json({ detail: "x" }, { status: 500 })));
    const { result } = renderHook(() => usePaginaInicio());
    expect(result.current.secciones).toEqual(SECCIONES_INICIO_POR_DEFECTO);
  });
});
