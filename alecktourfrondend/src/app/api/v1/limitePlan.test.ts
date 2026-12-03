import { http, HttpResponse } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { API } from "../../../test/msw/handlers";
import { server } from "../../../test/msw/server";
import { apiFetch } from "./api";
import { EVENTO_LIMITE_PLAN, extraerLimitePlan, mensajeLimitePlan } from "./limitePlan";

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe("límite del plan", () => {
  it("reconoce el código en la raíz o dentro de detail", () => {
    expect(extraerLimitePlan({ codigo: "limite_plan", clave: "max_productos" })?.clave).toBe("max_productos");
    expect(extraerLimitePlan({ detail: { codigo: "modulo_no_incluido", clave: "modulo_vuelos" } })?.codigo).toBe("modulo_no_incluido");
    expect(extraerLimitePlan({ detail: "Requiere admin" })).toBeNull();
    expect(extraerLimitePlan(null)).toBeNull();
  });

  it("arma el mensaje claro del doc de producto", () => {
    expect(mensajeLimitePlan({ codigo: "limite_plan", clave: "max_productos", limite: 30, uso: 30, plan: "inicial" })).toBe(
      "Tu plan Inicial permite 30 productos. Mejora tu plan para agregar más.",
    );
    expect(mensajeLimitePlan({ codigo: "limite_plan", clave: "max_documentos_dian_mes", limite: 300, plan: "profesional" })).toBe(
      "Tu plan Profesional permite 300 documentos DIAN al mes. Mejora tu plan para agregar más.",
    );
    expect(mensajeLimitePlan({ codigo: "limite_plan" })).toBe("Tu plan llegó a su límite. Mejora tu plan para agregar más.");
    expect(mensajeLimitePlan({ codigo: "modulo_no_incluido", clave: "modulo_vuelos", plan: "inicial" })).toBe(
      "Módulo de vuelos: no está incluido en el plan Inicial. Mejora tu plan para usarlo.",
    );
    expect(mensajeLimitePlan({ codigo: "modulo_no_incluido" })).toMatch(/^Este módulo: no está incluido en tu plan/);
  });

  it("con el formato de la API (codigo junto a detail) muestra detail tal cual", async () => {
    server.use(
      http.post(`${API}/api/paquetes`, () =>
        HttpResponse.json(
          { detail: "Tu plan Inicial permite 30 productos. Mejora tu plan para agregar más.", codigo: "limite_plan", clave: "max_productos", limite: 30, uso: 30, plan: "inicial" },
          { status: 403 },
        ),
      ),
    );
    const oyente = vi.fn();
    window.addEventListener(EVENTO_LIMITE_PLAN, oyente);
    const error = await apiFetch("/paquetes", { method: "POST", body: {} }).catch((e) => e);
    window.removeEventListener(EVENTO_LIMITE_PLAN, oyente);
    expect(error.message).toBe("Tu plan Inicial permite 30 productos. Mejora tu plan para agregar más.");
    expect(error.datos.codigo).toBe("limite_plan");
    expect(oyente).toHaveBeenCalledTimes(1);
  });

  it("un 403 limite_plan sin texto arma el mensaje claro y avisa a toda la app", async () => {
    server.use(
      http.post(`${API}/api/hoteles`, () =>
        HttpResponse.json(
          { detail: { codigo: "limite_plan", clave: "max_productos", limite: 30, uso: 30, plan: "inicial" } },
          { status: 403 },
        ),
      ),
    );
    const oyente = vi.fn();
    window.addEventListener(EVENTO_LIMITE_PLAN, oyente);
    const error = await apiFetch("/hoteles", { method: "POST", body: { nombre: "x" } }).catch((e) => e);
    window.removeEventListener(EVENTO_LIMITE_PLAN, oyente);
    expect(error.message).toBe("Tu plan Inicial permite 30 productos. Mejora tu plan para agregar más.");
    expect(error.status).toBe(403);
    expect(error.limitePlan.clave).toBe("max_productos");
    expect(oyente).toHaveBeenCalledTimes(1);
    expect((oyente.mock.calls[0][0] as CustomEvent).detail.plan).toBe("inicial");
  });

  it("un 403 cualquiera no dispara el aviso de plan", async () => {
    server.use(http.get(`${API}/api/admin/x`, () => HttpResponse.json({ detail: "No autorizado" }, { status: 403 })));
    const oyente = vi.fn();
    window.addEventListener(EVENTO_LIMITE_PLAN, oyente);
    await apiFetch("/admin/x").catch(() => null);
    window.removeEventListener(EVENTO_LIMITE_PLAN, oyente);
    expect(oyente).not.toHaveBeenCalled();
  });
});
