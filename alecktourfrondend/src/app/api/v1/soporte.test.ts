import { http, HttpResponse } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { API } from "../../../test/msw/handlers";
import { server } from "../../../test/msw/server";
import { apiFetch } from "./api";
import { CLAVE_SOPORTE, EVENTO_SOPORTE, entrarModoSoporte, minutosRestantes, modoSoporte, salirModoSoporte, tokenSoporte } from "./soporte";

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe("modo soporte", () => {
  it("sin sesión de soporte no hay token propio", () => {
    expect(modoSoporte()).toBeNull();
    expect(tokenSoporte()).toBeNull();
  });

  it("entrar guarda la sesión de la pestaña, fija la agencia y avisa", () => {
    const oyente = vi.fn();
    window.addEventListener(EVENTO_SOPORTE, oyente);
    entrarModoSoporte({ slug: "caribe-sol", agencia: "Caribe Sol", operador: "root", token: "tok-soporte" });
    window.removeEventListener(EVENTO_SOPORTE, oyente);
    expect(oyente).toHaveBeenCalled();
    expect(sessionStorage.getItem("agencia")).toBe("caribe-sol");
    expect(modoSoporte()?.agencia).toBe("Caribe Sol");
    expect(tokenSoporte()).toBe("tok-soporte");
  });

  it("vence a los 60 minutos (o en expira_en) y se limpia sola", () => {
    const inicio = new Date("2026-12-02T10:00:00Z").toISOString();
    entrarModoSoporte({ slug: "a-b-c", agencia: "ABC", operador: "root", inicio });
    const m = modoSoporte(Date.parse(inicio))!;
    expect(minutosRestantes(m, Date.parse(inicio) + 30 * 60000)).toBe(30);
    expect(modoSoporte(Date.parse(inicio) + 61 * 60000)).toBeNull();
    expect(sessionStorage.getItem(CLAVE_SOPORTE)).toBeNull();

    entrarModoSoporte({ slug: "a-b-c", agencia: "ABC", operador: "root", inicio, expira_en: "2026-12-02T10:10:00Z" });
    expect(modoSoporte(Date.parse(inicio) + 11 * 60000)).toBeNull();
  });

  it("un valor dañado se descarta", () => {
    sessionStorage.setItem(CLAVE_SOPORTE, "{no-json");
    expect(modoSoporte()).toBeNull();
    sessionStorage.setItem(CLAVE_SOPORTE, JSON.stringify({ agencia: "x" }));
    expect(modoSoporte()).toBeNull();
  });

  it("las peticiones de la pestaña usan el token de soporte", async () => {
    localStorage.setItem("token", "tok-normal");
    let recibido = "";
    server.use(
      http.get(`${API}/api/admin/sitio`, ({ request }) => {
        recibido = request.headers.get("Authorization") ?? "";
        return HttpResponse.json({});
      }),
    );
    entrarModoSoporte({ slug: "caribe-sol", agencia: "Caribe Sol", operador: "root", token: "tok-soporte" });
    await apiFetch("/admin/sitio");
    expect(recibido).toBe("Bearer tok-soporte");
    salirModoSoporte();
    await apiFetch("/admin/sitio");
    expect(recibido).toBe("Bearer tok-normal");
  });
});
