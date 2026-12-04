import { describe, expect, it } from "vitest";
import { cop, PLANES_REFERENCIA, planesVisibles, textoLimite } from "./plataforma";

describe("datos de la plataforma", () => {
  it("los precios de referencia siguen el doc de producto (anual = 10 meses)", () => {
    expect(PLANES_REFERENCIA.map((p) => [p.clave, p.precio_mensual_cop])).toEqual([
      ["inicial", 129_000],
      ["profesional", 299_000],
      ["empresarial", 699_000],
    ]);
    for (const p of PLANES_REFERENCIA) expect(p.precio_anual_cop).toBe(p.precio_mensual_cop * 10);
    // Exportar datos nunca es false (portabilidad) y IoT nunca se vende.
    for (const p of PLANES_REFERENCIA) {
      expect(p.limites.exportar_datos).toBe(true);
      expect(p.limites.modulo_iot).toBe(false);
    }
  });

  it("formatea pesos y límites legibles", () => {
    expect(cop(129000)).toBe("$ 129.000");
    expect(textoLimite("max_productos", null)).toBe("Ilimitado");
    expect(textoLimite("dominio_propio", true)).toBe("Incluido");
    expect(textoLimite("dominio_propio", false)).toBe("No incluido");
    expect(textoLimite("almacenamiento_mb", 1024)).toBe("1 GB");
    expect(textoLimite("almacenamiento_mb", 500)).toBe("500 MB");
    expect(textoLimite("retencion_actividad_dias", 180)).toBe("180 días");
    expect(textoLimite("max_documentos_dian_mes", 3000)).toBe("3.000");
    expect(textoLimite("soporte", "prioritario_4h")).toMatch(/4 h/);
    expect(textoLimite("x", undefined)).toBe("—");
  });

  it("planesVisibles quita la prueba y los ocultos y ordena", () => {
    const lista = planesVisibles([{ ...PLANES_REFERENCIA[2] }, { ...PLANES_REFERENCIA[0] }]);
    expect(lista.map((p) => p.clave)).toEqual(["inicial", "empresarial"]);
  });
});
