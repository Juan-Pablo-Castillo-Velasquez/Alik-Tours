import { describe, expect, it } from "vitest";
import { contraste } from "./contrasteWcag";
import { equilibrarColor, FRANJAS } from "./equilibrarColor";

describe("equilibrarColor", () => {
  it("un rojo navideño encendido baja a un rojo profundo que sigue siendo rojo", () => {
    const r = equilibrarColor("#d0102a", FRANJAS.primarioClaro);
    expect(r).not.toBe("#d0102a");
    const [rr, gg, bb] = [1, 3, 5].map((i) => parseInt(r.slice(i, i + 2), 16));
    expect(rr).toBeGreaterThan(gg * 2);
    expect(rr).toBeGreaterThan(bb);
    // Con texto blanco encima sigue cumpliendo AA con holgura.
    expect(contraste(r, "#ffffff")!).toBeGreaterThan(7);
  });

  it("los colores que ya están en la franja (como el vino de la marca) no cambian", () => {
    expect(equilibrarColor("#6e1832", FRANJAS.primarioClaro)).toBe("#6e1832");
    expect(equilibrarColor("#0d5c73", FRANJAS.primarioClaro)).toBe("#0d5c73");
  });

  it("un valor que no es hex se devuelve igual", () => {
    expect(equilibrarColor("rojo", FRANJAS.primarioClaro)).toBe("rojo");
  });

  it("en modo oscuro un rojo chillón queda tan legible como el acento de la marca", () => {
    const r = equilibrarColor("#ff1a3c", FRANJAS.primarioOscuro);
    expect(r).not.toBe("#ff1a3c");
    // Igual que #c24d6e (acento de la marca en oscuro): sirve con texto blanco encima…
    expect(contraste(r, "#ffffff")!).toBeGreaterThanOrEqual(3.9);
    // …y se distingue del fondo casi negro.
    expect(contraste(r, "#0f0f10")!).toBeGreaterThan(3.5);
  });
});
