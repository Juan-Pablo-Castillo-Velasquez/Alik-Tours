import { describe, expect, it } from "vitest";
import { problemaSlug, sugerirSlug } from "./slugAgencia";

describe("slugAgencia", () => {
  it("sugiere un subdominio limpio a partir del nombre", () => {
    expect(sugerirSlug("Viajes Ñandú & Cía.")).toBe("viajes-nandu-cia");
    expect(sugerirSlug("  --Hola--  ")).toBe("hola");
    expect(sugerirSlug("a".repeat(40))).toHaveLength(30);
  });

  it("acepta la forma válida y rechaza la inválida", () => {
    expect(problemaSlug("mi-agencia")).toBeNull();
    expect(problemaSlug("")).toMatch(/Escribe/);
    expect(problemaSlug("ab")).toMatch(/al menos 3/);
    expect(problemaSlug("a".repeat(31))).toMatch(/máximo 30/);
    expect(problemaSlug("-mala")).toMatch(/guion/);
    expect(problemaSlug("dos--guiones")).toMatch(/guion/);
    expect(problemaSlug("Mayus")).toMatch(/minúsculas/);
  });

  it("rechaza los subdominios reservados de la plataforma", () => {
    for (const s of ["admin", "www", "api", "superadmin", "soporte"]) expect(problemaSlug(s)).toBe("Este subdominio no está disponible.");
  });
});
