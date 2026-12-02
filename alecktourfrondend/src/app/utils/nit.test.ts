// Unidad: dígito de verificación del NIT (módulo Facturación del admin).
import { describe, expect, it } from "vitest";
import { calcularDv, dvValido, limpiarNit } from "./nit";

describe("calcularDv", () => {
  it.each([
    ["800197268", 4],
    ["890903938", 8],
    ["899999068", 1],
    ["860034313", 7],
    ["800.197.268", 4],
  ])("el NIT %s tiene DV %i", (nit, dv) => {
    expect(calcularDv(nit)).toBe(dv);
  });

  it("devuelve null sin dígitos o con más de 15", () => {
    expect(calcularDv("")).toBeNull();
    expect(calcularDv("abc")).toBeNull();
    expect(calcularDv("1234567890123456")).toBeNull();
  });
});

describe("dvValido", () => {
  it("acepta el DV correcto como texto o número", () => {
    expect(dvValido("800197268", "4")).toBe(true);
    expect(dvValido("800197268", 4)).toBe(true);
  });

  it("rechaza un DV incorrecto, vacío o no numérico", () => {
    expect(dvValido("800197268", "5")).toBe(false);
    expect(dvValido("800197268", "")).toBe(false);
    expect(dvValido("800197268", null)).toBe(false);
    expect(dvValido("800197268", "x")).toBe(false);
    expect(dvValido("", "0")).toBe(false);
  });

  it("limpia puntos, guiones y espacios", () => {
    expect(limpiarNit(" 800.197-268 ")).toBe("800197268");
    expect(limpiarNit(undefined)).toBe("");
  });
});
