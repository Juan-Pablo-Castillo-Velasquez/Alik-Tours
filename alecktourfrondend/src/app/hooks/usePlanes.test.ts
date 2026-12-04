import { renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { API } from "../../test/msw/handlers";
import { server } from "../../test/msw/server";
import { planesApi } from "../../test/msw/saas";
import { PLANES_REFERENCIA } from "../content/plataforma";
import { usePlanes } from "./usePlanes";

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe("usePlanes", () => {
  it("usa los precios de la API (sin la prueba ni los ocultos) y en orden", async () => {
    server.use(
      http.get(`${API}/api/planes`, () =>
        HttpResponse.json({
          planes: [
            { ...planesApi[2], descripcion: null },
            { clave: "prueba", nombre: "Prueba", precio_mensual_cop: 0, precio_anual_cop: 0, limites: {} },
            planesApi[0],
            { ...planesApi[1], visible: false },
          ],
          dias_prueba: 14,
        }),
      ),
    );
    const { result } = renderHook(() => usePlanes());
    await waitFor(() => expect(result.current.origen).toBe("api"));
    expect(result.current.planes.map((p) => p.clave)).toEqual(["inicial", "empresarial"]);
    expect(result.current.planes[0].precio_mensual_cop).toBe(139_000);
    // Sin descripción en la API, se toma la del doc de producto.
    expect(result.current.planes[1].descripcion).toMatch(/Mayoristas/);
  });

  it("si la ruta aún no existe, muestra los valores de referencia", async () => {
    server.use(http.get(`${API}/api/planes`, () => HttpResponse.json({ detail: "Not Found" }, { status: 404 })));
    const { result } = renderHook(() => usePlanes());
    await waitFor(() => expect(result.current.cargando).toBe(false));
    expect(result.current.origen).toBe("referencia");
    expect(result.current.planes).toEqual(PLANES_REFERENCIA);
  });

  it("una lista vacía deja los de referencia", async () => {
    server.use(http.get(`${API}/api/planes`, () => HttpResponse.json({ planes: [] })));
    const { result } = renderHook(() => usePlanes());
    await waitFor(() => expect(result.current.cargando).toBe(false));
    expect(result.current.origen).toBe("referencia");
  });
});
