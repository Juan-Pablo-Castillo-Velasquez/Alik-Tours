import { describe, expect, it } from "vitest";
import { avisoVencimiento, formatearVencimiento } from "./vencimientoReserva";

describe("avisoVencimiento", () => {
  const ahora = new Date("2026-12-01T12:00:00Z");

  it("muestra la fecha de vencimiento de una reserva pendiente", () => {
    const texto = avisoVencimiento({ estado: "pendiente", expira_en: "2026-12-03T15:30:00Z", saldo_pendiente: 1000 }, ahora);
    expect(texto).toContain("Vence el");
    expect(texto).toContain("si no se paga");
    expect(texto).toContain(formatearVencimiento("2026-12-03T15:30:00Z"));
  });

  it("usa la hora de Colombia (UTC-5)", () => {
    expect(formatearVencimiento("2026-12-03T15:30:00Z")).toMatch(/10:30/);
  });

  it("no aplica a reservas confirmadas, sin vencimiento o ya pagadas", () => {
    expect(avisoVencimiento({ estado: "confirmada", expira_en: "2026-12-03T15:30:00Z" }, ahora)).toBeNull();
    expect(avisoVencimiento({ estado: "pendiente", expira_en: null }, ahora)).toBeNull();
    expect(avisoVencimiento({ estado: "pendiente", expira_en: "2026-12-03T15:30:00Z", saldo_pendiente: 0 }, ahora)).toBeNull();
  });

  it("avisa si ya venció", () => {
    expect(avisoVencimiento({ estado: "pendiente", expira_en: "2026-11-30T15:30:00Z" }, ahora)).toBe(
      "Esta reserva venció por falta de pago.",
    );
  });
});
