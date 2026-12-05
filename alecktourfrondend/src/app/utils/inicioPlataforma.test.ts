import { describe, expect, it } from "vitest";
import { inicioEsPaginaDeVenta } from "./inicioPlataforma";

const base = { hostname: "alik-tours.vercel.app", agencia: null, demo: false, dominio: "alik-tours.vercel.app" };

describe("inicioEsPaginaDeVenta", () => {
  it("en el dominio de la plataforma la raíz es la página de venta", () => {
    expect(inicioEsPaginaDeVenta(base)).toBe(true);
  });
  it("con la demo abierta, otra agencia o el dominio de una agencia, la raíz es el inicio de la agencia", () => {
    expect(inicioEsPaginaDeVenta({ ...base, demo: true })).toBe(false);
    expect(inicioEsPaginaDeVenta({ ...base, agencia: "viajes-sol" })).toBe(false);
    expect(inicioEsPaginaDeVenta({ ...base, hostname: "viajessol.com" })).toBe(false);
    expect(inicioEsPaginaDeVenta({ ...base, demoPlataforma: "false" })).toBe(false);
  });
});
