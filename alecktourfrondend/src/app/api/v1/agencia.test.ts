import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { agenciaActual, CABECERA_AGENCIA, conAgencia } from "./agencia";

function irA(busqueda: string) {
  window.history.replaceState({}, "", `/${busqueda}`);
}

describe("agencia (multi-agencia)", () => {
  beforeEach(() => {
    sessionStorage.clear();
    irA("");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    sessionStorage.clear();
    irA("");
  });

  it("por defecto no hay agencia y no se agrega la cabecera", () => {
    expect(agenciaActual()).toBeNull();
    const init = { method: "GET" };
    expect(conAgencia(init)).toBe(init);
  });

  it("toma ?agencia= de la URL y la recuerda en la pestaña", () => {
    irA("?agencia=Viajes-Sol");
    expect(agenciaActual()).toBe("viajes-sol");
    irA("");
    expect(agenciaActual()).toBe("viajes-sol");
    expect(sessionStorage.getItem("agencia")).toBe("viajes-sol");
  });

  it("?agencia= vacío olvida la guardada", () => {
    sessionStorage.setItem("agencia", "viajes-sol");
    irA("?agencia=");
    expect(agenciaActual()).toBeNull();
  });

  it("ignora slugs inválidos", () => {
    irA("?agencia=<script>");
    expect(agenciaActual()).toBeNull();
  });

  it("usa VITE_AGENCIA si no hay otra", () => {
    vi.stubEnv("VITE_AGENCIA", "agencia-env");
    expect(agenciaActual()).toBe("agencia-env");
    sessionStorage.setItem("agencia", "de-la-url");
    expect(agenciaActual()).toBe("de-la-url");
  });

  it("agrega X-Agencia conservando las demás cabeceras", () => {
    irA("?agencia=viajes-sol");
    const init = conAgencia({ headers: { Authorization: "Bearer t" } });
    const headers = new Headers(init.headers);
    expect(headers.get(CABECERA_AGENCIA)).toBe("viajes-sol");
    expect(headers.get("Authorization")).toBe("Bearer t");
  });
});
