import { describe, expect, it } from "vitest";
import { aFecha, diaMes, diasHasta, fechaHora, fechaLarga } from "./fechasSaas";

describe("fechasSaas", () => {
  it("interpreta las fechas sin zona como UTC y las muestra en Colombia", () => {
    expect(aFecha("2026-12-16T05:30:00")?.toISOString()).toBe("2026-12-16T05:30:00.000Z");
    expect(aFecha("2026-12-16T05:30:00Z")?.toISOString()).toBe("2026-12-16T05:30:00.000Z");
    expect(aFecha(null)).toBeNull();
    expect(aFecha("no")).toBeNull();
    // 03:00 UTC del 16 es todavía el 15 en Bogotá.
    expect(diaMes("2026-12-16T03:00:00")).toBe("15/12");
    expect(diaMes(null)).toBe("");
    expect(fechaLarga("2026-12-16T15:00:00")).toBe("16 de diciembre de 2026");
    expect(fechaLarga(undefined)).toBe("—");
    expect(fechaHora(null)).toBe("—");
    expect(fechaHora("2026-12-02T15:00:00")).toMatch(/2 (de )?dic/);
  });

  it("cuenta los días que faltan hacia arriba", () => {
    const ahora = Date.parse("2026-12-02T12:00:00Z");
    expect(diasHasta("2026-12-04T00:00:00", ahora)).toBe(2);
    expect(diasHasta("2026-12-02T13:00:00", ahora)).toBe(1);
    expect(diasHasta(null, ahora)).toBeNull();
  });
});
