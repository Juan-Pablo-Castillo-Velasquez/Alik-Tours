import { render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { API } from "../../test/msw/handlers";
import { saasHandlers, suscripcion } from "../../test/msw/saas";
import { server } from "../../test/msw/server";
import { estaBloqueada, modulosNoIncluidos, SuscripcionProvider, useSuscripcion } from "./SuscripcionContext";

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function Ver() {
  const { suscripcion: s, funciones, cargando } = useSuscripcion();
  return (
    <p>
      {cargando ? "cargando" : (s?.estado ?? "sin-suscripcion")} · {funciones ? JSON.stringify(funciones) : "sin-funciones"}
    </p>
  );
}

describe("SuscripcionContext", () => {
  it("carga la suscripción y las funciones del plan", async () => {
    server.use(
      ...saasHandlers(),
      http.get(`${API}/api/agencia/funciones`, () =>
        HttpResponse.json({ slug: "a", nombre: "A", plan: "inicial", estado: "activa", funciones: { modulo_vuelos: false } }),
      ),
    );
    render(<SuscripcionProvider activo><Ver /></SuscripcionProvider>);
    expect(await screen.findByText(/^prueba · {"modulo_vuelos":false}/)).toBeInTheDocument();
  });

  it("un 404 o 403 deja el panel sin suscripción", async () => {
    server.use(
      http.get(`${API}/api/mi-suscripcion`, () => HttpResponse.json({ detail: "No" }, { status: 403 })),
      http.get(`${API}/api/agencia/funciones`, () => HttpResponse.json({ detail: "No" }, { status: 404 })),
    );
    render(<SuscripcionProvider activo><Ver /></SuscripcionProvider>);
    expect(await screen.findByText("sin-suscripcion · sin-funciones")).toBeInTheDocument();
  });

  it("inactivo (empleado) no consulta nada", async () => {
    render(<SuscripcionProvider activo={false}><Ver /></SuscripcionProvider>);
    await waitFor(() => expect(screen.getByText("sin-suscripcion · sin-funciones")).toBeInTheDocument());
  });

  it("bloquea solo suspendida o cancelada, nunca al fundador; oculta módulos no incluidos", () => {
    expect(estaBloqueada(suscripcion({ estado: "suspendida" }))).toBe(true);
    expect(estaBloqueada(suscripcion({ estado: "cancelada" }))).toBe(true);
    expect(estaBloqueada(suscripcion({ estado: "vencida" }))).toBe(false);
    expect(estaBloqueada(suscripcion({ estado: "suspendida", es_fundador: true }))).toBe(false);
    expect(estaBloqueada(null)).toBe(false);
    expect(modulosNoIncluidos({ modulo_vuelos: false, modulo_comunidad: true, modulo_iot: false })).toEqual(["vuelos", "iot"]);
    expect(modulosNoIncluidos(null)).toEqual([]);
  });
});
