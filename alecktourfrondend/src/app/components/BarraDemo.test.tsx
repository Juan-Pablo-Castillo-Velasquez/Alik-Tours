import { describe, expect, it } from "vitest";
import { debeMostrarBarraDemo } from "./BarraDemo";

describe("debeMostrarBarraDemo", () => {
  it("se muestra en el sitio de la demo (agencia por defecto)", () => {
    expect(debeMostrarBarraDemo("/", null, undefined)).toBe(true);
    expect(debeMostrarBarraDemo("/hoteles", null, undefined)).toBe(true);
  });
  it("no se muestra en el sitio de otra agencia, en el panel, la consola ni la página de venta", () => {
    expect(debeMostrarBarraDemo("/", "viajes-sol", undefined)).toBe(false);
    expect(debeMostrarBarraDemo("/admin", null, undefined)).toBe(false);
    expect(debeMostrarBarraDemo("/consola", null, undefined)).toBe(false);
    expect(debeMostrarBarraDemo("/para-agencias", null, undefined)).toBe(false);
  });
  it("se apaga con VITE_DEMO_PLATAFORMA=false", () => {
    expect(debeMostrarBarraDemo("/", null, "false")).toBe(false);
  });
});
